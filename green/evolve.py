"""Train the learned controller by evolution: change the weights a little in many directions, keep what jams less.

    python -m green.evolve NAME MINUTES [key=value ...]     writes output/green/NAME.npz
"""

import sys
import time
from multiprocessing import Pool

import numpy as np

from green import lab, sim

IN, HID = 16, 10
SIZE = IN * HID + HID + IN + 2          # the last two: when a turn may be skipped


def start(rng):
    w = np.zeros(SIZE)
    w[:IN * HID] = rng.normal(0, 0.5, IN * HID)
    w[IN * HID + HID + 1], w[IN * HID + HID + 10] = 3.0, -1.0       # begins as "stay green while cars are waiting"
    return w


def cost(job):
    """What we want less of: jam time first, then jammed roads and waiting. Broken cameras are part of the training."""
    w, picks, day, red, spare = job
    total = 0.0
    for x, n in enumerate(picks):
        i, _, spec, net = lab.nets("train")[n]
        fail = [0, 0, 0, sim.DARK, sim.STUCK, sim.UNDERCOUNT][(x + day) % 6] if FAIL else 0
        s = sim.summary(sim.run(net, sim.option(sim.LEARN, w=w, red_max=red, spare=int(spare), failure=fail, fail_approach=x % net.approaches), [day * 1009 + x])[:, 0])
        total += s["jam"][0] + 0.15 * s["jammed_roads"][0] + 100 * s["waited_h"][0] / s["through"][0] * WAIT
    return total / len(picks)


FAIL, WAIT = 1, 1.0


def train(name, minutes, seed=0, red=230.0, half=28, batch=28, sigma=0.12, rate=0.06, fail=1, begin=None, workers=14, spare=0):
    global FAIL
    FAIL = int(fail)
    rng = np.random.default_rng(int(seed))
    w = np.resize(np.load(begin)["w"], SIZE) if begin else start(rng)
    if begin and len(np.load(begin)["w"]) < SIZE:
        w[-2:] = -1.0
    m = v = np.zeros(SIZE)
    lab.nets("train")
    train_set = [n for n in range(len(lab.nets("train"))) if lab.nets("train")[n][0] % 6]      # a sixth is kept back to choose between runs
    check = [n for n in range(len(lab.nets("train"))) if lab.nets("train")[n][0] % 6 == 0]
    best, kept, average, t0, g = 1e9, w, w.copy(), time.time(), 0
    with Pool(int(workers)) as pool:
        while time.time() - t0 < 60 * float(minutes):
            g += 1
            eps = rng.normal(size=(int(half), SIZE))
            picks = rng.choice(train_set, int(batch), replace=False)
            jobs = [(w + s * sigma * e, picks, 10_000 + g, red, spare) for s in (1, -1) for e in eps]
            c = np.array(pool.map(cost, jobs, chunksize=1)).reshape(2, -1)
            rank = np.argsort(np.argsort(c.ravel())).reshape(c.shape) / (c.size - 1) - 0.5
            grad = ((rank[0] - rank[1])[:, None] * eps).mean(0) / sigma + 0.002 * w
            m, v = 0.9 * m + 0.1 * grad, 0.99 * v + 0.01 * grad**2
            decay = max(0.15, 1 - (time.time() - t0) / (60 * float(minutes)))
            w = w - rate * decay * (m / (1 - 0.9**g)) / (np.sqrt(v / (1 - 0.99**g)) + 1e-8)
            average = 0.95 * average + 0.05 * w
            if g % 20 == 0:
                val = np.mean(pool.map(cost, [(average, check[k::14], 5 + d, red, spare) for k in range(14) for d in range(6)], chunksize=1))
                if val < best:
                    best, kept = val, average.copy()
                    np.savez(f"output/green/{name}.npz", w=kept, best=best)
                print(f"{name} {g:4} {time.time() - t0:5.0f} s  batch {c.mean():6.2f}  check {val:6.2f}  best {best:6.2f}", flush=True)
    return kept, best


if __name__ == "__main__":
    extra = {k: (v if k == "begin" else float(v)) for k, v in (a.split("=") for a in sys.argv[3:])}
    train(sys.argv[1], float(sys.argv[2]), **extra)
