"""Rehearse on training junctions, lock everything, then score the 75 new junctions once.

    python -m green.exam rehearse | freeze | exam | show FILE
"""

import datetime
import hashlib
import json
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np

from green import ceiling, lab, sim, tailor

OUT = Path("output/green")
FINAL = OUT / "final.npz"
SEALED = ["green/engine.c", "green/sim.py", "green/lab.py", "green/places.py", "green/exam.py", "green/tailor.py", "green/ceiling.py",
          "output/green/places.json", "output/green/worlds.npz", "output/green/final.npz"]
WORKERS, DAYS = 10, 6


def controls():
    d = np.load(FINAL)
    learned = dict(control=sim.LEARN, w=tuple(d["w"]))
    return {"Police plan": dict(control=sim.POLICE), "Retimed plan": dict(control=sim.RETIMED), "Max pressure": dict(control=sim.PRESSURE, p1=30, p2=1.0),
            "Actuated": dict(control=sim.ACTUATED, p1=2.0), "Actuated, no red limit": dict(control=sim.ACTUATED, p1=2.5, cap_all=0),
            "Choke Guard": dict(control=sim.GUARD, p1=220, p2=0.3, p3=1.0), "Learned": learned}


ASK = dict(ask=0.10, ask_level=0.95)         # one asked driver in ten agrees; ask when the green will be 95% used


def made_to_measure(job):
    """Tailored on the digital copy, then scored on the real traffic: shared weights, new turn order, both, both with asking."""
    role, n = job
    i, _, spec, net = lab.nets(role)[n]
    w, days = controls()["Learned"]["w"], np.arange(500, 500 + DAYS) + 1000 * i
    score = lambda g, w, **kw: [float(np.nanmean(v)) for v in (lambda s: [s[k] for k in ("jam", "waited_h", "through", "asked", "asked_wait_min", "longest_red")])(sim.summary(sim.run(g, sim.option(sim.LEARN, w=w, **kw), days)[:, 0]))]
    order, own = tailor.fit(net, w)
    new = tailor.reorder(net, order)
    return dict(order=list(map(int, order)), changed=bool(tuple(order) != tuple(range(net.phases))), tuned=bool(np.any(own != np.array(w))),
                rows=[score(net, w), score(new, w), score(new, own), score(net, w, **ASK), score(new, own, **ASK)])


def interval(x, draws=4000):
    x = np.asarray(x, float)
    at = np.random.default_rng(0).integers(0, len(x), (draws, len(x)))
    return [float(x.mean()), *np.percentile(x[at].mean(1), [2.5, 97.5]).tolist()]


