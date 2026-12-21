"""Export the guide's generated technical data from the repo's own code (read-only use).

Every number on the guide's technical pages that is not hand-typed comes from here. The script
imports the repo modules unchanged, runs small seeded simulations on CPU and writes JSON into
nito-zenin/content/data/. Nothing is fetched from the network; nothing is written anywhere else.

    # from the repository root, with a Python that has numpy, torch, fastapi, httpx, sklearn
    OMP_NUM_THREADS=2 python nito-zenin/tools/export_technical_data.py sim
    # real-data curves: needs the eval harness caches (research/2026-12-20/eval/README.md)
    OMP_NUM_THREADS=2 python -I nito-zenin/tools/export_technical_data.py eval \
        --eval-dir research/2026-12-20/eval --cache <scratch>/cache

`sim` writes content/data/technical/worked-examples.json, api-examples.json and the generated chart
specs cusum-trace, cusum-delay-ecdf, cusum-sweep, allocator-trace. `eval` writes roc-curves,
pr-curves, reliability, mae-horizon-band, auc-horizon and gate-features. Each generated chart spec
carries a "provenance" block (command, inputs); the guide treats its numbers as pinned by that file.
"""

import argparse
import json
import math
import os
import random
import sys
from datetime import date
from pathlib import Path

for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "2")

GUIDE = Path(__file__).resolve().parents[1]
REPO = GUIDE.parent
CHARTS = GUIDE / "content/data/charts"
TECH = GUIDE / "content/data/technical"
TODAY = date.today().isoformat()


def dump(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=1, ensure_ascii=False) + "\n")
    print("wrote", path.relative_to(REPO))


def r(x, d=3):
    return None if x is None else round(float(x), d)


def prov(command, inputs, note=""):
    return {"generated_by": "nito-zenin/tools/export_technical_data.py " + command, "inputs": inputs,
            "generated": TODAY, **({"note": note} if note else {})}


# ------------------------------------------------------------------------------------------ sim
def cusum_trace():
    from controllers.patterns import ShareCusum, ShareMonitor

    # The first change trial of experiments/detector_compare.py: seed 1000, n = 20,
    # 40 windows at p = 0.40, then p = 0.24. Same draws feed both detectors.
    rng = random.Random(1000)
    cus, mon = ShareCusum(), ShareMonitor()
    rows = []
    for t in range(1, 61):
        p = 0.40 if t <= 40 else 0.24
        c = rng.binomialvariate(20, p)
        a = cus.observe(c, 20)
        m = mon.observe(c, 20)
        rows.append(dict(t=t, chosen=c, share=c / 20, score=r(cus.score), cusum=bool(a), monitor=bool(m),
                         reference=r(cus.reference)))
    first = next(x["t"] for x in rows if x["cusum"] and x["t"] > 40)
    mfirst = next((x["t"] for x in rows if x["monitor"] and x["t"] > 40), None)
    return rows, first, mfirst


def cusum_delays():
    from controllers.patterns import ShareCusum, ShareMonitor
    from experiments.detector_compare import detection_trials

    out = {}
    for name, f in (("ShareCusum", ShareCusum), ("ShareMonitor", ShareMonitor)):
        delays, misses = detection_trials(f, n=20, p_from=0.40, p_to=0.24)
        out[name] = dict(delays=delays, misses=misses)
    return out


def cusum_sweep(thresholds=(5, 6, 7, 8, 9, 10)):
    import statistics

    from controllers.patterns import ShareCusum, ShareMonitor
    from experiments.detector_compare import SEEDS, TRIALS, WINDOWS, detection_trials, pooled_onsets

    rows = []
    for t in thresholds:
        f = lambda t=t: ShareCusum(threshold=t)  # noqa: E731
        delays, misses = detection_trials(f, n=20)
        pooled = pooled_onsets(f, n=20)
        rows.append(dict(threshold=t, onsets_per_block=r(statistics.mean(pooled), 1),
                         false_alarms_per_1000=r(1000 * statistics.mean(pooled) / (SEEDS * WINDOWS), 2),
                         median_delay=statistics.median(delays), misses=misses, trials=TRIALS))
    m = pooled_onsets(ShareMonitor, n=20)
    md, mm = detection_trials(ShareMonitor, n=20)
    monitor = dict(onsets_per_block=r(statistics.mean(m), 1),
                   false_alarms_per_1000=r(1000 * statistics.mean(m) / (SEEDS * WINDOWS), 2),
                   median_delay=statistics.median(md), misses=mm)
    return rows, monitor


