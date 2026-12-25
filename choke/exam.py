"""Rehearse, lock the choices, take the exam once.

    python -m choke.exam rehearse       everything below on the practice junctions
    python -m choke.exam freeze         write the choices and the code's fingerprint to output/choke/frozen.json
    python -m choke.exam exam           the 25 exam junctions, once
"""

import ctypes
import datetime
import hashlib
import json
import sys
import time
import warnings
from multiprocessing import Pool
from pathlib import Path

import numpy as np

from choke import chennai, fit, links, sim

warnings.filterwarnings("ignore", message="Mean of empty slice|All-NaN")
OUT = Path("output/choke")
CONTROLS = {                              # settings chosen by `practice tune`; each controller that has settings got six tries
    "Police plan": dict(control=sim.POLICE),
    "Retimed plan": dict(control=sim.RETIMED),
    "Actuated": dict(control=sim.ACTUATED, p1=2.5),
    "Delay-proportional": dict(control=sim.DELAY),
    "Max pressure": dict(control=sim.PRESSURE, p1=30, p2=1.0),
    "Choke Guard": dict(control=sim.GUARD, p1=220, p2=0.3, p3=1.0),
}
LONGEST = 230                             # longest cycle of the retimed plan
RIVALS = [n for n in CONTROLS if n not in ("Police plan", "Choke Guard")]
FAILURES = {"one camera goes dark": sim.DARK, "one camera is stuck": sim.STUCK, "all cameras go dark": sim.ALL_DARK,
            "the computer crashes": sim.CRASH, "one camera misses half": sim.UNDERCOUNT, "festival traffic": sim.FESTIVAL}
OURS = CONTROLS["Choke Guard"]
NAKED = dict(OURS, p2=0.0, use_fallback=0)
SPREADS = (0.0, 0.2, 0.35)
SCORES = ("jam", "queue", "queue_jammed", "waited_h", "through", "turned_away", "longest_red", "countdown_error", "fallback_min")
SEALED = ["choke/engine.c", "choke/sim.py", "choke/fit.py", "choke/links.py", "choke/chennai.py", "choke/exam.py", "output/choke/junctions.json", "output/choke/worlds.npz"]


def days(role, n, block=0, place=0):
    """Every junction gets days of its own, and practice never sees an exam day."""
    return np.arange(n) + (900_000 if role == "exam" else 1000) + 10_000 * block + 10_000_000 * place


def mean(out):
    s = sim.summary(out)
    return {k: float(np.nanmean(s[k])) if np.isfinite(s[k]).any() else None for k in SCORES} | dict(red_max=float(s["longest_red"].max()))


def busiest(spec, demand):
    order = sorted({s["approach"] for s in spec["streams"]})
    load = [sum(demand[4, k] for k, s in enumerate(spec["streams"]) if order.index(s["approach"]) == a) for a in range(len(order))]
    return int(np.argmax(load))


def junction_job(job):
    """All experiments at one junction, for one guess of how its traffic splits."""
    (i, w), role = job
    specs, worlds = fit.load()
    spec, (demand, pattern) = specs[i], worlds[i, w]
    net = sim.junction(spec, demand, pattern, fit.stored(spec, demand, pattern, LONGEST))
    kept_police = bool(np.allclose(np.ctypeslib.as_array(net.retimed), np.ctypeslib.as_array(net.police)))
    run = lambda n=10, block=0, **o: sim.run(net, sim.option(**o), days(role, n, block, 1 + i))[:, 0]
    row = dict(name=spec["name"], world=w, police_jam=float(np.mean(spec["jam"])), police_queue=spec["queue_m"], jam_day=spec["jam_day"], kept_police=kept_police)
    main = {n: run(30, **o) for n, o in CONTROLS.items()}
    row["main"] = {n: mean(r) for n, r in main.items()}
    row["hours"] = {n: (100 * sim.jam(r).mean(0)).tolist() for n, r in main.items()}
    row["delay"] = {n: np.nanmean(sim.summary(r)["delay"], 0)[:len(spec["lanes"])].tolist() for n, r in main.items()}
    row["days"] = {n: sim.summary(main[n])["jam"].tolist() for n in ("Police plan", "Choke Guard")}
    big = busiest(spec, demand)
    row["failures"] = {f: {n: mean(run(10, 1, failure=code, fail_approach=big, **o)) for n, o in
                           {"Police plan": CONTROLS["Police plan"], "Actuated": CONTROLS["Actuated"], "Choke Guard": OURS, "No fallback": NAKED}.items()}
                       for f, code in FAILURES.items()}
    row["parts"] = {n: mean(run(10, 2, **{**OURS, **kw})) for n, kw in
                    {"all parts": {}, "no daily pattern": dict(use_pattern=0), "no look at today": dict(use_live=0), "no fallback": dict(use_fallback=0, p2=0.0),
                     "poor cameras": dict(sensor_sd=0.25)}.items()}
    row["fewer_cars"] = {str(t): {n: mean(run(10, 3, trim=t / 100, **CONTROLS[n])) for n in ("Police plan", "Choke Guard")} for t in (0, 5, 10, 15, 20)}
    return row


