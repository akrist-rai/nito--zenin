"""Real street maps for the page: the roads and buildings round a junction, and the line along which each queue stands."""

from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra

from india.buildings import tile
from india.streets import load

X, Y = 108_400, 110_600      # metres in a degree at Bengaluru
HALF = 560                   # the picture reaches this far from the junction, metres


class City:
    def __init__(self, city="bengaluru"):
        self.city = city
        self.header, self.a = load(f"output/streets/{city}.streets")
        self.xy = self.a["xy"].reshape(-1, 2) / 1e6
        self.shape = self.a["shape"].reshape(-1, 2) / 1e6

    def line(self, e):
        a, f = self.a, self.a["shape_first"]
        return np.vstack([self.xy[a["from"][e]], self.shape[f[e]:f[e + 1]], self.xy[a["to"][e]]])

    def major(self, box, top=2):
        """The big roads of the city, for the overview map."""
        a, out = self.a, []
        mid = (self.xy[a["from"]] + self.xy[a["to"]]) / 2
        keep = (a["kind"] <= top) & (mid[:, 0] > box[0]) & (mid[:, 0] < box[2]) & (mid[:, 1] > box[1]) & (mid[:, 1] < box[3])
        keep &= (a["twin"] == 0xFFFFFFFF) | (a["twin"] > np.arange(len(a["kind"])))
        for e in np.flatnonzero(keep):
            line = self.line(e)
            out.append((int(a["kind"][e]), line[[0, -1]] if a["metres"][e] < 120 else line))
        return out

    def around(self, lon, lat):
        """Roads and buildings as metres east and north of the junction."""
        a = self.a
        here = lambda p: (np.asarray(p) - [lon, lat]) * [X, Y]
        ends = np.abs(here(self.xy)).max(1) < HALF * 1.5
        roads = []
        for e in np.flatnonzero(ends[a["from"]] & ends[a["to"]]):
            if a["twin"][e] != 0xFFFFFFFF and a["twin"][e] < e:
                continue
            kind = int(a["kind"][e])
            rank = 0 if kind in (0, 1, 2) else 1 if kind in (3, 4) else 2 if kind < 8 else 1
            roads.append([rank, int(a["level"][e]), np.round(here(self.line(e))).astype(int).ravel().tolist()])
        homes = []
        (x0, x1), (y1, y0) = tile(np.array([lon - HALF / X, lon + HALF / X]), np.array([lat - HALF / Y, lat + HALF / Y]))
        for x in range(int(x0), int(x1) + 1):
            for y in range(int(y0), int(y1) + 1):
                path = Path(f"output/buildings/{self.city}/{x}-{y}.tile")
                if path.exists():
                    homes += [here(b) for b in outlines(path)]
        homes = [h for h in homes if np.abs(h).max() < HALF * 1.1]
        return roads, homes

    def approach(self, lon, lat, bearing, length=620):
        """The road a driver takes to the stop line when coming from that side, stop line first."""
        a = self.a
        off = (self.xy - [lon, lat]) * [X, Y]
        far = np.hypot(*off.T)
        near = far < length * 2.2
        ids = np.flatnonzero(near)
        place = np.full(len(near), -1)
        place[ids] = np.arange(len(ids))
        edge = np.flatnonzero(near[a["from"]] & near[a["to"]] & (a["kind"] < 10))
        weight = a["metres"][edge] * np.array([1, 1, 1, 1.3, 2.5, 4, 5, 6])[np.minimum(a["kind"][edge], 7)] * np.where(a["level"][edge] > 0, 6, 1)
        # walk against the traffic, from the junction outwards. The other direction is allowed but dear: some one-way ends are cut off
        inner, outer = place[a["to"][edge]], place[a["from"][edge]]
        graph = coo_matrix((np.r_[weight, 3 * weight], (np.r_[inner, outer], np.r_[outer, inner])), shape=(len(ids),) * 2).tocsr()
        big = np.zeros(len(near), bool)
        big[a["to"][a["kind"] <= 3]] = big[a["from"][a["kind"] <= 3]] = True
        starts = place[np.flatnonzero(big & (far < max(70, np.sort(far[big])[3])))]
        cost, back, _ = dijkstra(graph, indices=starts, return_predecessors=True, min_only=True)
        angle = np.degrees(np.arctan2(off[ids, 0], off[ids, 1])) % 360
        turn = np.abs((angle - bearing + 180) % 360 - 180)
        for wide in (40, 60, 80):
            ring = (far[ids] > length * 0.85) & (far[ids] < length * 1.5) & np.isfinite(cost) & (turn < wide) & big[ids]
            if ring.any():
                break
        end = np.flatnonzero(ring)[np.argmin(cost[ring] + 6 * turn[ring])]
        route = [end]
        while back[route[-1]] >= 0:
            route.append(back[route[-1]])
        nodes = ids[route[::-1]]                        # from the junction out
        points = [off[nodes[0]]]
        for inner, outer in zip(nodes[:-1], nodes[1:]):
            options = [(a["metres"][e], self.line(e)[::-1]) for e in range(a["first"][outer], a["first"][outer + 1]) if a["to"][e] == inner]
            options += [(3 * a["metres"][e], self.line(e)) for e in range(a["first"][inner], a["first"][inner + 1]) if a["to"][e] == outer]
            points += list(((min(options, key=lambda o: o[0])[1] - [lon, lat]) * [X, Y])[1:])
        return cut(np.array(points), 14, length)


def cut(line, start, end):
    """The part of a line between two distances from its beginning."""
    step = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
    at = np.unique(np.r_[start, step[(step > start) & (step < end)], min(end, step[-1])])
    return np.round(np.c_[np.interp(at, step, line[:, 0]), np.interp(at, step, line[:, 1])], 1)


def outlines(path):
    """Outer walls of every building in a tile, as longitude and latitude."""
    header, a = load(path)
    points = a["xy"].reshape(-1, 2) / 1e6
    return [points[a["corner"][r]:a["corner"][r + 1]] for r in a["first"][:-1]] if header["count"] else []
