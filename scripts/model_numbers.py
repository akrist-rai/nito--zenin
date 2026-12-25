"""Collect what the documentation draws about the forecasting models into green/models.json. Reads data and recorded
scores only: no model runs here. Of the Indian archive it keeps when snapshots were taken, never a speed.

    python scripts/model_numbers.py --data traffic.npz     # the METR-LA file that proof/data.py reads
"""

import argparse
import csv
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from india.models import temporal_pairs  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
LA = ROOT / "output/metr-la"
NAMES = {"blend": "average of all", "average_3": "average of three", "lightgbm": "LightGBM", "st_mamba": "ST-Mamba", "graph_net": "graph network", "stid": "STID", "mlp": "MLP per sensor", "mamba_alone": "Mamba, no road map",
         "forest": "random forest", "linear": "linear", "gru": "GRU", "usual": "the usual speed", "persistence": "as now", "xgboost": "XGBoost"}


def tidy(x, digits=3):
    if isinstance(x, float):
        return round(x, digits)
    if isinstance(x, list):
        return [tidy(v, digits) for v in x]
    return {k: tidy(v, digits) for k, v in x.items()} if isinstance(x, dict) else x


def los_angeles(path):
    """Where the detectors are, how a week looks, and how much is missing on each day."""
    with np.load(path, allow_pickle=False) as z:
        raw, adj, ids, weekday = z["data"][..., 0], z["adj"], [int(i) for i in z["sensor_ids"]], int(z["start_dow"])
    speed = np.where(raw > 0, raw, np.nan)
    with (ROOT / "data/real/graph_sensor_locations.csv").open() as f:
        where = {int(r["sensor_id"]): (float(r["longitude"]), float(r["latitude"])) for r in csv.DictReader(f)}
    at = np.array([where[i] for i in ids])
    a, b = np.nonzero(np.triu((adj + adj.T > 0.1) & ~np.eye(len(ids), dtype=bool)))
    train = speed[:23990]
    rows = np.arange(len(train))
    day, hour = (rows // 288 + weekday) % 7, rows % 288 // 12
    week = [[float(np.nanmean(train[(day == d) & (hour == h)])) for h in range(24)] for d in range(7)]
    lost = np.isnan(speed).reshape(119, 288, -1).mean((1, 2))
    seen = train[np.isfinite(train)]
    return {"ids": ids, "at": at.round(4).tolist(), "links": np.stack([a, b], 1).tolist(), "week": week, "missing": lost.tolist(), "mean": float(seen.mean()), "sd": float(seen.std()),
            "histogram": np.histogram(seen, bins=np.arange(0, 76, 5))[0].tolist(), "usual_day": [float(np.nanmean(train[(day < 5) & (rows % 288 // 3 == q)])) for q in range(96)]}


def india():
    ist, out = timezone(timedelta(hours=5, minutes=30)), {}
    for folder in sorted(p for p in (ROOT / "output/india").iterdir() if (p / "history").is_dir() and (p / "streets.flow").exists()):
        shots = sorted((json.loads(f.read_text()) for f in (folder / "history").glob("*.json")), key=lambda h: h["source_updated"])
        stamp = lambda t: (lambda d: [d.day, round(d.hour + d.minute / 60, 2)])(datetime.fromtimestamp(t, ist))
        out[folder.name] = {"snapshots": [stamp(h["source_updated"]) for h in shots], "pairs": [[stamp(a["source_updated"]), stamp(b["source_updated"])] for a, b in temporal_pairs(shots)], "links": int(np.median([len(h["rows"]) for h in shots]))}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    args = ap.parse_args()
    exam = json.loads((LA / "exam.json").read_text())
    trees = json.loads((LA / "trees/result/trees/trees.json").read_text())["experiments"]
    runs = {}
    for name in ("stmamba-s1", "stmamba-s2", "stmamba-s3", "stmamba_nograph-s1"):
        log = LA / f"neural/result/neural/{name}/log.csv"
        if log.exists():
            runs[name] = [float(r["val_mae"]) for r in csv.DictReader(log.open())]
    out = {
        "source": "METR-LA, 207 detectors, 2012. Exam: the last 24 days, opened once on 24 December 2026. Rehearsal: the 12 days before, used to choose.",
        "los_angeles": los_angeles(args.data),
        "india": india(),
        "rehearsal": [{"name": r["name"], "mae": r["steps"][-1]["mae"]} for r in json.loads((ROOT / "output/metr-la-extra/scores.json").read_text())["table"]],
        "exam": [{"name": NAMES[r["name"]], "minutes": [s["minutes"] for s in r["steps"]], "mae": [s["mae"] for s in r["steps"]]} for r in exam["forecast"] if r["name"] in NAMES],
        "hours": {k: exam["slices"]["by_hour"][k] for k in ("persistence", "usual", "lightgbm", "st_mamba")},
        "states": {k: exam["slices"]["by_state"][k] for k in ("count", "persistence", "usual", "lightgbm", "st_mamba")},
        "new_jam": {k: exam["slices"]["new_jam"][k] for k in ("count", "persistence", "usual", "lightgbm", "st_mamba")},
        "jam": {"share": exam["jam"]["share"], "new_share": exam["jam"]["new_share"], "roads": exam["jam"]["roads"], "models": exam["jam"]["models"]},
        "chance": exam["chance"],
        "training": runs,
        "days": {k: v["error"] for k, v in trees["days"].items()},
        "cost": json.loads((LA / "serve/cost.json").read_text()),
    }
    (ROOT / "green/models.json").write_text(json.dumps(tidy(out), separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
