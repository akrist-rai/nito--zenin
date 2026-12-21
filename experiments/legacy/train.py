"""
Train a forecaster.

    python -m experiments.legacy.generate_data                       # or: python -m dataset.metr_la ...
    python -m experiments.legacy.train --model stmamba --epochs 15
    python -m experiments.legacy.train --model gru     --name gru

Models: stmamba_risk | directed_risk | directed_mlp | local_mlp | identity_mlp | linear | stmamba | stmamba_emb (v2 adaptive embeddings) | stmamba_static (no adaptive graph) | stmamba_nograph (no GAT) | gru
Outputs -> runs/<name>/{best.pt, last.pt, config.json, log.csv}
"""
import argparse
import csv
import json
import os
import hashlib
import random
import platform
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
from model.directed_mlp import DirectedMLP
from utils.early_stopping import EarlyStopping
from utils.logger import CSVLogger
from utils.metrics import SLOW_MPH, laplace_nll
from utils.seed import set_seed
from utils.provenance import source_metadata


def build_model(kind, adj, d_model=32, layers=2, horizon=12):
    if kind in ("directed_mlp", "local_mlp", "directed_risk"):
        return DirectedMLP(adj, d_model, layers, horizon=horizon, graph=kind != "local_mlp",
                           risk=kind == "directed_risk")
    if kind == "identity_mlp":
        return IdentityMLP(len(adj), d_model, layers, horizon=horizon)
    if kind == "linear":
        return TemporalLinear(horizon=horizon)
    if kind in ("stmamba", "stmamba_risk"):
        return STMamba(adj, F_IN, d_model, layers, horizon=horizon, risk=kind == "stmamba_risk")
    if kind == "stmamba_static":
        return STMamba(adj, F_IN, d_model, layers, horizon=horizon, dynamic_graph=False)
    if kind == "stmamba_emb":
        return STMamba(adj, F_IN, d_model, layers, horizon=horizon, adaptive_emb=True)
    if kind == "stmamba_nograph":
        return STMamba(adj, F_IN, d_model, layers, horizon=horizon, use_graph=False)
    if kind == "gru":
        return GRUBaseline(F_IN, d_model * 2, horizon)
    raise ValueError(kind)


def mask_histories(x, probability):
    """Training-only sensor outages. Keep calendar features and all labels intact."""
    if not probability:
        return x
    keep = torch.rand((len(x), 1, x.shape[2], 1), device=x.device) >= probability
    return torch.cat([x[..., :2] * keep, x[..., 2:]], -1)


def batch_loss(model, X, Y, scaler, loss="auto"):
    mask = (Y > 0).float()
    Yz = scaler.transform(Y)
    if getattr(model, "risk_head", None) is not None:
        mean, logb, logits = model.forecast(X)
        bce = torch.nn.functional.binary_cross_entropy_with_logits(
            logits, (Y < SLOW_MPH).float(), reduction="none")
        risk_loss = (bce * mask).sum() / mask.sum().clamp_min(1)
    else:
        mean, logb = model(X)
        risk_loss = 0.
    return laplace_nll(mean, None if loss == "mae" else logb, Yz, mask) + risk_loss, mean