def everything(role, every):
    C, L = controls(), controls()["Learned"]
    lab.nets(role)
    broken = {"one camera dark": sim.DARK, "one camera stuck": sim.STUCK, "all cameras dark": sim.ALL_DARK, "computer crash": sim.CRASH, "camera misses half": sim.UNDERCOUNT, "festival": sim.FESTIVAL}
    cases = {("main", n): kw for n, kw in C.items()}
    for f, code in broken.items():
        x = dict(failure=code, fail_approach="busiest")
        cases |= {(f, "Police plan"): dict(C["Police plan"], **x), (f, "Actuated"): dict(C["Actuated"], **x), (f, "Learned"): dict(L, **x),
                  (f, "Learned, no fallback"): dict(L, use_fallback=0, **x), (f, "Learned, second eye"): dict(L, second_eye=0.35, **x)}
    cases |= {("parts", "all"): L, ("parts", "no daily pattern today"): dict(L, use_live=0), ("parts", "bad cameras"): dict(L, sensor_sd=0.3)}
    cases |= {("world", "easy"): dict(L, flow_sd=0, rain=0, pocket=0), ("world", "always rain"): dict(L, rain=1.0), ("world", "always rain, police"): dict(C["Police plan"], rain=1.0),
              ("world", "always rain, actuated"): dict(C["Actuated"], rain=1.0)}
    other = lambda name, red: dict(control=sim.LEARN, w=tuple(np.load(OUT / f"{name}.npz")["w"]), red_max=red)
    cases |= {("red limit", "180 s, actuated"): dict(C["Actuated"], red_max=180.0), ("red limit", "180 s, learned"): other("red-180", 180.0),
              ("red limit", "300 s, actuated"): dict(control=sim.ACTUATED, p1=3.0, red_max=300.0), ("red limit", "300 s, learned"): other("red-300", 300.0)}
    cases |= {("asking", f"{a:.0%} agree"): dict(L, ask=a, ask_level=ASK["ask_level"]) for a in (0.05, 0.10, 0.20, 0.30, 0.50)}
    cases |= {("fewer cars", f"{x}%"): dict(L, trim=x / 100) for x in (5, 10, 15)}
    for n in ("Police plan", "Actuated", "Learned"):
        cases |= {("ambulance", n): dict(C[n], ambulances=2.0), ("ambulance", n + ", makes way"): dict(C[n], ambulances=2.0, priority=1.0)}
    with Pool(WORKERS) as pool:
        t = lab.table(list(cases.values()), role, every, range(500, 500 + DAYS), pool)
        low = ceiling.floor(role, every, 4, pool)
        own = pool.map(made_to_measure, [(role, n) for n in range(0, len(lab.nets(role)), every)], chunksize=1)
    names = [lab.nets(role)[n][0] for n in range(0, len(lab.nets(role)), every)]
    return dict(role=role, junctions=names, keys=list(lab.KEYS) + ["red_max"], cases=[list(k) for k in cases], scores=t.tolist(), floor=low.tolist(), own=own)


def read(r):
    """Scores by case, one row for each junction (mean over its guesses of the traffic)."""
    at = np.array(r["junctions"])
    fold = lambda x: np.array([np.nanmean(np.asarray(x, float)[at == j], 0) for j in dict.fromkeys(r["junctions"])])
    return {tuple(c): fold(s) for c, s in zip(r["cases"], r["scores"])}, fold(r["floor"])


def judge(r):
    s, low = read(r)
    jam = lambda g, n: s[g, n][:, 0]
    ours, police = jam("main", "Learned"), jam("main", "Police plan")
    rivals = {n: jam("main", n) for g, n in s if g == "main" and n not in ("Learned", "Police plan", "Actuated, no red limit")}
    rival = min(rivals, key=lambda n: rivals[n].mean())
    lead = interval(rivals[rival] - ours)
    cut = 100 * (1 - ours.mean() / police.mean())
    broken = [g for g in dict.fromkeys(g for g, _ in s) if (g, "Learned, no fallback") in s]
    gap = {g: float((jam(g, "Learned") - jam(g, "Police plan")).mean()) for g in broken}
    red = max(float(v[:, -1].max()) for (g, n), v in s.items() if g not in ("ambulance", "red limit") and (n in ("Learned", "Learned, second eye") or g == "parts"))
    amb = {n: float(np.nanmean(v[:, 8])) for (g, n), v in s.items() if g == "ambulance"}
    extra = float((jam("ambulance", "Learned, makes way") - jam("ambulance", "Learned")).mean())
    own = made(r)
    fit, more = interval(own[:, 0, 0] - own[:, 2, 0]), interval(own[:, 2, 0] - own[:, 4, 0])
    best = own[:, 4, 0].mean()
    return [("1 the learned controller beats every rival under the same red limit", lead[1] > 0, f"{lead[0]:.2f} points [{lead[1]:.2f}, {lead[2]:.2f}] ahead of {rival}"),
            ("2 it halves the police plan's jam time", cut >= 50, f"{police.mean():.1f}% to {ours.mean():.1f}%, {cut:.0f}% less"),
            ("3 tailoring it to each junction helps further", fit[1] > 0, f"{fit[0]:.2f} points [{fit[1]:.2f}, {fit[2]:.2f}]"),
            ("4 live asking helps further and moves under 3% of cars", more[1] > 0 and own[:, 4, 3].mean() < 3, f"{more[0]:.2f} points [{more[1]:.2f}, {more[2]:.2f}], {own[:, 4, 3].mean():.1f}% of cars wait {np.nanmean(own[:, 4, 4]):.0f} min"),
            ("5 no failure makes it worse than the police plan on average", max(gap.values()) <= 0, "worst: " + max(gap, key=gap.get) + f" {max(gap.values()):+.1f} points"),
            ("6 nobody waits longer than 240 s", red <= 240, f"{red:.0f} s"),
            ("7 an ambulance waits half as long, for at most 1 point more jam", amb["Learned, makes way"] <= 0.5 * amb["Learned"] and extra <= 1, f"{amb['Learned']:.0f} s to {amb['Learned, makes way']:.0f} s, jam {extra:+.2f}"),
            ("8 the whole system goes 70% of the way to the floor", (police.mean() - best) / (police.mean() - low.mean()) >= 0.7, f"jam {best:.1f}%, {100 * (police.mean() - best) / (police.mean() - low.mean()):.0f}% of the way to {low.mean():.1f}%")]