def allocator_trace():
    from collections import Counter

    from controllers.coordination import allocate
    from experiments.herding_providers import TOY_BATCH, TOY_LINKS

    # Re-walk allocate()'s greedy loop with the real Link.time / Link.marginal, recording each
    # step, then check the result equals allocate() itself.
    links, batch = TOY_LINKS, TOY_BATCH
    loads, steps, counts = Counter(), [], {n: 0 for n in batch.routes}
    for i in range(batch.trips):
        scores = {}
        for name, path in batch.routes.items():
            excess = marginal = eta = 0
            for key in path:
                road, added = links[key], loads[key]
                spare = road.capacity - road.background - road.residual - added
                excess += min(1, max(0, 1 - spare))
                eta += road.time(added + 1) + road.caution_s
                marginal += road.marginal(added) + road.caution_s
            scores[name] = (excess, marginal, eta)
        limit = min(v[2] for v in scores.values()) * 1.20
        (_, _, _), pick = min((v, n) for n, v in scores.items() if v[2] <= limit)
        counts[pick] += 1
        loads.update(batch.routes[pick])
        steps.append(dict(step=i + 1, pick=pick, **{f"{n}_marginal": r(scores[n][1], 1) for n in scores},
                          **{f"{n}_eta": r(scores[n][2], 1) for n in scores},
                          **{f"{n}_excess": r(scores[n][0], 2) for n in scores}, fast_total=counts["fast"]))
    real = allocate(links, [batch])
    assert real["counts"] == counts, (real["counts"], counts)
    return steps, real


def worked_examples():
    from controllers.baselines import logit_counts
    from controllers.coordination import Batch, Link, allocate, network_seconds
    from controllers.patterns import ShareCusum
    from controllers.replay import SECONDS, paired_saving, replay
    from controllers.splitting import assign_riders, damp, floor_shares, herding_index, shares_from_counts
    from experiments.herding_providers import TOY_BATCH, TOY_LINKS

    ex = {}
    fast, slow = TOY_LINKS["fast"], TOY_LINKS["slow"]
    ex["link"] = dict(
        fast=dict(seconds=fast.seconds, capacity=fast.capacity),
        slow=dict(seconds=slow.seconds, capacity=slow.capacity),
        fast_time_at_30=r(fast.time(30), 1), slow_time_at_70=r(slow.time(70), 1),
        fast_marginal_at_0=r(fast.marginal(0), 1), fast_marginal_at_29=r(fast.marginal(29), 1),
        slow_marginal_at_0=r(slow.marginal(0), 1), slow_marginal_at_60=r(slow.marginal(60), 1),
    )
    plan = allocate(TOY_LINKS, [TOY_BATCH])
    fastest_loads = {"fast": TOY_BATCH.trips}
    ex["allocate"] = dict(
        trips=TOY_BATCH.trips, counts=plan["counts"], overflow_trips=plan["overflow_trips"],
        network_seconds=r(network_seconds(TOY_LINKS, plan["loads"]), 0),
        all_fast_seconds=r(network_seconds(TOY_LINKS, fastest_loads), 0),
        saving_vs_all_fast_pct=r(100 * (1 - network_seconds(TOY_LINKS, plan["loads"]) / network_seconds(TOY_LINKS, fastest_loads)), 2),
    )
    shares = shares_from_counts(plan["counts"])
    floored = floor_shares(shares, 0.02)
    prev = {"fast": 0.5, "slow": 0.5}
    damped = damp(prev, floored, 0.5)
    riders = [f"r{i}" for i in range(1, 11)]
    draw = assign_riders(damped, riders, 7)
    ex["split"] = dict(
        shares={k: r(v, 4) for k, v in shares.items()}, eps=0.02, floored={k: r(v, 4) for k, v in floored.items()},
        prev=prev, lam=0.5, damped={k: r(v, 4) for k, v in damped.items()}, seed=7,
        riders={k: v[0] for k, v in draw.items()},
        fast_riders=sum(v[0] == "fast" for v in draw.values()),
    )
    # Herding index: the same advised share every window (argmax-like) vs per-rider sampling.
    sampled = []
    for w in range(100):
        out = assign_riders({"fast": 0.3, "slow": 0.7}, [f"r{i}" for i in range(100)], seed=w)
        sampled.append(sum(v[0] == "fast" for v in out.values()) / 100)
    ex["herding"] = dict(argmax=r(herding_index([1.0, 0.0] * 50, 100), 2), sampled=r(herding_index(sampled, 100), 2),
                         windows=100, riders=100, p=0.3)
    times = {"A": SECONDS["A"] + SECONDS["J"], "B": SECONDS["B"], "C": SECONDS["C"]}
    ex["logit"] = {f"theta_{t}": logit_counts(24, times, t) for t in (5, 30, 300)}
    ex["logit"]["times"] = times
    ex["logit"]["trips"] = 24
    ex["logit"]["share_B_theta_30"] = r(
        math.exp(-(times["B"] - 80) / 30) / sum(math.exp(-(v - 80) / 30) for v in times.values()), 4)
    # CUSUM evidence per window with p0 = 0.40 known, n = 20.
    ev = {}
    for c in (8, 5, 2):
        d = ShareCusum(reference=0.40)
        d.score = 10.0  # start high so the floor at 0 does not hide a negative step
        d.observe(c, 20)
        ev[str(c)] = r(d.score - 10.0, 3)
    seq = ShareCusum(reference=0.40)
    path = []
    for c in (4, 3, 5, 2, 3, 4):
        seq.observe(c, 20)
        path.append(r(seq.score, 3))
    ex["cusum"] = dict(p0=0.40, drop=0.6, p1=0.24, n=20, evidence_by_chosen=ev, sequence=[4, 3, 5, 2, 3, 4],
                       score_path=path, threshold=ShareCusum().threshold, warmup=ShareCusum().warmup)
    one = replay(7, 36, "delay")
    m = {k: one["policies"][k]["minutes"] for k in ("fastest", "logit", "coordinated")}
    ex["saving"] = dict(seed=7, demand=36, event="delay", minutes={k: r(v, 1) for k, v in m.items()},
                        vs_fastest_pct=r(paired_saving([one], "fastest"), 2), vs_logit_pct=r(paired_saving([one], "logit"), 2))
    return ex