@torch.no_grad()
def validate(model, loader, scaler, device, max_batches=None):
    model.eval()
    tot, n = 0.0, 0
    for i, (X, Y) in enumerate(loader):
        if max_batches and i >= max_batches:
            break
        X, Y = X.to(device), Y.to(device)
        mean, _ = model(X)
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
    ap.add_argument("--loss", choices=["auto", "mae"], default="auto",
                    help="auto uses Laplace NLL where available. mae disables interval reporting.")
    ap.add_argument("--sensor-dropout", type=float, default=0.,
                    help="probability of hiding a complete sensor history during training")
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
    ap.add_argument("--init", default=None, help="warm-start weights (.pt) in a fresh run")
    ap.add_argument("--resume", default=None, help="resume full last.pt state; --epochs is the total epoch cap")
    ap.add_argument("--calibration-split", action="store_true", help="60/10/10/20 train/tune/cal/test")
    ap.add_argument("--device", choices=["auto", "cpu", "cuda"], default="auto")
    ap.add_argument("--max-seconds", type=float, default=0,
                    help="soft training budget; stop at an epoch boundary (0 disables)")
    a = ap.parse_args()
    if a.init and a.resume:
        ap.error("Choose --init (weights only) or --resume (full state), not both")
    if a.epochs < 1 or a.batch < 1 or a.max_train_batches < 0 or not np.isfinite(a.max_seconds) or a.max_seconds < 0:
        ap.error("epochs/batch must be positive and batch/time budgets finite and nonnegative")

    if not 0 <= a.sensor_dropout < 1 or a.patience < 1 or min(a.layers, a.d_model) < 1:
        ap.error("Invalid sensor dropout, patience or model dimensions")
    if not np.isfinite(a.lr) or a.lr <= 0:
        ap.error("Learning rate must be positive and finite")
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
    va = DataLoader(sets["val"], min(64, a.batch))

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
              **source_metadata()}
    if "sensor_ids" in world:
        config["sensor_ids"] = world["sensor_ids"].tolist()
    for key in ("network_id", "timezone"):
        if key in world:
            config[key] = str(world[key])
    first_epoch = 0
    best_path = os.path.join(out, "best.pt")
    if not a.resume and any(os.path.isfile(os.path.join(out, f)) for f in ("best.pt", "last.pt", "log.csv")):
        raise ValueError("Run directory already has training state; use a new --name or --resume")
    if a.init:
        weights = torch.load(a.init, map_location=device, weights_only=True)
        for key, value in model.named_buffers():
            if key in weights and not torch.equal(weights[key], value):
                raise ValueError(f"Warm start graph mismatch: {key}")
        model.load_state_dict(weights)
        config["init_sha256"] = file_digest(a.init)
        print(f"warm start from {a.init}")
    best = validate(model, va, scaler, device) if a.init else float("inf")
    if a.init:
        atomic_save(model.state_dict(), best_path)
        stop.best = best
    total_seconds = 0.
    best_epoch = -1
    if a.resume:
        state = torch.load(a.resume, map_location="cpu", weights_only=True)
        for key in ("model", "loss", "sensor_dropout", "d_model", "layers", "batch", "seed", "max_train_batches", "patience", "lr", "calibration_split", "data_sha256"):
            if state["config"].get(key) != config[key]:
                raise ValueError(f"Resume configuration mismatch: {key}")
        if state['config'].get('source_sha256', config['source_sha256']) != config['source_sha256']:
            raise ValueError('Resume source mismatch; use the same uploaded source bundle')
        if os.path.realpath(a.resume) != os.path.realpath(os.path.join(out, "last.pt")):
            raise ValueError("Resume from last.pt in the destination run directory")
        if not os.path.isfile(best_path) or file_digest(best_path) != state["best_sha256"]:
            raise ValueError("best.pt does not match last.pt")
        total_seconds, best_epoch = state["training_seconds"], state["best_epoch"]
        if "init_sha256" in state["config"]:
            config["init_sha256"] = state["config"]["init_sha256"]
        model.load_state_dict(state["model"])
        opt.load_state_dict(state["optimizer"])
        sched.load_state_dict(state["scheduler"])
        best, first_epoch = state["best"], state["epoch"] + 1
        stop.load(state["stop_best"], state["stop_counter"])
        restore_rng(state["rng"], generator)
        print(f"resumed at epoch {first_epoch}")
    if a.resume:
        with open(os.path.join(out, "log.csv"), newline="") as handle:
            epochs = [int(row["epoch"]) for row in csv.DictReader(handle)]
        if epochs != list(range(first_epoch)):
            raise ValueError("Training log does not match last.pt")
    log = CSVLogger(os.path.join(out, "log.csv"), reset=not a.resume)
    with open(os.path.join(out, "config.json"), "w") as f:
        json.dump(config, f, indent=2)
    if stop.counter >= a.patience:
        print("Resume checkpoint already reached early stopping")
        return
    if device.type == "cuda":
        torch.cuda.reset_peak_memory_stats(device)
    started = time.monotonic()
    epoch_durations = []
    for ep in range(first_epoch, a.epochs):
        if epoch_durations and a.max_seconds and (
                time.monotonic() - started + 1.25 * max(epoch_durations) >= a.max_seconds):
            print('Soft time budget reached; saved complete epoch. Resume from last.pt.', flush=True)
            break
        model.train()
        t0, run, nb = time.time(), 0.0, 0
        for i, (X, Y) in enumerate(tr):
            if a.max_train_batches and i >= a.max_train_batches:
                break
            X, Y = X.to(device), Y.to(device)
            loss, _ = batch_loss(model, mask_histories(X, a.sensor_dropout), Y, scaler, a.loss)
            if not torch.isfinite(loss):
                raise ValueError("Training loss is nonfinite")
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 5.0)
            opt.step()
            run += loss.item()
            nb += 1
        val = validate(model, va, scaler, device)
        if not np.isfinite(val):
            raise ValueError("Validation MAE is nonfinite")
        sched.step(val)
        log.log(ep, run / nb, val)
        if val < best:
            best, best_epoch = val, ep
            atomic_save(model.state_dict(), best_path)
        stopped = stop.step(val)
        progress = dict(epochs_completed=ep + 1, best_epoch=best_epoch, best_val_mae=best,
                        best_sha256=file_digest(best_path), early_stopped=stopped,
                        training_seconds=total_seconds + time.monotonic() - started,
                        peak_cuda_bytes=torch.cuda.max_memory_allocated(device) if device.type == "cuda" else None,
                        lr=opt.param_groups[0]["lr"])
        atomic_save({**progress, "model": model.state_dict(), "optimizer": opt.state_dict(),
                     "scheduler": sched.state_dict(), "epoch": ep, "best": best,
                     "stop_best": stop.best, "stop_counter": stop.counter,
                     "rng": rng_state(generator), "config": config}, os.path.join(out, "last.pt"))
        with open(os.path.join(out, "progress.json.tmp"), "w") as handle:
            json.dump(progress, handle, indent=2, allow_nan=False)
        os.replace(os.path.join(out, "progress.json.tmp"), os.path.join(out, "progress.json"))
        epoch_durations.append(time.time() - t0)
        print(f"epoch {ep:02d} | train {run / nb:.4f} | val MAE {val:.3f} mph | "
              f"lr {opt.param_groups[0]['lr']:.1e} | {time.time() - t0:.0f}s", flush=True)
        if stopped:
            print("early stopping")
            break
    print(f"best val MAE {best:.3f}")


if __name__ == "__main__":
    main()
