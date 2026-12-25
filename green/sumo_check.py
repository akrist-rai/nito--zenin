"""A second opinion from SUMO, the standard open traffic simulator. It moves every vehicle; our own engine only counts them.

    python -m green.sumo_check ROLE EVERY WEIGHTS.npz OUT.json [workers]          EVERY: 6, or a list such as 0,6,12

Same police plans, same demand shape, same controllers (they run in green/engine.c through `tick`). SUMO decides how fast a queue really
leaves: motorbikes fill the gaps, buses start slowly. Nobody told the controllers. The evening peak, 16:00 to 20:00.
Simplified: every stream has its own exit, so streams never collide inside the junction.
"""

import ctypes as c
import json
import os
import sys
import tempfile
from multiprocessing import Pool
from pathlib import Path

import numpy as np

from green import places, sim

LONG, BEGIN, HOURS, WARM = 1000, 10, 4, 1800          # metres of road, first hour (10 is 16:00), hours, seconds before scoring
KINDS = {  # share of vehicles, PCU, length, width, acceleration, top speed
    "bike": (0.52, 0.5, 1.9, 0.7, 2.2, 14), "auto": (0.13, 0.8, 2.7, 1.4, 1.3, 11), "car": (0.29, 1.0, 4.2, 1.75, 2.0, 14), "bus": (0.06, 2.2, 10.0, 2.5, 1.0, 11)}
MEAN_PCU = sum(v[0] * v[1] for v in KINDS.values())
PCU = {k: v[1] for k, v in KINDS.items()}


def network(net, folder):
    """One road for each stream (its share of the lanes), all ending at one signal."""
    lanes = []
    for k in range(net.streams):
        same = [m for m in range(net.streams) if net.approach[m] == net.approach[k]]
        lanes.append(max(1, round(net.lanes[net.approach[k]] * net.flow[k] / sum(net.flow[m] for m in same))))
    n, width = net.streams, 3.5
    nodes = ['<node id="J" x="0" y="0" type="traffic_light"/>']
    edges, links = [], []
    for k in range(n):
        turn = 2 * np.pi * k / n
        nodes += [f'<node id="a{k}" x="{LONG * np.cos(turn):.1f}" y="{LONG * np.sin(turn):.1f}"/>', f'<node id="b{k}" x="{200 * np.cos(turn + np.pi * 0.93):.1f}" y="{200 * np.sin(turn + np.pi * 0.93):.1f}"/>']
        edges += [f'<edge id="in{k}" from="a{k}" to="J" numLanes="{lanes[k]}" speed="13.9" width="{width}"/>', f'<edge id="out{k}" from="J" to="b{k}" numLanes="{lanes[k]}" speed="13.9" width="{width}"/>']
        links += [f'<connection from="in{k}" to="out{k}" fromLane="{i}" toLane="{i}"/>' for i in range(lanes[k])]
    for name, tag, rows in (("n", "nodes", nodes), ("e", "edges", edges), ("c", "connections", links)):
        Path(folder, name + ".xml").write_text(f"<{tag}>" + "".join(rows) + f"</{tag}>")
    Path(folder, "t.xml").write_text("<additional>" + "".join(
        f'<vType id="{k}" length="{v[2]}" width="{v[3]}" accel="{v[4]}" decel="4.5" maxSpeed="{v[5]}" minGap="{1.0 if k == "bike" else 1.8}" minGapLat="0.3" latAlignment="arbitrary" lcSublane="2" sigma="0.6"/>' for k, v in KINDS.items()) + "</additional>")
    import sumo
    tool = os.path.join(sumo.SUMO_HOME, "bin", "netconvert")
    os.system(f'{tool} -n {folder}/n.xml -e {folder}/e.xml -x {folder}/c.xml -o {folder}/net.xml --lefthand --no-internal-links --no-turnarounds >{folder}/log 2>&1')
    return lanes