def model_facts():
    import numpy as np
    import torch

    from dataset.traffic_dataset import F_IN
    from model.directed_mlp import DirectedMLP
    from model.st_mamba import STMamba

    torch.manual_seed(0)
    adj = np.zeros((207, 207), dtype=np.float32)
    count = lambda m: sum(p.numel() for p in m.parameters())  # noqa: E731
    buffers = lambda m: sum(b.numel() for b in m.buffers())  # noqa: E731
    st, st_risk = STMamba(adj, F_IN, 32, 2, horizon=12), STMamba(adj, F_IN, 32, 2, horizon=12, risk=True)
    mlp = DirectedMLP(adj, 32, 2, horizon=12, risk=True)
    shapes = []
    hooks = []
    for name, mod in [("inp", st.inp), ("blocks.0.gat", st.blocks[0].gat), ("blocks.0.mamba", st.blocks[0].mamba),
                      ("blocks.1", st.blocks[1]), ("norm", st.norm), ("head", st.head)]:
        hooks.append(mod.register_forward_hook(
            lambda m, i, o, name=name: shapes.append(dict(module=name, input=list(i[0].shape), output=list(o.shape)))))
    st.eval()
    with torch.no_grad():
        mean, logb = st(torch.zeros(1, 12, 207, F_IN))
    for h in hooks:
        h.remove()
    per = {k: sum(p.numel() for p in v.parameters()) for k, v in st.named_children()}
    return dict(
        config=dict(nodes=207, history=12, features=F_IN, d_model=32, layers=2, heads=4, horizons=12, d_state=4,
                    d_conv=3),
        stmamba_params=count(st), stmamba_risk_params=count(st_risk), stmamba_buffers=buffers(st),
        directed_risk_params=count(mlp), directed_risk_buffers=buffers(mlp),
        stmamba_params_by_part={k: v for k, v in per.items() if v},
        node_emb=int(st.node_emb.numel()),
        shapes=shapes, output_mean=list(mean.shape), output_logscale=list(logb.shape),
    )


