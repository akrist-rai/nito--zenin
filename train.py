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
import hashlib
import random
import platform
import subprocess
import time

import numpy as np
import torch
from torch.optim import AdamW
from torch.optim.lr_scheduler import ReduceLROnPlateau
from torch.utils.data import DataLoader

from dataset.traffic_dataset import F_IN, load_world, make_splits
from model.baselines import GRUBaseline
from model.compact import IdentityMLP, TemporalLinear
from model.st_mamba import STMamba
from utils.early_stopping import EarlyStopping
from utils.logger import CSVLogger
from utils.metrics import laplace_nll, masked_mae
from utils.seed import set_seed


def build_model(kind, adj, d_model=32, layers=2, horizon=12):
    if kind == "identity_mlp":
        return IdentityMLP(len(adj), d_model, layers, horizon=horizon)
    if kind == "linear":
        return TemporalLinear(horizon=horizon)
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
        mask = Y > 0
        tot += (scaler.inverse(mean) - Y).abs()[mask].sum().item()
        n += mask.sum().item()
    if not n:
        raise ValueError("Validation has no observed targets")
    return tot / n


def file_digest(path):
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def atomic_save(value, path):
    temp = str(path) + ".tmp"
    torch.save(value, temp)
    os.replace(temp, path)


def rng_state(generator):
    n = np.random.get_state()
    return {"python": random.getstate(), "numpy": (n[0], n[1].tolist(), n[2], n[3], n[4]),
            "torch": torch.get_rng_state(), "loader": generator.get_state(),
            "cuda": torch.cuda.get_rng_state_all() if torch.cuda.is_available() else []}


def restore_rng(state, generator):
    random.setstate(state["python"])
    n = state["numpy"]
    np.random.set_state((n[0], np.asarray(n[1], dtype=np.uint32), n[2], n[3], n[4]))
    torch.set_rng_state(state["torch"].cpu())
    generator.set_state(state["loader"].cpu())
    if state["cuda"] and torch.cuda.is_available():
        torch.cuda.set_rng_state_all([s.cpu() for s in state["cuda"]])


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
    ap.add_argument("--resume", default=None, help="resume full last.pt state; --epochs is the total epoch cap")
    ap.add_argument("--calibration-split", action="store_true", help="60/10/10/20 train/tune/cal/test")
    ap.add_argument("--device", choices=["auto", "cpu", "cuda"], default="auto")
    a = ap.parse_args()
    if a.init and a.resume:
        ap.error("Choose --init (weights only) or --resume (full state), not both")
    if a.epochs < 1 or a.batch < 1 or a.max_train_batches < 0:
        ap.error("epochs/batch must be positive and max-train-batches nonnegative")

    set_seed(a.seed)
    if a.threads:
        torch.set_num_threads(a.threads)
    name = a.name or a.model
    out = os.path.join(a.runs_dir, name)
    os.makedirs(out, exist_ok=True)
    device = torch.device(("cuda" if torch.cuda.is_available() else "cpu") if a.device == "auto" else a.device)

    world = load_world(a.data)
    sets, scaler, bounds = make_splits(world, calibration=a.calibration_split)
    adj = world["adj"]
    generator = torch.Generator().manual_seed(a.seed)
    tr = DataLoader(sets["train"], a.batch, shuffle=True, drop_last=False, generator=generator)
    va = DataLoader(sets["val"], 64)

    model = build_model(a.model, adj, a.d_model, a.layers).to(device)
    n_par = sum(p.numel() for p in model.parameters())
    print(f"{name}: {n_par:,} params | train {len(sets['train'])} val {len(sets['val'])} windows | {device}")

    opt = AdamW(model.parameters(), lr=a.lr, weight_decay=1e-4)
    sched = ReduceLROnPlateau(opt, factor=0.5, patience=2)
    stop = EarlyStopping(a.patience)
    config = {**vars(a), "params": n_par, "scaler": [scaler.mean, scaler.std],
              "data_sha256": file_digest(a.data), "split_bounds": bounds,
              "data_kind": str(world.get("data_kind", "unknown")),
              "torch_version": str(torch.__version__), "device_used": str(device),
              "python_version": platform.python_version(),
              "hardware": torch.cuda.get_device_name(device) if device.type == 'cuda' else platform.processor(),
              "source_revision": subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip(),
              "working_tree_changes": bool(subprocess.check_output(['git', 'status', '--porcelain'], text=True).strip())}
    first_epoch = 0
    if a.init:
        model.load_state_dict(torch.load(a.init, map_location=device, weights_only=True))
        print(f"warm start from {a.init}")
    best = validate(model, va, scaler, device) if a.init else float("inf")
    if a.resume:
        state = torch.load(a.resume, map_location="cpu", weights_only=True)
        for key in ("model", "d_model", "layers", "batch", "seed", "max_train_batches", "patience", "lr", "calibration_split", "data_sha256"):
            if state["config"][key] != config[key]:
                raise ValueError(f"Resume configuration mismatch: {key}")
        model.load_state_dict(state["model"])
        opt.load_state_dict(state["optimizer"])
        sched.load_state_dict(state["scheduler"])
        best, first_epoch = state["best"], state["epoch"] + 1
        stop.load(state["stop_best"], state["stop_counter"])
        restore_rng(state["rng"], generator)
        if not os.path.isfile(os.path.join(out, "best.pt")):
            raise ValueError("Resume into the original run directory with best.pt present")
        print(f"resumed at epoch {first_epoch}")
    elif os.path.isfile(os.path.join(out, "best.pt")) and not a.init:
        raise ValueError("Run directory already has a checkpoint; use a new --name or --resume")
    log = CSVLogger(os.path.join(out, "log.csv"), reset=not (a.init or a.resume))
    with open(os.path.join(out, "config.json"), "w") as f:
        json.dump(config, f, indent=2)
    if stop.counter >= a.patience:
        print("Resume checkpoint already reached early stopping")
        return
    for ep in range(first_epoch, a.epochs):
        model.train()
        t0, run, nb = time.time(), 0.0, 0
        for i, (X, Y) in enumerate(tr):
            if a.max_train_batches and i >= a.max_train_batches:
                break
            X, Y = X.to(device), Y.to(device)
            loss, _ = batch_loss(model, X, Y, scaler)
            if not torch.isfinite(loss):
                raise ValueError("Training loss is nonfinite")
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
            atomic_save(model.state_dict(), os.path.join(out, "best.pt"))
        stopped = stop.step(val)
        atomic_save({"model": model.state_dict(), "optimizer": opt.state_dict(),
                     "scheduler": sched.state_dict(), "epoch": ep, "best": best,
                     "stop_best": stop.best, "stop_counter": stop.counter,
                     "rng": rng_state(generator), "config": config}, os.path.join(out, "last.pt"))
        print(f"epoch {ep:02d} | train {run / nb:.4f} | val MAE {val:.3f} mph | "
              f"lr {opt.param_groups[0]['lr']:.1e} | {time.time() - t0:.0f}s", flush=True)
        if stopped:
            print("early stopping")
            break
    print(f"best val MAE {best:.3f}")


if __name__ == "__main__":
    main()