def spread_job(job):
    """The same contest if the old greens fit today's traffic better, or worse, than we assume."""
    i, spread, role = job
    spec = fit.load()[0][i]
    demand, _ = fit.fit(spec, 0, spread, rounds=18)
    _, came = sim.run(sim.junction(spec, demand), sim.option(sim.POLICE), fit.LEARN_DAYS, counts=True)
    pattern = came[0][:, :len(spec["streams"])]
    net = sim.junction(spec, demand, pattern, fit.stored(spec, demand, pattern, LONGEST))
    return dict(name=spec["name"], spread=spread, main={n: mean(sim.run(net, sim.option(**o), days(role, 10, 4, 1 + i))[:, 0]) for n, o in CONTROLS.items()})


def link_job(job):
    (first, second), gates, world, role = job
    specs, worlds = fit.load()
    net, far = links.join(specs, worlds, first, second, *gates, world, LONGEST)
    cases = {**CONTROLS, "Choke Guard, not talking": dict(OURS, use_links=0), "Choke Guard, link lost": dict(OURS, failure=sim.NO_LINK)}
    rows = {}
    for n, o in cases.items():
        s = sim.summary(sim.run(net, sim.option(**o), days(role, 20, 5)))
        rows[n] = {k: s[k].mean(0).tolist() for k in ("jam", "waited_h", "through", "blocked_min")}
    return dict(pair=[first, second], metres=round(far), world=world, main=rows)


def cost():
    """Time and memory of one decision, on this laptop."""
    spec = fit.load()[0][0]
    net, opt = sim.junction(spec, fit.balanced(spec)), sim.option(**OURS)
    start = time.perf_counter()
    for _ in range(100):
        sim.LIB.one_decision(ctypes.byref(net), ctypes.byref(opt), 4 * 3600)
    return dict(microseconds=(time.perf_counter() - start) * 10, state_bytes=sim.LIB.state_bytes(), plan_bytes=sim.LIB.junction_bytes())


def everything(role, workers=12):
    specs, worlds = fit.load()
    mine = [i for i, s in enumerate(specs) if s["role"] == role]
    with Pool(workers) as pool:
        rows = pool.map_async(junction_job, [((i, w), role) for i in mine for w in range(fit.WORLDS)], chunksize=1)
        spread = pool.map_async(spread_job, [(i, x, role) for x in SPREADS for i in mine], chunksize=1)
        pairs = pool.map_async(link_job, [(p, g, w, role) for p, g in links.PAIRS.items() for w in range(fit.WORLDS)] if role == "exam" else [], chunksize=1)
        result = dict(junctions=rows.get(), spread=spread.get(), links=pairs.get())
    if role == "exam":
        result["chennai"] = {n: {c: mean_rows(s) for c, s in chennai.run(n, CONTROLS, days(role, 20, 6)).items()} | dict(balance=chennai.balance(site)) for n, site in chennai.SITES.items()}
        result["chennai_fewer"] = {n: {str(t): {c: mean_rows(s) for c, s in chennai.run(n, {c: dict(CONTROLS[c], trim=t / 100) for c in ("Police plan", "Choke Guard")}, days(role, 20, 7)).items()}
                                       for t in (0, 10, 20, 30)} for n in chennai.SITES}
    result["cost"] = cost()
    return result


def mean_rows(s):
    return {k: float(np.nanmean(s[k])) if np.isfinite(s[k]).any() else None for k in SCORES}


# --- reading the results --------------------------------------------------------------------------
def by_junction(rows, pick):
    """One number for each junction: the mean over the guesses of its traffic."""
    names = list(dict.fromkeys(r["name"] for r in rows))
    return names, np.array([np.mean([pick(r) for r in rows if r["name"] == n], axis=0) for n in names])


def interval(values, weights=None, draws=4000):
    """Mean and 95% range over junctions (bootstrap). With weights: ratio of sums."""
    rng = np.random.default_rng(0)
    at = rng.integers(0, len(values), (draws, len(values)))
    middle = lambda v, w: v.mean(-1) if w is None else v.sum(-1) / w.sum(-1)
    many = middle(values[at], None if weights is None else weights[at])
    return [float(middle(values, weights)), *np.percentile(many, [2.5, 97.5]).tolist()]


