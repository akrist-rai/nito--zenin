"""Junctions for training and for a new exam.

    python -m green.places        writes output/green/places.json and worlds.npz

Yesterday's 38 choke points were used up. The police published 201 more signal plans that nobody has touched. Those have no jam log of
their own, so each borrows the hourly jam record of a real police place that is not one of the 38. Their lanes are drawn from the 38.
So the plans and the jam records are real, the pairing is not.
"""

import json
import zlib
from multiprocessing import Pool

import numpy as np

from choke import fit
from green import sim

fit.sim = sim                # the same fitting, in the harder world
OUT = "output/green/"
WORLDS = 2


def build():
    from choke import plans          # needs the street files, which only this laptop has
    known = json.load(open("output/choke/junctions.json"))
    raw = json.load(open("output/choke/raw/plans.json"))
    police = json.load(open("output/choke/raw/police.json"))["features"]
    taken = {f"btp:{p}" for p, _ in plans.PAIRS.values()}
    donors = []
    for f in police:
        week = np.array([np.nan if v is None else v for v in f["properties"]["jam_share_pct_by_hour_of_week"]]).reshape(7, 24)
        jam = np.nan_to_num(np.nanmean(week[:5], axis=0))
        if f["properties"]["id"] not in taken and jam[7:22].mean() >= 15:
            donors.append((f["properties"]["id"], [round(float(x), 1) for x in jam[6:23]]))
    rows = [dict(k, role="old") for k in known]
    seen, rng = set(), np.random.default_rng(25)
    for source in raw["sources"]:
        for j in source["junctions"]:
            key = j["junction_key"][:8] + j["junction_key"][-2:]
            if key in plans.PAIRS or key in seen or not j["approach_rows"]:
                continue
            try:
                plan = plans.windows(j)
                flow = plans.streams(j, len(plan[0]))
            except (StopIteration, ValueError, KeyError, TypeError):
                continue
            used = {p for _, _, ph in flow for p in ph}
            good = (2 <= len({a for a, _, _ in flow}) <= 5 and len(flow) <= 10 and len(plan[0]) <= 8 and all(50 <= sum(r) <= 300 for r in plan)
                    and all(max(r[p] for p in ph) >= 10 for r in plan for _, _, ph in flow) and len(used) >= 2 and all(sum(r[p] > 0 for p in used) >= 2 for r in plan))
            if not good:
                continue
            seen.add(key)
            place, jam = donors[rng.integers(len(donors))]
            green = {a: sum(plan[4][p] for p in {p for b, _, ps in flow if b == a for p in ps}) for a, _, _ in flow}
            wide, (main, minor) = sorted(green, key=green.get)[-2:], [(3, 2), (4, 3), (4, 2), (3, 3), (2, 2)][rng.integers(5)]
            rows.append(dict(key=key, name=j["original_junction_name"], plan=plan, crossing=[p for p in range(len(plan[0])) if p not in used],
                             streams=[dict(approach=a, kind=k, phases=p) for a, k, p in flow], lanes={str(a): main if a in wide else minor for a in green},
                             jam=jam, donor=place, jam_day=round(float(np.mean(jam[1:16])), 1), role="exam" if zlib.crc32(key.encode()) % 5 < 2 else "train"))
    return rows


def one(job):
    spec, world = job
    demand, miss = fit.fit(spec, world)
    _, came = sim.run(sim.junction(spec, demand), sim.option(sim.POLICE), fit.LEARN_DAYS, counts=True)
    pattern = came[0][:, :len(spec["streams"])]
    return demand, pattern, fit.stored(spec, demand, pattern, 230), miss


def load(role=None):
    specs, data = json.load(open(OUT + "places.json")), np.load(OUT + "worlds.npz")
    return [(i, w, s, sim.junction(s, *(data[f"{n}_{i}_{w}"] for n in ("demand", "pattern", "stored")))) for i, s in enumerate(specs) for w in range(WORLDS)
            if role is None or s["role"] == role]


if __name__ == "__main__":
    rows = build()
    with Pool(14) as pool:
        found = pool.map(one, [(s, w) for s in rows for w in range(WORLDS)], chunksize=2)
    miss = np.array([f[3] for f in found]).reshape(-1, WORLDS)
    keep = [i for i in range(len(rows)) if miss[i].max() < 0.05]
    save = {f"{n}_{new}_{w}": found[i * WORLDS + w][x] for new, i in enumerate(keep) for w in range(WORLDS) for x, n in enumerate(("demand", "pattern", "stored"))}
    np.savez_compressed(OUT + "worlds.npz", **save)
    json.dump([rows[i] for i in keep], open(OUT + "places.json", "w"))
    print(len(rows), "built,", len(keep), "fit within 5 points;", {r: sum(rows[i]["role"] == r for i in keep) for r in ("old", "train", "exam")}, f"average miss {100 * miss[keep].mean():.2f} points")
