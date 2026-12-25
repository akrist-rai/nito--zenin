"""Everything that is chosen is chosen here, on the 13 practice junctions.

    python -m choke.practice check     how the simulator's queues compare with the police figures
    python -m choke.practice tune      try the same number of settings for every controller
"""

import sys
from multiprocessing import Pool

import numpy as np

from choke import fit, sim

DAYS = np.arange(1000, 1012)
NAMES = ["Police plan", "Retimed plan", "Actuated", "Delay-proportional", "Max pressure", "Choke Guard"]


def nets(role, longest=200):
    specs, worlds = fit.load()
    return [(s["name"], w, sim.junction(s, d, p, fit.stored(s, d, p, longest)), s)
            for (i, w), (d, p) in worlds.items() for s in [specs[i]] if s["role"] == role]


def score(job):
    """Mean scores of one controller at one junction. The retimed table depends on its longest cycle, so it is made here."""
    (i, w), role, longest, kw = job
    specs, worlds = fit.load()
    demand, pattern = worlds[i, w]
    net = sim.junction(specs[i], demand, pattern, fit.stored(specs[i], demand, pattern, longest))
    s = sim.summary(sim.run(net, sim.option(**kw), DAYS)[:, 0])
    return [float(np.nanmean(s[k])) for k in ("jam", "queue", "waited_h", "through", "longest_red", "turned_away", "countdown_error", "fallback_min")]


def table(settings, workers=12):
    specs, worlds = fit.load()
    keys = [k for k in worlds if specs[k[0]]["role"] == "practice"]
    jobs = [(k, "practice", longest, kw) for longest, kw in settings for k in keys]
    with Pool(workers) as pool:
        out = np.array(pool.map(score, jobs, chunksize=6)).reshape(len(settings), len(keys), -1)
    return out.mean(1)


if __name__ == "__main__":
    if sys.argv[1] == "check":
        specs, worlds = fit.load()
        for name, w, net, s in nets("practice"):
            if w == 0:
                r = sim.summary(sim.run(net, sim.option(sim.POLICE), DAYS)[:, 0])
                print(f"{name:20} jam {r['jam'].mean():5.1f} (police {np.mean(s['jam']):5.1f})  queue while jammed {np.nanmean(r['queue_jammed']):4.0f} m (police {s['queue_m']})")
    else:
        grid = {
            "Police plan": [(230, dict(control=sim.POLICE))],
            "Retimed plan": [(c, dict(control=sim.RETIMED)) for c in (130, 150, 170, 190, 210, 230)],
            "Actuated": [(230, dict(control=sim.ACTUATED, p1=f)) for f in (1.0, 1.5, 2.0, 2.5, 3.0, 4.0)],
            "Delay-proportional": [(230, dict(control=sim.DELAY))],
            "Max pressure": [(230, dict(control=sim.PRESSURE, p1=m, p2=h)) for m, h in ((20, 0.5), (30, 0.5), (30, 1.0), (40, 0.5), (40, 1.0), (50, 1.0))],
            "Choke Guard": [(230, dict(control=sim.GUARD, p1=b, p2=0.3, p3=g)) for b, g in ((200, 0), (220, 0), (230, 0), (220, 1), (230, 0.5), (230, 1))],
        }
        flat = [(n, *s) for n, group in grid.items() for s in group]
        for (n, longest, kw), r in zip(flat, table([(l, k) for _, l, k in flat])):
            kw = {k: v for k, v in kw.items() if k != "control"}
            print(f"{n:20}{longest:4} {str(kw):28} jam {r[0]:5.1f}  queue {r[1]:4.0f} m  waited {r[2]:6.0f} h  through {r[3]:6.0f}  red {r[4]:4.0f}  away {r[5]:5.0f}  countdown {r[6]:4.1f}  fallback {r[7]:4.1f}")