def judge(result):
    rows = result["junctions"]
    jam = {n: by_junction(rows, lambda r: r["main"][n]["jam"])[1] for n in CONTROLS}
    names, police = by_junction(rows, lambda r: r["main"]["Police plan"]["jam"])
    ours = jam["Choke Guard"]
    cut = {n: interval(100 * (police - jam[n]), police) for n in CONTROLS}
    rival = min(RIVALS, key=lambda n: jam[n].mean())
    lead = interval(jam[rival] - ours)
    _, queue = by_junction(rows, lambda r: [r["main"]["Police plan"]["queue_jammed"], r["police_queue"]])
    close = np.abs(queue[:, 0] / queue[:, 1] - 1) <= 0.30
    _, best = by_junction(rows, lambda r: 100 * np.nanmax(1 - np.array(r["delay"]["Delay-proportional"]) / np.array(r["delay"]["Police plan"])))
    fails = {f: {n: by_junction(rows, lambda r: r["failures"][f][n]["jam"])[1] for n in ("Police plan", "Actuated", "Choke Guard", "No fallback")} for f in FAILURES}
    gap = {f: float((v["Choke Guard"] - v["Police plan"]).mean()) for f, v in fails.items()}
    worse = {f: int(((v["Choke Guard"] - v["Police plan"]) > 2).sum()) for f, v in fails.items()}
    red = max(max(r["main"]["Choke Guard"]["red_max"], *(v["Choke Guard"]["red_max"] for v in r["failures"].values())) for r in rows)
    order = np.argsort(-police)[:3]
    left = float(ours[order].sum() / police[order].sum())
    claims = [
        dict(claim=1, held=bool(close.mean() >= 2 / 3), value=f"{close.sum()} of {len(close)} junctions within 30%"),
        dict(claim=2, held=bool(12 <= np.median(best) <= 30), value=f"best approach: median cut {np.median(best):.0f}%"),
        dict(claim=3, held=bool(cut["Choke Guard"][1] > 20), value="jam time cut by {:.0f}% [{:.0f}, {:.0f}]".format(*cut["Choke Guard"])),
        dict(claim=4, held=bool(lead[1] > 0), value="{:.1f} points [{:.1f}, {:.1f}] ahead of {}".format(*lead, rival)),
        dict(claim=5, held=bool(max(gap.values()) <= 2), value="worst failure: {:+.1f} points against the police plan ({})".format(max(gap.values()), max(gap, key=gap.get))),
        dict(claim=6, held=bool(red <= 240), value=f"longest red {red:.0f} s"),
        dict(claim=7, held=bool(left >= 0.25), value=f"{100 * left:.0f}% of the jam time remains at {', '.join(names[i] for i in order)}"),
    ]
    return dict(claims=claims, jam={n: interval(v) for n, v in jam.items()}, cut=cut, rival=rival, names=names, police=police.tolist(), ours=ours.tolist(),
                queue=queue.tolist(), queue_correlation=float(np.corrcoef(queue.T)[0, 1]), failures={f: {n: interval(x) for n, x in v.items()} for f, v in fails.items()},
                failure_gap=gap, failure_worse=worse, red=red)


def show(result):
    j = judge(result)
    print(f"{'':20}{'jam %':>7}{'cut %':>8}   range")
    for n in CONTROLS:
        print(f"{n:20}{j['jam'][n][0]:7.1f}{j['cut'][n][0]:8.1f}   [{j['cut'][n][1]:.0f}, {j['cut'][n][2]:.0f}]")
    for f, v in j["failures"].items():
        print(f"{f:24}", "  ".join(f"{n} {x[0]:.1f}" for n, x in v.items()), f"  junctions worse than police: {j['failure_worse'][f]}")
    for part in ("parts", "fewer_cars"):
        for n in result["junctions"][0][part]:
            v = by_junction(result["junctions"], lambda r: r[part][n]["jam"] if part == "parts" else [r[part][n][c]["jam"] for c in ("Police plan", "Choke Guard")])[1]
            print(f"{part} {n:18}", np.round(v.mean(0), 1))
    for x in SPREADS:
        print("spread", x, {n: round(float(np.mean([r["main"][n]["jam"] for r in result["spread"] if r["spread"] == x])), 1) for n in CONTROLS})
    for r in result["links"]:
        print(r["pair"], r["metres"], "m", {n: (np.round(v["jam"], 1).tolist(), np.round(v["blocked_min"], 1).tolist()) for n, v in r["main"].items()})
    for n, v in result.get("chennai", {}).items():
        print(n, np.round(v["balance"], 2), {c: round(x["jam"], 1) for c, x in v.items() if c != "balance"}, {t: [round(x["jam"], 1) for x in y.values()] for t, y in result["chennai_fewer"][n].items()})
    print(result["cost"])
    for c in j["claims"]:
        print("claim", c["claim"], "HELD  " if c["held"] else "FAILED", c["value"])


def fingerprint():
    return {p: hashlib.sha256(Path(p).read_bytes()).hexdigest()[:16] for p in SEALED}


if __name__ == "__main__":
    step = sys.argv[1]
    if step == "rehearse":
        result = everything("practice")
        (OUT / "rehearsal.json").write_text(json.dumps(result))
        show(result)
    elif step == "freeze":
        if (OUT / "exam.json").exists():
            raise SystemExit("The exam has been taken. Nothing can be frozen again.")
        (OUT / "frozen.json").write_text(json.dumps(dict(when=datetime.datetime.now().isoformat(timespec="seconds"), controls=CONTROLS, files=fingerprint()), indent=1))
        print("locked")
    elif step == "exam":
        if (OUT / "exam.json").exists():
            raise SystemExit("The exam has been taken once. That is all it gets.")
        if json.loads((OUT / "frozen.json").read_text())["files"] != fingerprint():
            raise SystemExit("Something changed after the choices were locked.")
        result = everything("exam")
        (OUT / "exam.json").write_text(json.dumps(result))
        show(result)
    elif step == "show":
        show(json.loads((OUT / sys.argv[2]).read_text()))
