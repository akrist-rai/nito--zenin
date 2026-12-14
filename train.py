"""
Train a forecaster.

    python generate_data.py                       # or: python -m dataset.metr_la ...
    python train.py --model stmamba --epochs 15
    python train.py --model gru     --name gru

Models: stmamba | stmamba_emb (v2 adaptive embeddings) | stmamba_static (no adaptive graph) | stmamba_nograph (no GAT) | gru
Outputs -> runs/<name>/{best.pt, last.pt, config.json, log.csv}
"""
import argparse
import json
import os
import time

import numpy as np
import torch
from torch.optim import AdamW
from torch.optim.lr_scheduler import ReduceLROnPlateau
from torch.utils.data import DataLoader

from dataset.traffic_dataset import F_IN, load_world, make_splits
from model.baselines import GRUBaseline
from model.st_mamba import STMamba
from utils.early_stopping import EarlyStopping
from utils.logger import CSVLogger
from utils.metrics import laplace_nll, masked_mae
from utils.seed import set_seed


def build_model(kind, adj, d_model=32, layers=2, horizon=12):
    if kind == "stmamba":
        return STMamba(adj, F_IN, d_model, layers, horizon=horizon)
    if kind == "stmamba_static":
        return STMamba(adj, F_IN, d_model, layers, horizon=horizon, dynamic_graph=False)
    if kind == "stmamba_emb":
        return STMamba(adj, F_IN, d_model, layers, horizon=horizon, adaptive_emb=True)
    if kind == "stmamba_nograph":
        return STMamba(adj, F_IN, d_model, layers, horizon=horizon, use_graph=False)
    if kind == "gru":
        return GRUBaseline(F_IN, d_model * 2, horizon)
    raise ValueError(kind)


def batch_loss(model, X, Y, scaler):
    mask = (Y > 0).float()
    Yz = scaler.transform(Y)
    mean, logb = model(X)
    return laplace_nll(mean, logb, Yz, mask), mean


@torch.no_grad()
def validate(model, loader, scaler, device, max_batches=None):
    model.eval()
    tot, n = 0.0, 0
    for i, (X, Y) in enumerate(loader):
        if max_batches and i >= max_batches:
            break
        X, Y = X.to(device), Y.to(device)
        _, mean = batch_loss(model, X, Y, scaler)
        tot += masked_mae(scaler.inverse(mean), Y).item()
        n += 1
    return tot / max(n, 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/synthetic_la.npz")
    ap.add_argument("--model", default="stmamba")
    ap.add_argument("--name", default=None)
    ap.add_argument("--runs-dir", default="runs", help="where run folders are written")
    ap.add_argument("--epochs", type=int, default=15)
    ap.add_argument("--batch", type=int, default=32)
    ap.add_argument("--d-model", type=int, default=32)
    ap.add_argument("--layers", type=int, default=2)
    ap.add_argument("--lr", type=float, default=2e-3)
    ap.add_argument("--max-train-batches", type=int, default=0, help="cap batches/epoch (CPU runs)")
    ap.add_argument("--patience", type=int, default=6)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--threads", type=int, default=0)
    ap.add_argument("--init", default=None, help="warm-start weights (.pt), appends to the existing log")
    a = ap.parse_args()

    set_seed(a.seed)
    if a.threads:
        torch.set_num_threads(a.threads)
    name = a.name or a.model
    out = os.path.join(a.runs_dir, name)
    os.makedirs(out, exist_ok=True)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    world = load_world(a.data)
    sets, scaler, _ = make_splits(world)
    adj = world["adj"]
    tr = DataLoader(sets["train"], a.batch, shuffle=True, drop_last=True)
    va = DataLoader(sets["val"], 64)

    model = build_model(a.model, adj, a.d_model, a.layers).to(device)
    n_par = sum(p.numel() for p in model.parameters())
    print(f"{name}: {n_par:,} params | train {len(sets['train'])} val {len(sets['val'])} windows | {device}")

    opt = AdamW(model.parameters(), lr=a.lr, weight_decay=1e-4)
    sched = ReduceLROnPlateau(opt, factor=0.5, patience=2)
    stop = EarlyStopping(a.patience)
    if a.init:
        model.load_state_dict(torch.load(a.init, map_location=device))
        print(f"warm start from {a.init}")
    log = CSVLogger(os.path.join(out, "log.csv"), reset=not a.init)
    json.dump({**vars(a), "params": n_par, "scaler": [scaler.mean, scaler.std]},
              open(os.path.join(out, "config.json"), "w"), indent=2)

    best = validate(model, va, scaler, device) if a.init else float("inf")
    for ep in range(a.epochs):
        model.train()
        t0, run, nb = time.time(), 0.0, 0
        for i, (X, Y) in enumerate(tr):
            if a.max_train_batches and i >= a.max_train_batches:
                break
            X, Y = X.to(device), Y.to(device)
            loss, _ = batch_loss(model, X, Y, scaler)
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 5.0)
            opt.step()
            run += loss.item()
            nb += 1
        val = validate(model, va, scaler, device)
        sched.step(val)
        log.log(ep, run / nb, val)
        if val < best:
            best = val
            torch.save(model.state_dict(), os.path.join(out, "best.pt"))
        print(f"epoch {ep:02d} | train {run / nb:.4f} | val MAE {val:.3f} mph | "
              f"lr {opt.param_groups[0]['lr']:.1e} | {time.time() - t0:.0f}s", flush=True)
        if stop.step(val):
            print("early stopping")
            break
    print(f"best val MAE {best:.3f}")


if __name__ == "__main__":
    main()
