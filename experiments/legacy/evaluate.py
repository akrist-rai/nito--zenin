"""
Evaluate all trained runs + non-learned baselines on the held-out TEST split.

    python -m experiments.legacy.evaluate                # -> results/forecast_metrics.{csv,md}, plots
Reports MAE / RMSE / MAPE at 15, 30 and 60 min (steps 3, 6, 12), plus the
average over all 12 steps, and (for probabilistic models) 80% interval coverage.
"""
import argparse
import json
import os

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import torch
from torch.utils.data import DataLoader

from dataset.traffic_dataset import load_world, make_splits
from model.baselines import HistoricalAverage
from experiments.legacy.train import build_model
from utils.metrics import interval_coverage, masked_mae, masked_mape, masked_rmse

HORIZONS = {"15 min": 2, "30 min": 5, "60 min": 11}   # zero-based step index


def collect(model, loader, scaler):
    P, Y, B = [], [], []
    model.eval()
    with torch.no_grad():
        for X, y in loader:
            mean, logb = model(X)
            P.append(scaler.inverse(mean))
            Y.append(y)
            B.append(None if logb is None else logb)
    return torch.cat(P), torch.cat(Y), (None if B[0] is None else torch.cat(B))


def row(name, pred, true, logb=None, scaler=None):
    r = {"model": name}
    for h, i in HORIZONS.items():
        r[f"MAE {h}"] = masked_mae(pred[:, i], true[:, i]).item()
        r[f"RMSE {h}"] = masked_rmse(pred[:, i], true[:, i]).item()
        r[f"MAPE% {h}"] = masked_mape(pred[:, i], true[:, i]).item()
    r["MAE avg"] = masked_mae(pred, true).item()
    r["RMSE avg"] = masked_rmse(pred, true).item()
    if logb is not None:
        mask = (true > 0).float()
        # logb lives in z-space; the coverage test is scale-free if the target is z-scored too
        r["80% coverage"] = interval_coverage(scaler.transform(pred), logb, scaler.transform(true), mask).item()
    return r


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/synthetic_la.npz")
    ap.add_argument("--runs", default="runs")
    ap.add_argument("--out", default="results")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)

    world = load_world(a.data)
    if str(world.get("data_kind", "unknown")) != "synthetic":
        ap.error("Historical synthetic report only. Use python -m experiments.evaluate_run for real data.")
    sets, scaler, bounds = make_splits(world)
    test = sets["test"]
    loader = DataLoader(test, 128)
    raw = world["data"][..., 0]
    spd, sdow = int(world["steps_per_day"]), int(world["start_dow"])
    t0 = bounds["test"][0]

    rows, store = [], {}
    # ---- non-learned baselines ----
    Y = torch.stack([test[i][1] for i in range(len(test))])
    last = torch.stack([test.raw[i + test.hist - 1] for i in range(len(test))])
    persist = last.unsqueeze(1).repeat(1, 12, 1)
    # persistence on a missing last reading is meaningless -> use last observed value
    for i in range(len(test)):
        for n in np.where(last[i].numpy() == 0)[0]:
            seen = test.raw[i:i + test.hist, n]
            nz = seen[seen > 0]
            persist[i, :, n] = nz[-1] if len(nz) else scaler.mean
    ha = HistoricalAverage(raw[slice(*bounds["train"])], spd, sdow)
    HA = torch.tensor(np.stack([ha.predict(t0 + i + test.hist, 12) for i in range(len(test))]), dtype=torch.float32)
    rows += [row("Historical Average", HA, Y), row("Persistence (last value)", persist, Y)]
    store["Historical Average"], store["Persistence (last value)"] = HA, persist

    # ---- trained models ----
    pretty = {"stmamba": "ST-Mamba (full)", "stmamba_static": "ST-Mamba, static graph only",
              "stmamba_nograph": "ST-Mamba, no GAT (temporal only)", "gru": "GRU (per-sensor)"}
    for name in ["gru", "stmamba_nograph", "stmamba_static", "stmamba"]:
        d = os.path.join(a.runs, name)
        if not os.path.exists(os.path.join(d, "best.pt")):
            continue
        cfg = json.load(open(os.path.join(d, "config.json")))
        if cfg.get("calibration_split") or cfg.get("loss") == "mae":
            ap.error("Use experiments.evaluate_run for calibration or MAE-only runs")
        m = build_model(cfg["model"], world["adj"], cfg["d_model"], cfg["layers"])
        m.load_state_dict(torch.load(os.path.join(d, "best.pt"), map_location="cpu"))
        p, y, lb = collect(m, loader, scaler)
        r = row(pretty[name], p, y, lb, scaler)
        r["params"] = cfg["params"]
        rows.append(r)
        store[pretty[name]] = p

    df = pd.DataFrame(rows)
    df.round(3).to_csv(os.path.join(a.out, "forecast_metrics.csv"), index=False)
    cols = ["model", "MAE 15 min", "MAE 30 min", "MAE 60 min", "RMSE 60 min", "MAPE% 60 min", "MAE avg"]
    with open(os.path.join(a.out, "forecast_metrics.md"), "w") as f:
        f.write(df[cols].round(2).to_markdown(index=False))
    print(df[cols + (["80% coverage"] if "80% coverage" in df else [])].round(3).to_string(index=False))

    # ---- plots ----
    fig, ax = plt.subplots(figsize=(7, 4.5))
    for name, p in store.items():
        err = [masked_mae(p[:, h], Y[:, h]).item() for h in range(12)]
        ax.plot(np.arange(1, 13) * 5, err, marker="o", ms=3, label=name)
    ax.set(xlabel="Forecast horizon (min)", ylabel="Test MAE (mph)", title="Error vs horizon")
    ax.grid(alpha=.3); ax.legend(fontsize=7)
    fig.tight_layout(); fig.savefig(os.path.join(a.out, "mae_vs_horizon.png"), dpi=150); plt.close(fig)

    best = "ST-Mamba (full)" if "ST-Mamba (full)" in store else list(store)[-1]
    node = 0
    day0 = int(spd * 1) if len(Y) >= 2 * spd else 0  # one day into the test split
    sl = slice(day0, min(day0 + spd, len(Y)))
    fig, ax = plt.subplots(figsize=(10, 4))
    truth = np.where(Y[sl, 5, node].numpy() > 0, Y[sl, 5, node].numpy(), np.nan)   # hide missing readings
    ax.plot(np.arange(len(truth)) * 5 / 60, truth, label="truth (t+30min)", color="k", lw=1.2)
    for name in ("Historical Average", best):
        ax.plot(np.arange(len(truth)) * 5 / 60, store[name][sl, 5, node], label=name, lw=1)
    ax.set(xlabel="hour of day", ylabel="speed (mph)", title=f"30-min-ahead forecast, sensor {node}")
    ax.legend(fontsize=8); ax.grid(alpha=.3)
    fig.tight_layout(); fig.savefig(os.path.join(a.out, "forecast_example.png"), dpi=150); plt.close(fig)


if __name__ == "__main__":
    main()