def api_examples():
    import tempfile
    from importlib import import_module

    from fastapi.testclient import TestClient

    from india.observe import metrics

    server = import_module("nito-zenin.web.server")
    out = {}
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        (tmp / "bengaluru").mkdir()
        server.STORE, server.MAPS = tmp, tmp
        (tmp / "india.json").write_text(json.dumps({"bengaluru": {"center": [77.5, 13, 4000], "places": []}}))

        # The fixture from tests/test_map_application.py: three links, not a real city.
        def row(key, speed, forecast):
            return dict(id="bengaluru:" + key, length_m=1000, speed=speed, next_hour_kmh=forecast, free=50,
                        profile=[20] * 21 + [None] * 3, signal=[[31, 5.5]], bump=[], **metrics(speed, 50, 20, 1000))

        rows = [row("a|b", 30, 15), row("b|c", 30, 10), row("a|c", 5, 40)]
        (tmp / "bengaluru" / "snapshot.json").write_text(json.dumps(
            dict(schema=1, city="bengaluru", source_updated=900, rows=rows, ist="2026-12-17T15:36:48+05:30")))
        with TestClient(server.app) as c:
            def call(method, path, **kw):
                res = getattr(c, method)(path, **kw)
                return dict(method=method.upper(), path=path, status=res.status_code,
                            request=kw.get("json"), headers=kw.get("headers"),
                            response=res.json() if res.headers.get("content-type", "").startswith("application/json") else res.headers.get("content-type"))

            out["cities"] = call("get", "/api/cities")
            out["network"] = call("get", "/api/bengaluru/network")
            out["network"]["response"]["rows"] = out["network"]["response"]["rows"][:1]
            out["plan"] = call("post", "/api/bengaluru/plan", json=dict(origin="a", destination="c", stamp=900))
            out["plan_stale"] = call("post", "/api/bengaluru/plan", json=dict(origin="a", destination="c", stamp=30))
            out["collect_refused"] = call("post", "/api/bengaluru/collect")
            out["allocate"] = call("post", "/api/coordination/allocate", json=dict(
                links={"fast": dict(seconds=600, capacity=30), "slow": dict(seconds=780, capacity=70)},
                batches=[dict(trips=100, routes={"fast": ["fast"], "slow": ["slow"]})]))
            rep = call("get", "/api/coordination/replay?demand=36&event=delay&seed=7")
            body = rep["response"]
            rep["response"] = dict(scope=body["scope"], seed=body["seed"], demand=body["demand"], event=body["event"],
                                   window_s=body["window_s"], detection_s=body["detection_s"],
                                   false_alert_windows=body["false_alert_windows"],
                                   windows=f"{len(body['windows'])} windows (first shown)", first_window=body["windows"][0],
                                   policies={k: dict(minutes=r(v["minutes"], 1), peak=r(v["peak"], 3), counts=v["counts"])
                                             for k, v in body["policies"].items()})
            out["replay"] = rep
            out["bad_replay"] = call("get", "/api/coordination/replay?demand=121")
            out["base"] = dict(method="GET", path="/api/bengaluru/base", status=None,
                               response="image/webp file from the map folder (not called: the fixture has no image)")
    return out


