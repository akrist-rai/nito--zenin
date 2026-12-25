"""Tools for trying things on training junctions."""

from multiprocessing import Pool

import numpy as np

from green import places, sim

NETS = None
KEYS = ("jam", "jammed_roads", "queue", "waited_h", "through", "longest_red", "turned_away", "countdown_error", "ambulance_s", "asked", "asked_wait_min")


def nets(role):
    global NETS
    if NETS is None or NETS[0] != role:
        NETS = role, places.load(role)
    return NETS[1]


def score(job):
    role, n, kw, seeds = job
    i, w, spec, net = nets(role)[n]
    if kw.get("fail_approach") == "busiest":
        load = np.zeros(5)
        for k in range(net.streams):
            load[net.approach[k]] += net.demand[4][k]
        kw = dict(kw, fail_approach=int(load.argmax()))
    s = sim.summary(sim.run(net, sim.option(**kw), np.asarray(seeds) + 1000 * i)[:, 0])
    with np.errstate(all="ignore"):
        return [float(np.nanmean(s[k])) if np.isfinite(s[k]).any() else np.nan for k in KEYS] + [float(s["longest_red"].max())]


def table(cases, role="train", every=3, days=range(4), pool=None, start=0):
    """Mean scores of each case over junctions: array (cases, junction-worlds, scores)."""
    picks = range(start, len(nets(role)), every)
    jobs = [(role, n, kw, list(days)) for kw in cases for n in picks]
    if pool is None:
        with Pool(14) as pool:
            out = pool.map(score, jobs, chunksize=4)
    else:
        out = pool.map(score, jobs, chunksize=4)
    return np.array(out).reshape(len(cases), len(picks), -1)


def show(names, t):
    print(f"{'':34}{'jam':>6}{'roads':>7}{'queue':>7}{'waited':>8}{'through':>9}{'red':>6}{'max red':>8}{'away':>7}{'moved%':>7}")
    for n, r in zip(names, np.nanmean(t, 1)):
        print(f"{n:34}{r[0]:6.2f}{r[1]:7.2f}{r[2]:7.1f}{r[3]:8.0f}{r[4]:9.0f}{r[5]:6.0f}{r[-1]:8.0f}{r[6]:7.0f}{r[9]:7.2f}")