def made(r):
    at = np.array(r["junctions"])
    x = np.array([o["rows"] for o in r["own"]], float)
    return np.array([np.nanmean(x[at == j], 0) for j in dict.fromkeys(r["junctions"])])


def show(r):
    s, low = read(r)
    group = None
    for (g, n), v in s.items():
        if g != group:
            group = g
            print(f"\n{g:36}{'jam':>6}{'range':>15}{'queue':>7}{'waited':>8}{'through':>9}{'max red':>9}{'ambul.':>8}")
        m, a, b = interval(v[:, 0])
        x = np.nanmean(v, 0) if np.isfinite(v[:, 8]).any() else np.append(v[:, :8].mean(0), [np.nan, v[:, 9].mean()])
        print(f"  {n:34}{m:6.2f}   [{a:4.1f}, {b:4.1f}]{x[2]:7.0f}{x[3]:8.0f}{x[4]:9.0f}{v[:, -1].max():9.0f}{x[8]:8.0f}")
    print(f"\nfloor {low.mean():.2f}")
    for name, x in zip(("shared weights", "new turn order", "order and weights", "shared, asking", "order, weights, asking"), np.nanmean(made(r), 0)):
        print(f"{name:24} jam {x[0]:5.2f}  waited {x[1]:5.0f}  through {x[2]:6.0f}  moved {x[3]:4.2f}%  wait at home {x[4]:4.0f} min  red {x[5]:4.0f}")
    print("order changed", np.mean([o["changed"] for o in r["own"]]).round(2), "weights changed", np.mean([o["tuned"] for o in r["own"]]).round(2))
    for name, held, value in judge(r):
        print("HELD  " if held else "FAILED", name, "|", value)


def fingerprint():
    return {p: hashlib.sha256(Path(p).read_bytes()).hexdigest()[:16] for p in SEALED}


if __name__ == "__main__":
    step, frozen, taken = sys.argv[1], OUT / "frozen.json", OUT / "exam.json"
    if step == "rehearse":
        r = everything("train", 6)
        (OUT / "rehearsal.json").write_text(json.dumps(r))
        show(r)
    elif step == "freeze":
        if taken.exists():
            raise SystemExit("The exam has been taken.")
        frozen.write_text(json.dumps(dict(when=datetime.datetime.now().isoformat(timespec="seconds"), files=fingerprint()), indent=1))
        print("locked")
    elif step == "exam":
        if taken.exists() or json.loads(frozen.read_text())["files"] != fingerprint():
            raise SystemExit("Taken already, or something changed after the lock.")
        r = everything("exam", 1)
        taken.write_text(json.dumps(r))
        show(r)
    else:
        show(json.loads(Path(sys.argv[2]).read_text()))