def sim():
    sys.path.insert(0, str(REPO))
    rows, first, mfirst = cusum_trace()
    dump(CHARTS / "cusum-trace.json", {
        "type": "xy", "title": "One simulated drop: the CUSUM score climbs to the threshold",
        "desc": f"Simulated route share of 20 riders per window, 40 windows at 0.40 then 0.24 (seed 1000; windows 1 to 50 shown, the score keeps climbing after the alarm). The binomial CUSUM score stays near zero until the change at window 40, then climbs and crosses the 8-nat threshold at window {first}, a delay of {first - 40} windows.",
        "status": "simulated", "source": {"label": "experiments/detector_compare.py trial seed 1000", "href": "/docs/algorithms/#cusum"},
        "xlabel": "window (30 s each)", "ylabel": "CUSUM score S_t (nats)", "xmin": 0, "xmax": 50, "ymin": 0, "ymax": 20,
        "series": [{"name": "score S_t", "tone": "accent", "points": [[x["t"], x["score"]] for x in rows if x["t"] <= 50]}],
        "hlines": [{"y": 8, "label": "threshold h = 8"}],
        "vlines": [{"x": 20, "label": "warm-up ends"}, {"x": 40, "label": "share drops"}, {"x": first, "label": f"alarm (t = {first})"}],
        "digits": 1, "provenance": prov("sim", ["controllers/patterns.py", "experiments/detector_compare.py"]),
    })
    dump(TECH / "cusum-trace.json", dict(rows=rows, first_alarm=first, monitor_first_alarm=mfirst,
                                          provenance=prov("sim", ["controllers/patterns.py"])))
    d = cusum_delays()
    def ecdf(delays, total):
        pts, n = [[0, 0]], 0
        for k in range(1, 41):
            n = sum(1 for x in delays if x <= k)
            pts.append([k, r(n / total, 3)])
        return pts
    dump(CHARTS / "cusum-delay-ecdf.json", {
        "type": "xy", "step": True, "title": "Detection delay, 200 simulated drops from 0.40 to 0.24",
        "desc": f"Empirical cumulative share of 200 simulated drops detected within k windows, n = 20 riders per window. ShareCusum detects all 200 (median {sorted(d['ShareCusum']['delays'])[99]} windows); ShareMonitor misses {d['ShareMonitor']['misses']} within 40 windows.",
        "status": "simulated", "source": {"label": "experiments/detector_compare.py detection_trials", "href": "/docs/detector/"},
        "xlabel": "windows after the drop", "ylabel": "share of drops detected", "xmin": 0, "xmax": 40, "ymin": 0, "ymax": 1,
        "series": [
            {"name": "ShareCusum", "tone": "accent", "points": ecdf(d["ShareCusum"]["delays"], 200)},
            {"name": "ShareMonitor", "tone": "muted", "points": ecdf(d["ShareMonitor"]["delays"], 200)},
        ],
        "digits": 2, "provenance": prov("sim", ["controllers/patterns.py", "experiments/detector_compare.py"]),
    })
    sweep, monitor = cusum_sweep()
    dump(CHARTS / "cusum-sweep.json", {
        "type": "scatter", "path": True,
        "title": "Threshold sweep: fewer false alarms cost a longer delay",
        "desc": "Each point is one CUSUM threshold from 5 to 10 nats at n = 20: false alarms per 1,000 stationary windows (pooled over 14 blocks of 40,000 windows) against median detection delay over 200 simulated drops from 0.40 to 0.24. The old ShareMonitor rule is shown for reference.",
        "status": "simulated", "source": {"label": "experiments/detector_compare.py sweep", "href": "/docs/detector/"},
        "xlabel": "false alarms per 1,000 windows", "ylabel": "median delay (windows)", "ymin": 0,
        "points": [{"x": x["false_alarms_per_1000"], "y": x["median_delay"], "label": f"h={x['threshold']}",
                    "tone": "accent" if x["threshold"] == 8 else None} for x in sweep]
        + [{"x": monitor["false_alarms_per_1000"], "y": monitor["median_delay"], "label": "ShareMonitor", "tone": "muted", "alone": True}],
        "digits": 2, "provenance": prov("sim", ["controllers/patterns.py", "experiments/detector_compare.py"]),
    })
    dump(TECH / "cusum-sweep.json", dict(rows=sweep, monitor=monitor, provenance=prov("sim", ["experiments/detector_compare.py"])))
    steps, real = allocator_trace()
    dump(CHARTS / "allocator-trace.json", {
        "type": "xy", "title": "The greedy allocator on the two-route toy, trip by trip",
        "desc": f"Marginal network cost in seconds of adding one more trip to each route, for each of the 100 trips in the toy batch (fast: 600 s, capacity 30; slow: 780 s, capacity 70). Each trip goes to the cheaper route, so the two curves meet and braid. Final split {real['counts']['fast']} fast, {real['counts']['slow']} slow.",
        "status": "simulated", "source": {"label": "controllers/coordination.py allocate", "href": "/docs/algorithms/#allocator"},
        "xlabel": "trip number in the batch", "ylabel": "marginal cost (s)", "xmin": 0, "xmax": 100,
        "series": [
            {"name": "fast route", "tone": "accent", "points": [[s["step"], s["fast_marginal"]] for s in steps]},
            {"name": "slow route", "tone": "second", "points": [[s["step"], s["slow_marginal"]] for s in steps]},
        ],
        "digits": 0, "provenance": prov("sim", ["controllers/coordination.py", "experiments/herding_providers.py"]),
    })
    dump(TECH / "allocator-trace.json", dict(steps=steps, result=real, provenance=prov("sim", ["controllers/coordination.py"])))
    dump(TECH / "worked-examples.json", dict(worked_examples(), provenance=prov("sim", [
        "controllers/coordination.py", "controllers/splitting.py", "controllers/baselines.py", "controllers/patterns.py",
        "controllers/replay.py", "experiments/herding_providers.py"])))
    dump(TECH / "model-facts.json", dict(model_facts(), provenance=prov("sim", ["model/st_mamba.py", "model/mamba_block.py",
                                                                              "model/directed_mlp.py", "train.py"],
                                                                         "Parameter counts at train.py defaults (d_model 32, 2 layers, 207 nodes); untrained weights.")))
    dump(TECH / "api-examples.json", dict(api_examples(), provenance=prov("sim", ["nito-zenin/web/server.py", "nito-zenin/web/coordination.py",
                                                                             "tests/test_map_application.py"],
                                                                        "In-process FastAPI TestClient on the repo's test fixture (three links, not a real city). No network.")))


