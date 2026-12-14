"""
Routing policies compared in the closed-loop experiment.

Every policy returns, per OD pair, a list of (path, share) with shares summing to 1.

  shortest        static shortest-distance route, ignores traffic
  reactive        all-or-nothing on the currently fastest route (classic herding)
  reactive_split  same observations, but 2 routes + guarded split
  predictive      forecast-based costs (Model-1) + guarded split
  predictive_risk predictive, but costs use  mean_speed - beta * forecast_std
  oracle_forecast predictive with the TRUE future background speeds (upper bound on forecast value)
  marginal_split  guarded split on MARGINAL social cost (a vehicle also pays for the delay it causes others)
"""
import numpy as np

from controllers.traffic_router import RoadNetwork, RouteStabilityGuard, target_share


class Policy:
    name = "base"
    uses_forecast = False

    def __init__(self, net: RoadNetwork, sim, od_pairs):
        self.net, self.sim, self.od = net, sim, od_pairs

    def plan(self, obs_speeds, forecast=None):
        raise NotImplementedError


class Shortest(Policy):
    name = "shortest"

    def __init__(self, net, sim, od_pairs):
        super().__init__(net, sim, od_pairs)
        self.paths = [net.shortest(sim.len_mi, s, d)[0] for s, d in od_pairs]   # by distance

    def plan(self, obs_speeds, forecast=None):
        return [[(p, 1.0)] for p in self.paths]


class Reactive(Policy):
    name = "reactive"

    def plan(self, obs_speeds, forecast=None):
        cost = self.sim.node_minutes(obs_speeds)
        return [[(self.net.shortest(cost, s, d)[0], 1.0)] for s, d in self.od]


class _Split(Policy):
    def __init__(self, net, sim, od_pairs, max_change=0.15, temperature=0.15):
        super().__init__(net, sim, od_pairs)
        self.guard = RouteStabilityGuard(len(od_pairs), max_change=max_change)
        self.temperature = temperature

    def _od_cost(self, k, src, obs_speeds, forecast):
        raise NotImplementedError

    def plan(self, obs_speeds, forecast=None):
        out = []
        for k, (s, d) in enumerate(self.od):
            cost = self._od_cost(k, s, obs_speeds, forecast)
            routes = self.net.two_paths(cost, s, d)
            if len(routes) == 1:
                out.append([(routes[0][0], 1.0)])
                continue
            (p1, c1), (p2, c2) = routes
            share = self.guard.smooth(k, target_share(c1, c2, self.temperature))
            out.append([(p1, share), (p2, 1.0 - share)])
        return out


class ReactiveSplit(_Split):
    name = "reactive_split"

    def _od_cost(self, k, src, obs_speeds, forecast):
        return self.sim.node_minutes(obs_speeds)


class Predictive(_Split):
    name = "predictive"
    uses_forecast = True

    def __init__(self, net, sim, od_pairs, beta=0.0, oracle=False, **kw):
        super().__init__(net, sim, od_pairs, **kw)
        self.beta, self.oracle = beta, oracle
        if oracle:
            self.name = "oracle_forecast"      # upper bound: perfect knowledge of background speeds
        elif beta > 0:
            self.name = "predictive_risk"

    def _od_cost(self, k, src, obs_speeds, forecast):
        """Time-dependent cost: node j is priced with the forecast for the moment a vehicle
        from `src` is expected to ENTER it (arrival time estimated from current speeds)."""
        mean, std = forecast                                   # [P, N] mph
        P = mean.shape[0]
        now = self.sim.node_minutes(obs_speeds)
        arr = np.nan_to_num(self.net.arrival_minutes(now, src), posinf=1e6)     # unreachable nodes: far future
        idx = np.minimum((arr / 5.0).astype(int), P - 1)
        cols = np.arange(mean.shape[1])
        speed = np.maximum(mean[idx, cols] - self.beta * std[idx, cols], 3.0)
        return self.sim.node_minutes(speed)


class MarginalSplit(_Split):
    """Herd-aware routing: price each road by the extra delay one more vehicle causes everyone else.

    BPR travel time t = t0 * (1 + g u^p), u = q/cap, so the marginal social cost is
    t0 * (1 + g (p+1) u^p). With slow = 1 + g u^p observed, marginal = t_obs * (1 + (p+1)(slow-1)) / slow.
    ASSUMPTION: the controller reads the simulator's queue state q (a real system would estimate load
    from flow counts); this is not forecast-based.
    """
    name = "marginal_split"

    def _od_cost(self, k, src, obs_speeds, forecast):
        s = self.sim
        slow = 1.0 + s.gain * (s.q / s.cap) ** s.power
        return s.node_minutes(obs_speeds) * (1.0 + (s.power + 1.0) * (slow - 1.0)) / slow
