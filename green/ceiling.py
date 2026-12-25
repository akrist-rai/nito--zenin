"""How little jam could there be at all?

    python -m green.ceiling ROLE EVERY DAYS

A planner that knows every car of the day in advance. Every 15 minutes it splits the green, with the longest cycle that the red limit
allows and the lost seconds taken off, so that as few checks as possible find 250 m of queue. It ignores the rise and fall of a queue
inside one cycle. So it is kinder than any street: no controller can beat it, and even a perfect one stays above it.
"""

import sys
from multiprocessing import Pool

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import lil_matrix

from green import lab, sim

SLOT = 900


def day(job):
    role, n, seed = job
    i, _, spec, g = lab.nets(role)[n]
    rng, T, S, A, P = np.random.default_rng([i, seed]), 68, g.streams, g.approaches, g.phases
    X = sim.TRAFFIC
    level, slot, noise = np.exp(rng.normal(0, X["day_sd"])), np.zeros((T, A)), rng.normal(size=(T, A))
    for t in range(T):
        slot[t] = X["slot_sd"] * noise[t] if t == 0 else 0.6 * slot[t - 1] + 0.8 * X["slot_sd"] * noise[t]
    strong = np.exp(rng.normal(0, X["flow_sd"], S)) * (0.85 if rng.random() < X["rain"] else 1)
    at = np.clip(np.arange(T) / 4 + 0.125 - 0.5, 0, 16)
    came = np.array([[np.interp(at[t], range(17), [g.demand[h][k] for h in range(17)]) * level * np.exp(slot[t, g.approach[k]]) * SLOT for k in range(S)] for t in range(T)])
    # columns, each slot: green share of each phase, queue of each stream, cars that turn away, 1 if jammed
    W = P + 2 * S + 1
    G, Q, L, J = (lambda t, p: t * W + p), (lambda t, k: t * W + P + k), (lambda t, k: t * W + P + S + k), (lambda t: t * W + W - 1)
    rows, low, high = [], [], []

    def add(terms, lo, hi):
        rows.append(terms), low.append(lo), high.append(hi)
    for t in range(T):
        plan = g.police[t // 4]
        moving = [p for p in range(P) if plan[p] > 0 and not g.crossing >> p & 1]
        walk = sum(plan[p] for p in range(P) if g.crossing >> p & 1)
        cycle = 260.0
        add([(G(t, p), 1) for p in moving], 0, 1 - (sim.LOST * len(moving) + walk) / cycle)
        for p in range(P):
            if p not in moving:
                add([(G(t, p), 1)], 0, 0)
        for k in range(S):
            mine = [(G(t, p), g.flow[k] * strong[k] * SLOT) for p in moving if g.serves[k] >> p & 1]
            add([(Q(t, k), 1), (L(t, k), 1), *mine] + ([(Q(t - 1, k), -1)] if t else []), came[t, k], np.inf)     # what is not served waits
            add([(L(t, k), 1), (J(t), -came[t, k])], -np.inf, came[t, k] * 50 / 600)                               # few turn away from a short queue
        for a in range(A):
            add([(Q(t, k), sim.old.SPACE / g.lanes[a]) for k in range(S) if g.approach[k] == a] + [(J(t), -800)], -np.inf, 250)
    M = lil_matrix((len(rows), T * W))
    for r, terms in enumerate(rows):
        for col, v in terms:
            M[r, col] += v
    price = np.zeros(T * W)
    price[[J(t) for t in range(T)]] = 1
    kind = np.zeros(T * W)
    kind[[J(t) for t in range(T)]] = 1
    top = np.full(T * W, np.inf)
    top[[J(t) for t in range(T)]] = 1
    r = milp(price, constraints=LinearConstraint(M.tocsr(), low, high), integrality=kind, bounds=Bounds(0, top), options=dict(time_limit=8, mip_rel_gap=0.03))
    return 100 * (r.mip_dual_bound if r.mip_dual_bound is not None else 0) / T


def floor(role, every, days, pool):
    jobs = [(role, n, d) for n in range(0, len(lab.nets(role)), every) for d in range(days)]
    return np.array(pool.map(day, jobs, chunksize=2)).reshape(-1, days).mean(1)


if __name__ == "__main__":
    lab.nets(sys.argv[1])
    with Pool(10) as pool:
        f = floor(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), pool)
    print(f"floor {f.mean():.2f}% of checks, {np.mean(f < 0.5) * 100:.0f}% of junctions can be jam free")
