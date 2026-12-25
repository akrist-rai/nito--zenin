"""Work out the traffic behind each measured jam, and what the city could learn from it.

    python -m choke.fit        writes output/choke/worlds.npz

Nobody publishes counts for these junctions. We know the signal plan and how often the police found a jam, hour by hour.
So we look for the traffic that, under that plan, jams the junction exactly as often. Queue lengths are not used here:
they are kept back to check the result.
"""

import json
import sys
import zlib
from multiprocessing import Pool

import numpy as np

from choke import sim

WORLDS = 3                 # different guesses of how the traffic splits over the approaches
SPREAD = 0.10              # how badly the old greens fit today's traffic: surveys say 0.34 to 0.40, the street test of Dixit et al. fits 0 to 0.10
FIT_DAYS, LEARN_DAYS = np.arange(24), np.arange(500, 510)


def balanced(spec):
    """Traffic that uses every green of the police plan equally, PCU per second."""
    rate = np.zeros((17, len(spec["streams"])))
    for h, plan in enumerate(spec["plan"]):
        for k, s in enumerate(spec["streams"]):
            rate[h, k] = sim.flow(spec, s) * sum(max(plan[p] - sim.LOST, 0) for p in s["phases"]) / sum(plan)
    return rate


def lopsided(spec, world, spread=SPREAD):
    """How much more or less than that each approach really gets. The morning and the evening differ."""
    rng = np.random.default_rng([zlib.crc32(spec["key"].encode()), world])
    order = sorted({s["approach"] for s in spec["streams"]})
    morning, evening = rng.normal(size=(2, len(order)))
    evening = 0.5 * morning + 0.866 * evening
    at = np.clip((np.arange(6, 23) + 0.5 - 11) / 6, 0, 1)[:, None]
    factor = np.exp(spread * ((1 - at) * morning + at * evening))
    return factor[:, [order.index(s["approach"]) for s in spec["streams"]]]


def fit(spec, world, spread=SPREAD, rounds=26, **traffic):
    shape = balanced(spec) * lopsided(spec, world, spread)
    target = np.array(spec["jam"]) / 100
    level, step = 0.55 + 0.5 * target, 0.35
    best, kept = 9, level
    for i in range(rounds):
        found = sim.jam(sim.run(sim.junction(spec, shape * level[:, None]), sim.option(sim.POLICE, **traffic), FIT_DAYS))[:, 0].mean(0)
        miss = np.abs(found - target).mean()
        if miss < best:
            best, kept = miss, level
        push = target - found
        push[:-1] += 0.25 * push[1:]                       # the queue at nine started building at eight
        level = np.clip(level * np.exp(step * push), 0.25, 1.9)
        step = max(step * 0.93, 0.08)
    return shape * kept[:, None], best


def webster(spec, rate, longest):
    """Webster's timing, once for every hour, from the average traffic of that hour."""
    table = np.array(spec["plan"], dtype=float)
    for h, plan in enumerate(spec["plan"]):
        moving = [p for p in range(len(plan)) if plan[p] > 0 and p not in spec["crossing"]]
        green = np.zeros(len(plan))                        # share of time each phase must be green
        use = [(rate[h, k] / sim.flow(spec, s), [p for p in s["phases"] if p in moving]) for k, s in enumerate(spec["streams"])]
        for y, phases in sorted(use, key=lambda u: len(u[1])):
            if phases and (short := y - green[phases].sum()) > 0:
                weight = np.array([plan[p] for p in phases], dtype=float)
                green[phases] += short * weight / weight.sum()
        fixed = sim.LOST * len(moving) + sum(plan[p] for p in spec["crossing"])
        cycle = np.clip((1.5 * fixed + 5) / max(1 - green.sum(), 0.02), 60, longest)
        room = cycle - fixed
        least = 8.0
        share = green[moving] / green.sum() * room
        for _ in range(5):                                 # lift the shortest greens to the minimum, take it from the others
            low = share < least
            share[low] = least
            if (~low).any():
                share[~low] *= max(room - least * low.sum(), least) / share[~low].sum()
        table[h, moving] = share + sim.LOST
    return table


def stored(spec, demand, pattern, longest, days=LEARN_DAYS):
    """The plan that goes into the signal box: the retimed one if it does better on past days, else the police plan stays."""
    plan = webster(spec, pattern, longest)
    score = [sim.run(sim.junction(spec, demand, pattern, plan), sim.option(c), days)[..., 0].mean() for c in (sim.POLICE, sim.RETIMED)]
    return plan if score[1] < score[0] else np.array(spec["plan"], dtype=float)


def one(job):
    spec, world = job
    demand, miss = fit(spec, world)
    _, came = sim.run(sim.junction(spec, demand), sim.option(sim.POLICE), LEARN_DAYS, counts=True)
    return demand, came[0][:, :len(spec["streams"])], miss


def load():
    specs = json.loads(open("output/choke/junctions.json").read())
    data = np.load("output/choke/worlds.npz")
    return specs, {(i, w): (data[f"demand_{i}_{w}"], data[f"pattern_{i}_{w}"]) for i in range(len(specs)) for w in range(WORLDS)}


if __name__ == "__main__":
    specs = json.loads(open("output/choke/junctions.json").read())
    jobs = [(s, w) for s in specs for w in range(WORLDS)]
    with Pool(int(sys.argv[1]) if len(sys.argv) > 1 else 3) as pool:
        found = pool.map(one, jobs, chunksize=4)
    save = {}
    for (spec, w), (demand, pattern, miss) in zip(jobs, found):
        i = specs.index(spec)
        save[f"demand_{i}_{w}"], save[f"pattern_{i}_{w}"] = demand, pattern
    np.savez_compressed("output/choke/worlds.npz", **save)
    miss = np.array([m for *_, m in found]).reshape(-1, WORLDS)
    for s, m in zip(specs, miss):
        print(f"{s['name']:26} average miss {100 * m.mean():.1f} points")
    print(f"all: {100 * miss.mean():.1f} points, worst {100 * miss.max():.1f}")