# ------------------------------------------------------------------------------------------ status
def status(archive):
    """Collection timeline from the archive's history file names (source timestamps only; nothing else is read)."""
    from datetime import datetime, timedelta, timezone

    ist = timezone(timedelta(hours=5, minutes=30))
    t0 = datetime(2026, 12, 17, tzinfo=ist).timestamp()
    lanes, total = [], 0
    for city in sorted(p.name for p in archive.iterdir() if (p / "history").is_dir()):
        stamps = sorted(int(f.stem) for f in (archive / city / "history").glob("*.json"))
        if not stamps:
            continue
        total += len(stamps)
        runs, start, prev, n = [], stamps[0], stamps[0], 1
        for t in stamps[1:]:
            if t - prev > 4800:
                runs.append((start, prev, n))
                start, n = t, 0
            prev, n = t, n + 1
        runs.append((start, prev, n))
        spans = [{"from": r((a - t0) / 86400, 3), "to": r((max(b, a + 1800) - t0) / 86400, 3),
                  "label": f"{k} snapshot{'s' if k > 1 else ''}", "tone": "main"} for a, b, k in runs]
        gaps = [{"at": r((b - t0) / 86400 + (c - b) / 172800, 3), "label": f"{(c - b) / 3600:.1f} h"}
                for (_, b, _), (c, _, _) in zip(runs, runs[1:]) if c - b >= 8 * 3600]
        lanes.append({"label": f"{city.capitalize()} ({len(stamps)} snapshots)", "spans": spans, "marks": gaps})
    end = max(sp["to"] for l in lanes for sp in l["spans"])
    dump(CHARTS / "collection-timeline.json", {
        "type": "timeline", "title": "When each city was actually collected",
        "desc": f"One lane per city from 17 December 2026 00:00 IST. A blue span is a run of snapshots no more than 80 minutes apart; a mark labels each gap of eight hours or more (the nights, when the laptop collector was off). {total} snapshots in all, read from the archive's file names (source timestamps) at export time.",
        "status": "measured", "source": {"label": "archive history file names", "href": "/docs/how-we-collect-city-data/#timeline"},
        "start": 0, "end": r(max(5, end), 2), "unit": "days from 17 Dec", "lanes": lanes,
        "provenance": prov("status", ["india/pipeline.py archive layout", "archive <city>/history/*.json file names"]),
    })


