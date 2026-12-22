"""
Routing controller (Model-2).

Consumes per-node travel-time estimates (from observed OR forecast speeds) and
produces, for each origin-destination pair, up to two routes with traffic shares.

Design decisions kept from the original README:
  * prediction and control are separate
  * congestion-aware routing, not shortest-path only
  * probabilistic (fractional) splitting to prevent route collapse
  * a stability guard that rate-limits changes of the split (anti-oscillation)
"""
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra


class RoadNetwork:
    def __init__(self, dist_km):
        self.adj = dist_km > 0
        self.N = len(dist_km)

    def _graph(self, node_cost):
        # entering node j costs node_cost[j]; the source's own cost is added afterwards
        return csr_matrix(np.where(self.adj, node_cost[None, :], 0.0))

    def shortest(self, node_cost, src, dst):
        d, pred = dijkstra(self._graph(node_cost), indices=src, return_predecessors=True)
        if not np.isfinite(d[dst]):
            raise ValueError(f"node {dst} is unreachable from {src}")
        path, v = [dst], dst
        while v != src:
            v = pred[v]
            path.append(v)
        return path[::-1], float(d[dst] + node_cost[src])

    def arrival_minutes(self, node_cost, src):
        """Minutes after departure at which a vehicle from `src` enters each node (fastest route)."""
        d = dijkstra(self._graph(node_cost), indices=src)
        return np.maximum(d + node_cost[src] - node_cost, 0.0)

    def two_paths(self, node_cost, src, dst, penalty=1.6):
        """Best path, and an alternative found by penalising the best path's interior nodes."""
        p1, c1 = self.shortest(node_cost, src, dst)
        pen = node_cost.copy()
        pen[p1[1:-1]] *= penalty
        p2, _ = self.shortest(pen, src, dst)
        if p2 == p1:
            return [(p1, c1)]
        c2 = float(node_cost[p2].sum())
        return [(p1, c1), (p2, c2)]


class RouteStabilityGuard:
    """Rate-limits the share given to the primary route, per OD pair."""

    def __init__(self, n_od, initial=0.75, max_change=0.15):
        self.share = np.full(n_od, initial)
        self.max_change = max_change

    def smooth(self, od, target):
        delta = np.clip(target - self.share[od], -self.max_change, self.max_change)
        self.share[od] += delta
        return self.share[od]


def target_share(c1, c2, temperature=0.15):
    """Share for the cheaper route: logistic in the relative cost gap (0.5 when equal)."""
    gap = (c2 - c1) / (temperature * c1 + 1e-6)
    return 1.0 / (1.0 + np.exp(-gap))
