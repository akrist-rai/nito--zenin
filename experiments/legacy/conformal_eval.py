"""Calibrate the Laplace head with conformal prediction and compare coverage on the test split.

    python -m experiments.legacy.conformal_eval --run stmamba-cal --alpha 0.2 [--shift 0.85]

Rows: raw Laplace interval | split conformal (dedicated calibration split) | online ACI.
--shift multiplies test labels only in the 2nd half of the window sequence (a synthetic regime
shift, NOT real drift) to show how each interval behaves when exchangeability breaks.
"""
import argparse
from pathlib import Path
import os

import numpy as np
import torch
from torch.utils.data import DataLoader

from experiments.evaluate_run import load_run
from utils.conformal import aci_run, conformal_q, evaluate_intervals, scores


@torch.no_grad()
def predict(model, ds, scaler, bs=64):
    mu, lb, ys = [], [], []
    for X, Y in DataLoader(ds, bs):
        m, l = model(X)
        if l is None:
            raise ValueError("This model has no Laplace head")
        mu.append(scaler.inverse(m).numpy()); lb.append((l + np.log(scaler.std)).numpy()); ys.append(Y.numpy())  # b: z-space -> mph
    return np.concatenate(mu), np.concatenate(lb), np.concatenate(ys)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", default="stmamba")
    ap.add_argument("--runs-dir", default="runs")
    ap.add_argument("--data", default="data/synthetic_la.npz")
    ap.add_argument("--alpha", type=float, default=0.2)
    ap.add_argument("--shift", type=float, default=1.0)
    ap.add_argument("--out", default="results/conformal.csv")
    a = ap.parse_args()

    if not 0 < a.alpha < 1 or not np.isfinite(a.shift) or a.shift <= 0:
        ap.error("Choose 0 < alpha < 1 and a finite positive label multiplier")
    model, cfg, sets, scaler, _ = load_run(Path(a.runs_dir) / a.run, a.data)
    if 'cal' not in sets or cfg.get('loss') == 'mae':
        raise ValueError("Calibration requires a probabilistic model trained with --calibration-split")
    v_mu, v_lb, v_y = predict(model, sets["cal"], scaler)
    t_mu, t_lb, t_y = predict(model, sets["test"], scaler)
    if a.shift != 1.0:
        half = len(t_y) // 2
        t_y = t_y.copy(); t_y[half:] = t_y[half:] * a.shift   # missing (0) stays 0
    vs, vm = scores(v_mu, v_lb, v_y)
    ts, tm = scores(t_mu, t_lb, t_y)

    z = np.log(1.0 / a.alpha)                                # Laplace (1-alpha) central half-width / b
    rows = {"laplace_raw": np.full(v_mu.shape[1], z),
            "split_conformal": conformal_q(vs, vm, a.alpha),
            "aci_online": aci_run(vs, vm, ts, tm, a.alpha)}
    half = len(t_y) // 2
    lines = ["method,coverage,width_mph,coverage_first_half,coverage_second_half"]
    print(f"run={a.run} target={1 - a.alpha:.2f} shift={a.shift}")
    for k, q in rows.items():
        cov, w = evaluate_intervals(q, t_lb, t_mu, t_y)
        qa, qb = (q, q) if np.ndim(q) == 1 else (q[:half], q[half:])
        c1, _ = evaluate_intervals(qa, t_lb[:half], t_mu[:half], t_y[:half])
        c2, _ = evaluate_intervals(qb, t_lb[half:], t_mu[half:], t_y[half:])
        print(f"{k:16s} coverage {cov:.3f} | width {w:.2f} mph | 1st half {c1:.3f} | 2nd half {c2:.3f}")
        lines.append(f"{k},{cov:.4f},{w:.3f},{c1:.4f},{c2:.4f}")
    os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
    out = a.out.replace(".csv", f"_{a.run}_shift{a.shift}.csv")
    open(out, "w").write("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