# ------------------------------------------------------------------------------------------ eval
def eval_curves(eval_dir, cache):
    import numpy as np

    sys.path.insert(0, str(eval_dir))
    from bank_io import Bank
    from common import HORIZONS_EVENT, SLOW_MPH, boot_auc_ap, day_hist, make_edges, reliability_points, roc_from_hist

    B = Bank(cache / "bank_metrla_val.npz", cache / "metrla_val_repo_preds.npz")
    res = json.loads((eval_dir / "results/metrla_eval.json").read_text())
    names = {"persistence": "persistence", "xgb": "XGBoost clf", "mlp_risk_head": "MLP risk head", "stmamba": "ST-Mamba"}
    tone = {"stmamba": "accent", "mlp_risk_head": "second", "persistence": "muted", "ridge": None, "xgb": None}
    inputs = ["research/2026-12-20/eval/bank_io.py", "research/2026-12-20/eval/common.py",
              "research/2026-12-20/eval/results/metrla_eval.json", "eval cache bank_metrla_val.npz + metrla_val_repo_preds.npz"]

    def arrays(j, subset):
        h = HORIZONS_EVENT[j]
        y = B.Y[:, h - 1]
        m = y > 0
        if subset == "onset":
            m &= B.cur >= 50
        lab = (y < SLOW_MPH)[m].astype(int)
        day = np.broadcast_to(B.day_idx[:, None], y.shape)[m]
        return m, lab, day

    grid = np.geomspace(0.002, 1, 30)
    out = {}
    for subset in ("all", "onset"):
        j = 1  # +30 min
        m, lab, day = arrays(j, subset)
        roc_series, pr_series, check = [], [], {}
        for name in names:
            s = B.prob[name][:, j][m]
            hd = day_hist(s, lab, day, B.D, make_edges(s))
            fpr, tpr, auc, rec, prec, ap = roc_from_hist(hd.sum(0))
            stored = res["a_roc_pr"][subset]["h30"]["models"][name]["auc"][0]
            assert abs(auc - stored) < 1e-6, (name, auc, stored)
            check[name] = dict(auc=r(auc), ap=r(ap), stored_auc=r(stored))
            ti = np.interp(grid, fpr, tpr)
            series = {"name": f"{names[name]} {auc:.3f}", "tone": tone[name], "points": [[r(x, 4), r(y, 4)] for x, y in zip(grid, ti)]}
            if name == "stmamba":
                rng = np.random.default_rng(0)
                boots = []
                for _ in range(200):
                    f2, t2, *_ = roc_from_hist(hd[rng.integers(0, B.D, B.D)].sum(0))
                    boots.append(np.interp(grid, f2, t2))
                lo, hi = np.percentile(np.array(boots), [2.5, 97.5], axis=0)
                series["band"] = [[r(x, 4), r(a, 4), r(b, 4)] for x, a, b in zip(grid, lo, hi)]
            roc_series.append(series)
            rg = np.linspace(0.02, 1, 25)
            order = np.argsort(rec)
            pi = np.interp(rg, rec[order], prec[order])
            pr_series.append({"name": f"{names[name]} {ap:.3f}", "tone": tone[name], "points": [[r(x, 3), r(y, 3)] for x, y in zip(rg, pi)]})
        rate = float(lab.mean())
        sub = "all observed targets" if subset == "all" else "onset (sensor at 50 mph or more now)"
        dump(CHARTS / f"roc-{subset}.json", {
            "type": "xy", "title": f"ROC at +30 min, {sub}",
            "desc": f"True-positive rate against false-positive rate for the event speed below 35 mph in 30 minutes, METR-LA validation block, {len(lab):,} sensor-targets, event rate {rate:.1%}. The false-positive axis is logarithmic so the low-alarm region, where an operator would work, is visible. ST-Mamba carries a 95% day-block bootstrap band.",
            "status": "measured", "source": {"label": "report 14, eval harness", "href": "/docs/model-internals/#curves"},
            "xlabel": "false-positive rate (log)", "ylabel": "true-positive rate", "xlog": True, "xmin": 0.002, "xmax": 1, "ymin": 0, "ymax": 1,
            "diagonal": True, "series": roc_series, "digits": 3,
            "provenance": prov("eval", inputs, f"AUC values re-derived and checked against metrla_eval.json: {check}"),
        })
        dump(CHARTS / f"pr-{subset}.json", {
            "type": "xy", "title": f"Precision-recall at +30 min, {sub}",
            "desc": f"Precision against recall for the event speed below 35 mph in 30 minutes, METR-LA validation block. The dashed line is the event rate {rate:.1%}, the precision of guessing. Series names carry average precision.",
            "status": "measured", "source": {"label": "report 14, eval harness", "href": "/docs/model-internals/#curves"},
            "xlabel": "recall", "ylabel": "precision", "xmin": 0, "xmax": 1, "ymin": 0, "ymax": 1,
            "hlines": [{"y": r(rate, 3), "label": f"event rate {rate:.1%}"}], "series": pr_series, "digits": 3,
            "provenance": prov("eval", inputs),
        })
        out[subset] = check
    # reliability, +60 min (where the report reads the plot)
    j = 2
    m, lab, day = arrays(j, "all")
    rel = []
    for name in ("stmamba", "mlp_risk_head", "persistence"):
        p = np.clip(B.prob[name][:, j][m].astype(np.float64), 0, 1)
        x, y = reliability_points(p, lab)
        g3 = lambda v: float(f"{v:.3g}")  # noqa: E731
        rel.append({"name": names[name], "tone": tone[name], "points": [[g3(a), g3(b)] for a, b in zip(x, y) if a > 0 and b > 0]})
    dump(CHARTS / "reliability.json", {
        "type": "xy", "title": "Reliability at +60 min: predicted against observed frequency",
        "desc": "Mean predicted probability of speed below 35 mph against the observed frequency, 15 equal-mass bins, METR-LA validation block, both axes logarithmic (a bin with no observed event cannot be drawn on a log axis and is left out; the table keeps the rest). Points on the diagonal are calibrated. In its lowest bins ST-Mamba's Laplace tail predicts about one in a million while the event happens about one time in a thousand, far above the diagonal; the binary risk head stays on it.",
        "status": "measured", "source": {"label": "report 14 section 3.3", "href": "/docs/model-internals/#curves"},
        "xlabel": "mean predicted probability (log)", "ylabel": "observed frequency (log)", "xlog": True, "ylog": True,
        "xmin": 0.000001, "xmax": 1, "ymin": 0.0001, "ymax": 1, "diagonal": True, "dots": True, "series": rel, "digits": 6,
        "provenance": prov("eval", inputs),
    })
    # error vs horizon with day-block bands, straight from the stored JSON
    per = res["c_error"]["per_horizon"]
    hs = [5 * k for k in range(1, 13)]
    ser = []
    for name, label, t in (("persistence", "persistence", "muted"), ("ridge", "ridge", None), ("mlp", "directed MLP", "second"), ("stmamba", "ST-Mamba", "accent")):
        pts = [[h, r(per[name][f"h{h}"]["mae"][0], 3)] for h in hs]
        s = {"name": label, "tone": t, "points": pts}
        if name in ("stmamba", "persistence"):
            s["band"] = [[h, r(per[name][f"h{h}"]["mae"][1], 3), r(per[name][f"h{h}"]["mae"][2], 3)] for h in hs]
        ser.append(s)
    dump(CHARTS / "mae-horizon-band.json", {
        "type": "xy", "title": "Forecast error against horizon, 5 to 60 minutes",
        "desc": "Mean absolute error in mph on observed METR-LA validation targets at each of the 12 horizons, for persistence, ridge, the directed MLP and ST-Mamba. Shaded bands are 95% day-block bootstrap intervals for persistence and ST-Mamba; they overlap because day-to-day variation is shared, so paired differences are the tighter test.",
        "status": "measured", "source": {"label": "report 14 section 3.1", "href": "/docs/model-internals/#curves"},
        "xlabel": "horizon (minutes)", "ylabel": "MAE (mph)", "xmin": 5, "xmax": 60, "series": ser, "digits": 2,
        "provenance": prov("eval", ["research/2026-12-20/eval/results/metrla_eval.json"]),
    })
    # AUC all vs onset at +30 as a dumbbell
    rows = []
    for name in ("persistence", "ha", "ridge", "xgb", "mlp", "mlp_risk_head", "stmamba"):
        a = res["a_roc_pr"]["all"]["h30"]["models"][name]["auc"][0]
        o = res["a_roc_pr"]["onset"]["h30"]["models"][name]["auc"][0]
        rows.append({"label": {"ha": "weekly avg", "mlp": "directed MLP", "ridge": "ridge", **names}.get(name, name), "a": r(a), "b": r(o),
                     "tone": {"stmamba": "accent", "mlp_risk_head": "second", "persistence": "muted"}.get(name)})
    dump(CHARTS / "auc-dumbbell.json", {
        "type": "dumbbell", "title": "AUROC at +30 min: all targets against onset only",
        "desc": "For each model, AUROC on all observed targets (open circle) and on onset targets only (filled dot), where the sensor is at 50 mph or more now. Every model loses ground on onset; persistence loses the most, the risk head the least.",
        "status": "measured", "source": {"label": "report 14 section 3.2", "href": "/docs/model-internals/#curves"},
        "aLabel": "all targets", "bLabel": "onset only", "min": 0.65, "max": 1, "rows": rows, "digits": 3,
        "provenance": prov("eval", ["research/2026-12-20/eval/results/metrla_eval.json"]),
    })
    g = json.loads((eval_dir / "results/metrla_mlp_vs_stmamba_gate.json").read_text())["gate_classification"]
    lab = {"pred_change": "predicted change", "frac_slow": "share slow", "mlp_spread": "MLP spread", "recent_err": "recent error",
           "net_mean": "network mean", "frac_drop10": "share dropped", "volatility": "volatility",
           "xgb_time_of_day": "XGB clock only", "xgb_all_features": "XGB all 13", "xgb_all_regress_gain": "XGB gain"}
    dump(CHARTS / "gate-features.json", {
        "type": "scatter", "title": "Which window features predict that ST-Mamba will help?",
        "desc": "Each point is one candidate gate signal for the label ST-Mamba beats the MLP by more than 0.10 mph on a window: AUROC against average precision, 3,257 METR-LA validation windows, cross-fitted by day blocks. The XGBoost model on time of day alone matches the model on all 13 features: the gate is essentially a clock.",
        "status": "measured", "source": {"label": "report 14 section 4.1", "href": "/docs/model-internals/#selection"},
        "xlabel": "AUROC", "ylabel": "average precision", "xmin": 0.55, "xmax": 0.9, "ymin": 0.4, "ymax": 0.8,
        "points": [{"x": r(v["auc"][0]), "y": r(v["ap"][0], 2), "label": lab[k],
                    "tone": "accent" if k == "xgb_time_of_day" else ("second" if k.startswith("xgb") else None)} for k, v in g.items()],
        "digits": 3, "provenance": prov("eval", ["research/2026-12-20/eval/results/metrla_mlp_vs_stmamba_gate.json"]),
    })
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("what", choices=["sim", "eval", "status"])
    ap.add_argument("--archive", type=Path, default=REPO / "output/india")
    ap.add_argument("--eval-dir", type=Path, default=REPO / "research/2026-12-20/eval")
    ap.add_argument("--cache", type=Path)
    a = ap.parse_args()
    if a.what == "sim":
        sim()
    elif a.what == "status":
        status(a.archive.resolve())
    else:
        if not a.cache:
            ap.error("eval needs --cache")
        print(json.dumps(eval_curves(a.eval_dir.resolve(), a.cache.resolve()), indent=1))
