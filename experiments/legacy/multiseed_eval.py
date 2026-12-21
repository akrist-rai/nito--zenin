"""Aggregate the seed runs: test MAE at 15/30/60 min, mean +- std over seeds, plus a paired difference.

    python -m experiments.legacy.multiseed_eval   # after: bash experiments/legacy/run_seeds.sh
"""
import argparse
import glob
import json
import re

import numpy as np
import torch
from torch.utils.data import DataLoader

from dataset.traffic_dataset import load_world, make_splits
from experiments.legacy.train import build_model

HZ = {"15 min": 2, "30 min": 5, "60 min": 11}


@torch.no_grad()
def test_mae(run, sets, scaler, adj, runs_dir="runs"):
    cfg = json.load(open(f"{runs_dir}/{run}/config.json"))
    m = build_model(cfg["model"], adj, cfg["d_model"], cfg["layers"])
    m.load_state_dict(torch.load(f"{runs_dir}/{run}/best.pt", map_location="cpu"))
    m.eval()
    err, cnt = np.zeros(12), np.zeros(12)
    for X, Y in DataLoader(sets["test"], 64):
        mu, _ = m(X)
        mu = scaler.inverse(mu)
        obs = (Y > 0).float()
        err += ((mu - Y).abs() * obs).sum((0, 2)).numpy()
        cnt += obs.sum((0, 2)).numpy()
    return err / cnt, sum(p.numel() for p in m.parameters())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/synthetic_la.npz")
    ap.add_argument("--runs-dir", default="runs")
    ap.add_argument("--out", default="results/multiseed.md")
    a = ap.parse_args()
    world = load_world(a.data)
    if str(world.get("data_kind", "unknown")) != "synthetic":
        ap.error("Historical synthetic report only. Use python -m experiments.compare for validation runs.")
    sets, scaler, _ = make_splits(world)
    res = {}
    for d in sorted(glob.glob(f"{a.runs_dir}/seed_*_s*/best.pt")):
        run = d.split("/")[-2]
        model, seed = re.match(r"seed_(.+)_s(\d+)", run).groups()
        res.setdefault(model, {})[int(seed)], params = test_mae(run, sets, scaler, world["adj"], a.runs_dir)
        res[model]["params"] = params
    lines = ["| model | params | " + " | ".join(HZ) + " | seeds |", "|---|---|" + "---|" * (len(HZ) + 1)]
    for model, r in res.items():
        seeds = sorted(k for k in r if k != "params")
        cells = []
        for h in HZ.values():
            v = np.array([r[s][h] for s in seeds])
            cells.append(f"{v.mean():.3f} ± {v.std(ddof=1) if len(v) > 1 else 0:.3f}")
        lines.append(f"| {model} | {r['params']:,} | " + " | ".join(cells) + f" | {len(seeds)} |")
    base, new = res.get("stmamba"), res.get("stmamba_emb")
    if base and new:
        common = sorted(set(base) & set(new) - {"params"})
        lines.append("")
        for name, h in HZ.items():
            d = np.array([new[s][h] - base[s][h] for s in common])
            lines.append(f"- paired MAE change (emb − v1), {name}: {d.mean():+.3f} mph "
                         f"(per seed: {', '.join(f'{x:+.3f}' for x in d)})")
    open(a.out, "w").write("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
