"""Would "leave later" and "be there by" have been right? Replays trips along the bus links of the five cities.

    python experiments/leave_time.py        about 10 seconds. Needs the private readings in output/india

The hourly pattern of a day is taken from readings of earlier days only. Each trip is 5 to 20 km along the shortest links, driven
at the bus speeds that were really read at two times of the same day, at most four hours apart. It gives the numbers in
route-server/lib/leave.ts: how much of a promised saving is kept, and how much room an arrival needs.
"""

import json
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra

CITIES, INDIA, LEAST = ("bengaluru", "chennai", "delhi", "hyderabad", "mumbai"), 19800, 5
DAY, _, _, USUAL, USUAL_LATER, REAL, REAL_LATER = range(7)


def replay(city, rng):
    """A row for each trip: day, both hours, minutes by the pattern at both times, minutes in truth at both times."""
    taken, out = [], []
    for f in sorted(Path("output/india", city, "history").glob("*.json"), key=lambda f: int(f.stem)):
        d = json.loads(f.read_text())
        t = d["source_updated"] + INDIA
        taken.append((t // 86400, t % 86400 / 3600, {k: v for k, v in d["rows"].items() if v[0] and v[3]}))
    for day in sorted({s[0] for s in taken})[2:]:
        usual = {(k, int(h)): v[3] for d, h, rows in taken if d < day for k, v in rows.items()}
        today = [s for s in taken if s[0] == day]
        for i, (_, h, a) in enumerate(today):
            for _, later, b in today[i + 1 :]:
                links = [k for k in a if k in b and (k, int(h)) in usual and (k, int(later)) in usual]
                if not 0.4 < later - h <= 4 or len(links) < 200:
                    continue
                stops, ends = {}, []
                for k in links:
                    ends.append([stops.setdefault(s, len(stops)) for s in k.split(":", 1)[1].split("|")])
                ends, n, metres = np.array(ends), len(stops), np.array([a[k][1] for k in links], float)
                minutes = [metres * 0.06 / np.array(v, float) for v in ([usual[k, int(h)] for k in links], [usual[k, int(later)] for k in links], [a[k][0] for k in links], [b[k][0] for k in links])]
                which = {(u, v): j for j, (u, v) in enumerate(ends)}
                starts = rng.choice(n, min(12, n), False)
                far, before = dijkstra(coo_matrix((metres, ends.T), (n, n)).tocsr(), indices=starts, return_predecessors=True)
                for q, start in enumerate(starts):
                    goals = np.flatnonzero((far[q] > 5000) & (far[q] < 20000))
                    for x in rng.choice(goals, min(4, len(goals)), False) if len(goals) else ():
                        way = []
                        while x != start:
                            way.append(which[before[q][x], x])
                            x = before[q][x]
                        out.append((day, h, later, *(m[way].sum() for m in minutes)))
    return np.array(out)


def main():
    rng = np.random.default_rng(0)
    trips = {c: replay(c, rng) for c in CITIES}
    kept = {}
    print("leave later, when the pattern promises 5 minutes or more")
    for c, r in [*trips.items(), ("all", np.concatenate(list(trips.values())))]:
        said, got = r[:, USUAL] - r[:, USUAL_LATER], r[:, REAL] - r[:, REAL_LATER]
        m = said >= LEAST
        kept[c] = dict(trips=len(r), promised=int(m.sum()), said=round(said[m].mean(), 1), came=round(got[m].mean(), 1), right=round(100 * (got[m] > 0).mean()), worse=round(100 * (got[m] < -2).mean()))
        print(f"  {c:10} {len(r):6} trips, promised in {m.sum():5}: {said[m].mean():4.1f} min promised, {got[m].mean():4.1f} came, right {100 * (got[m] > 0).mean():.0f}%, over 2 min worse {100 * (got[m] < -2).mean():.0f}%")
    print("be there by: room taken from the earlier days, share of trips in time on the last two days")
    for c, r in trips.items():
        last = r[:, DAY] > np.unique(r[:, DAY])[-3]
        ratio = r[:, REAL_LATER] / r[:, USUAL_LATER]
        room = np.quantile(ratio[~last], 0.9)
        kept[c]["in_time"] = round(100 * (ratio[last] <= room).mean())
        print(f"  {c:10} room {room:.2f}, in time {100 * (ratio[last] <= room).mean():.0f}% of {last.sum()}")

    Path(__file__).resolve().parents[1].joinpath("green/leave.json").write_text(json.dumps(kept, indent=1) + "\n")


if __name__ == "__main__":
    main()