def play(job):
    """One evening. Returns jam share of checks, mean longest queue, vehicle-hours waited, PCU let through, longest red."""
    n, role, scale, kw, seed, hours = job
    import libsumo as ls
    i, w, spec, net = places.load(role)[n]
    opt, state, noise = sim.option(**kw), c.create_string_buffer(sim.LIB.state_bytes()), c.c_uint64(seed + 7)
    rng, out = np.random.default_rng(seed), np.zeros(sim.WIDTH)
    lib = sim.LIB
    lib.open_junction(c.byref(net), c.byref(opt), state, BEGIN * 3600)
    with tempfile.TemporaryDirectory() as folder:
        network(net, folder)
        ls.start(["sumo", "-n", f"{folder}/net.xml", "-a", f"{folder}/t.xml", "--lateral-resolution", "0.9", "--no-step-log", "--no-warnings", "--time-to-teleport", "-1",
                  "--collision.action", "none", "--step-length", "1", "--seed", str(seed), "--max-depart-delay", "30"])
        tl = ls.trafficlight.getIDList()[0]
        owner = [int(link[0][0].split("_")[0][2:]) for link in ls.trafficlight.getControlledLinks(tl)]
        ns, na = net.streams, net.approaches
        for k in range(ns):
            ls.route.add(f"r{k}", [f"in{k}", f"out{k}"])
            ls.edge.subscribe(f"in{k}", [ls.constants.LAST_STEP_VEHICLE_ID_LIST])
        kinds, share = list(KINDS), np.array([v[0] for v in KINDS.values()])
        slot, level = np.zeros(na), np.exp(rng.normal(0, 0.08))
        inside = [dict() for _ in range(ns)]          # vehicles on each road
        queue, gone, count, metres = np.zeros(ns), np.zeros(ns), 0, np.zeros(na)
        begin, jams, checks, longest, waited, through = BEGIN * 3600, 0, 0, 0.0, 0.0, 0.0
        for t in range(begin, begin + int(hours * 3600)):
            if t % 900 == 0:
                slot = 0.6 * slot + 0.8 * 0.12 * rng.normal(size=na)
            h = min(t / 3600 - 0.5, 16)
            for k in range(ns):
                a, base = net.approach[k], int(h)
                rate = net.demand[base][k] + (h - base) * (net.demand[min(base + 1, 16)][k] - net.demand[base][k])
                stay = 1 - np.clip((metres[a] - 200) / 600, 0, 1)
                for _ in range(rng.poisson(rate * scale * level * np.exp(slot[a]) * stay / MEAN_PCU)):
                    kind, count = kinds[rng.choice(4, p=share)], count + 1
                    ls.vehicle.add(f"{kind}.{count}", f"r{k}", typeID=kind, departLane="best", departSpeed="max", departPos="base")
            now = lib.tick(c.byref(net), c.byref(opt), state, t, queue.ctypes.data, gone.ctypes.data, c.byref(noise), out.ctypes.data)
            phase, dark = now // 2, now % 2
            ls.trafficlight.setRedYellowGreenState(tl, "".join("G" if not dark and net.serves[o] >> phase & 1 else "r" for o in owner))
            ls.simulationStep()
            metres[:] = 0
            for k in range(ns):
                ids = ls.edge.getSubscriptionResults(f"in{k}")[ls.constants.LAST_STEP_VEHICLE_ID_LIST]
                here, still, far = {}, 0.0, 0.0
                for v in ids:
                    p = PCU[v.split(".")[0]]
                    here[v] = p
                    if ls.vehicle.getSpeed(v) < 2.5:
                        d = LONG - ls.vehicle.getLanePosition(v)
                        far = max(far, d)
                        still += p * (d < 400)
                        waited += p
                gone[k] = sum(p for v, p in inside[k].items() if v not in here)
                through += gone[k]
                inside[k], queue[k] = here, still
                metres[net.approach[k]] = max(metres[net.approach[k]], far)
            if t % 60 == 30 and t >= begin + WARM:        # every minute here, because one evening has few 15-minute checks
                checks += 1
                jams += metres.max() >= 250
                longest += metres.max()
        ls.close()
    return [100 * jams / checks, longest / checks, waited / 3600, through, out[4]]


def junction(job):
    """Set the demand so that SUMO, under the police plan, is jammed about as often as the police saw. Then let every controller play."""
    n, role, cases = job
    spec = places.load(role)[n][2]
    target = np.mean(spec["jam"][BEGIN:BEGIN + HOURS])
    low, high, tried = 0.4, 1.8, []
    for _ in range(6):
        scale = (low * high) ** 0.5
        found = play((n, role, scale, dict(control=sim.POLICE), 1, HOURS))[0]
        tried.append((abs(found - target), scale, found))
        low, high = (scale, high) if found < target else (low, scale)
    miss, scale, found = min(tried)
    rows = {name: [play((n, role, scale, kw, seed, HOURS)) for seed in (11, 12)] for name, kw in cases.items()}
    print(spec["name"], f"police log {target:.0f}% found {found:.0f}% scale {scale:.2f}", {k: round(np.mean(v, 0)[0], 1) for k, v in rows.items()}, flush=True)
    return dict(name=spec["name"], target=target, found=found, scale=scale, rows=rows)


def cases(path):
    w = tuple(np.load(path)["w"])
    return {"Police plan": dict(control=sim.POLICE), "Retimed plan": dict(control=sim.RETIMED), "Actuated": dict(control=sim.ACTUATED, p1=2.0),
            "Choke Guard": dict(control=sim.GUARD, p1=220, p2=0.3, p3=1.0), "Learned": dict(control=sim.LEARN, w=w)}


if __name__ == "__main__":
    lib = sim.LIB
    role, every, weights, target = sys.argv[1:5]
    chosen = [int(n) for n in every.split(",")] if "," in every else range(0, len(places.load(role)), int(every))
    with Pool(int(sys.argv[5]) if len(sys.argv) > 5 else 4) as pool:
        rows = pool.map(junction, [(n, role, cases(weights)) for n in chosen], chunksize=1)
    json.dump(rows, open(target, "w"))
    for name in rows[0]["rows"]:
        print(f"{name:16}", np.round(np.mean([np.mean(r["rows"][name], 0) for r in rows], 0), 1))
