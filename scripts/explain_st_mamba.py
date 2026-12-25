"""Open the trained ST-Mamba and write what happens inside to green/stmamba.json, for the page that explains it.

    python scripts/explain_st_mamba.py nets --data traffic.npz --work DIR [names]   # 12-step forecasts of every saved network
    python scripts/explain_st_mamba.py trace --data traffic.npz --work DIR          # shapes, attention, memory, switch-off tests
    python scripts/explain_st_mamba.py clock --data traffic.npz --work DIR          # one-thread latency of every network, here
    python scripts/explain_st_mamba.py write --data traffic.npz --work DIR          # collect everything into the JSON

Problem    A forward pass hides its reasons. A page that explains the model needs the numbers between input and output.
Choice     `opened` below repeats model/st_mamba.py by hand and keeps every intermediate. It must recombine to the model's own
           answer, and the model must reproduce the forecasts saved from training. Both checks are in the JSON.
Principle  Only validation days (rows 23990 to 27417) are run. The exam rows are thrown away while loading; exam numbers are
           copied from output/metr-la/exam.json and nothing is computed on them.
"""

import argparse
import csv
import json
import math
import os
import sys
import time
from datetime import datetime
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from benchmarks.nets import NETS  # noqa: E402
from dataset.traffic_dataset import Scaler, TrafficWindows  # noqa: E402
from experiments.legacy.train import build_model  # noqa: E402
from proof.data import DAY, REHEARSAL, World, origins  # noqa: E402
from proof.features import Maker  # noqa: E402
from proof.run import NAMES  # noqa: E402
from utils.conformal import conformal_q, scores  # noqa: E402

START = datetime(2012, 3, 1)
HOUR = datetime(2012, 5, 24, 7)  # last reading the model sees; the hour the project had already published, kept by rule
NEURAL, DEEP, TREES = (ROOT / p for p in ("output/metr-la/neural/result/neural", "output/metr-la-extra/deep/result/deep", "output/metr-la/trees/result/trees"))
CLASSIC = ROOT / "output/metr-la-extra/classic/result/classic"
FIRST = ROOT / "output/kaggle/validation-2026-12-17"
GRID, SAMPLE, FEW = 4, 24, 48  # every 4th validation window for errors, every 24th (two hours) for insides, every 48th for switch-off tests
RUNS = ["stmamba-s1", "stmamba-s2", "stmamba-s3", "stmamba_emb-s1", "stmamba_nograph-s1", "directed_mlp-s1", "directed_risk-s1", "identity_mlp-s1",
        "local_mlp-s1", "gru-s1", "graph_wavenet-s1", "staeformer-s1", "dcrnn-s1", "agcrn-s1", "tsmixer-s1", "tcn-s1", "dlinear-s1"]
STEPS = np.array([2, 5, 11])  # 15, 30 and 60 minutes among the 12
BROKEN = {"itransformer": "Not a valid score. benchmarks/nets.py passes `True` to TransformerEncoderLayer as layer_norm_eps, not batch_first, so attention runs between the "
          "moments of a batch (later ones included), not between sensors. The saved forecasts come back only with 32 consecutive moments per batch; given one moment at a time, "
          "as in real use, the same weights miss by 2.96, 3.51 and 4.37 mph (15, 30, 60 minutes; 352 validation windows)."}


def world_of(path):
    """Speeds up to the end of the validation days; NaN where a sensor said nothing. Exam rows are never kept."""
    with np.load(path, allow_pickle=False) as z:
        raw, adj, ids, weekday = z["data"][: REHEARSAL[1], :, 0].astype(np.float32), z["adj"], [int(i) for i in z["sensor_ids"]], int(z["start_dow"])
    return raw, adj, ids, weekday


def run_of(name):
    folder = (NEURAL if (NEURAL / name).exists() else DEEP) / name
    return folder, json.loads((folder / "config.json").read_text())


def net_of(name, adj):
    folder, config = run_of(name)
    kind = config["model"]
    model = NETS[kind](adj) if kind in NETS else build_model(kind, adj, config["d_model"], config["layers"])
    model.load_state_dict(torch.load(folder / "best.pt", map_location="cpu", weights_only=True))
    return model.eval(), config


def windows_of(raw, weekday, config):
    a, b = config["split_bounds"]["val"]
    if (a, b) != REHEARSAL:
        raise ValueError("This run used another split")
    return TrafficWindows(raw[a:b], a, Scaler(*config["scaler"]), DAY, weekday)


def stack(windows, picks):
    pairs = [windows[int(i)] for i in picks]
    return torch.stack([p[0] for p in pairs]), torch.stack([p[1] for p in pairs])


# ---------------------------------------------------------------- the model, by hand


def scan(block, x, reset=False):
    """MambaBlock.forward with everything kept. x [B, L, D]. `reset` wipes the state before every reading: no memory beyond the convolution."""
    L = x.shape[1]
    inner, gate = block.in_proj(x).chunk(2, -1)
    fed = F.silu(block.conv(inner.transpose(1, 2))[..., :L].transpose(1, 2))
    raw, B, C = block.x_proj(fed).split([block.dt_rank, block.d_state, block.d_state], -1)
    delta = F.softplus(block.dt_proj(raw))
    A = -torch.exp(block.A_log)
    decay = torch.exp(delta[..., None] * A)
    write = delta[..., None] * B[:, :, None] * fed[..., None]
    state, states, reads = torch.zeros_like(write[:, 0]), [], []
    for t in range(L):
        state = (0 if reset else decay[:, t]) * state + write[:, t]
        states.append(state)
        reads.append((state * C[:, t, None]).sum(-1))
    y = torch.stack(reads, 1) + fed * block.D
    out = block.out_proj(y * F.silu(gate))
    return out, dict(delta=delta, decay=decay, write=write, state=torch.stack(states, 1), read=torch.stack(reads, 1), C=C, fed=fed, y=y, A=A)


def opened(model, x, attention="learned", memory="learned"):
    """STMamba.forward by hand. The switches replace one part at a time in the trained model, without retraining.

    attention  learned | map (only the road and learned map, no query-key match) | off | a boolean [listener, heard] matrix of who may be heard
    memory     learned | reset (state wiped at every reading) | off
    """
    keep = dict(input=x)
    last = x[:, -1, :, 0]
    h = keep["embedded"] = model.inp(x) + model.node_emb
    N = x.shape[2]
    q = model.graph_q(h.mean(1))
    dyn = keep["learned_map"] = torch.softmax(q @ model.node_emb.t(), -1)
    prior = keep["map"] = 0.7 * model.A_static + 0.3 * dyn
    bias = keep["bias"] = model.graph_scale * torch.log(prior + 1e-4)
    for number, block in enumerate(model.blocks, 1):
        part = keep[f"layer{number}"] = {}
        B, T, _, D = h.shape
        if isinstance(attention, torch.Tensor) or attention != "off":
            g = block.gat
            q, k, v = g.qkv(block.n_s(h)).view(B, T, N, 3, g.h, g.hd).permute(3, 0, 1, 4, 2, 5)
            score = bias[:, None, None].expand(B, T, g.h, N, N) if isinstance(attention, str) and attention == "map" else q @ k.transpose(-1, -2) / math.sqrt(g.hd) + bias[:, None, None]
            if isinstance(attention, torch.Tensor):
                score = score.masked_fill(~attention, -1e9)
            a = part["attention"] = torch.softmax(score, -1)
            h = h + g.out((a @ v).transpose(2, 3).reshape(B, T, N, D))
        part["after_attention"] = h
        if memory != "off":
            out, part["scan"] = scan(block.mamba, block.n_t(h).permute(0, 2, 1, 3).reshape(B * N, T, D), memory == "reset")
            h = h + out.view(B, N, T, D).permute(0, 2, 1, 3)
        part["after_scan"] = h
    features = keep["features"] = model.norm(h[:, -1])
    head = keep["head"] = model.head(features)
    P = model.horizon
    keep["mean"], keep["logb"] = (head[..., :P] + last[..., None]).permute(0, 2, 1), head[..., P:].clamp(-4, 3).permute(0, 2, 1)
    return keep


# ---------------------------------------------------------------- stages


def nets(args):
    """12-step forecasts of every saved network on every 4th validation window, one file each."""
    raw, adj, _, weekday = world_of(args.data)
    for name in args.names or RUNS:
        if (args.work / f"net-{name}.npz").exists():
            continue
        began = time.time()
        model, config = net_of(name, adj)
        windows, scaler = windows_of(raw, weekday, config), Scaler(*config["scaler"])
        picks, mean, wide = np.arange(0, len(windows), GRID), [], []
        with torch.inference_mode():
            for some in np.array_split(picks, math.ceil(len(picks) / 8)):
                m, logb = model(stack(windows, some)[0])
                mean.append(scaler.inverse(m).numpy())
                wide += [] if logb is None else [(logb.exp() * scaler.std).numpy()]
        out = dict(mean=np.concatenate(mean).astype(np.float32), picks=picks)
        if wide:
            out["b"] = np.concatenate(wide).astype(np.float32)
        np.savez(args.work / f"net-{name}.npz", **out)
        print(name, f"{time.time() - began:.0f} s", flush=True)


def clock(args):
    """Median time of one forecast for all 207 sensors, one thread."""
    raw, adj, _, weekday = world_of(args.data)
    torch.set_num_threads(1)
    out = {}
    for name in RUNS:
        model, config = net_of(name, adj)
        x, times = windows_of(raw, weekday, config)[0][0][None], []
        with torch.inference_mode():
            for i in range(35):
                began = time.perf_counter()
                model(x)
                times += [1000 * (time.perf_counter() - began)] if i >= 5 else []
        out[name] = dict(p50_ms=float(np.median(times)), p95_ms=float(np.percentile(times, 95)))
        print(name, out[name], flush=True)
    (args.work / "clock.json").write_text(json.dumps(out))


def distances(ids):
    """[from, to] metres along the road, inf where the DCRNN file lists no pair."""
    place, out = {str(s): i for i, s in enumerate(ids)}, np.full((len(ids),) * 2, np.inf)
    with (ROOT / "data/real/distances_la_2012.csv").open() as f:
        for a, b, metres in csv.reader(f):
            if a in place and b in place:
                out[place[a], place[b]] = float(metres)
    np.fill_diagonal(out, 0)
    return out


def four(past, ahead, ids):
    """Four different sensors, picked by rule from readings alone (the last rule also uses nothing but readings)."""
    whole = np.isfinite(past).all(0) & np.isfinite(ahead).all(0)
    now, hour, taken, out = past[-1], ahead[-1], [], []

    def take(why, value):
        value = np.where(whole, value, np.inf)
        value[taken] = np.inf
        taken.append(int(np.argmin(value)))
        out.append((taken[-1], why))

    swing = np.concatenate([past, ahead]).std(0)
    take("biggest fall from the last reading to one hour later", hour - now)
    take("biggest rise from the last reading to one hour later", now - hour)
    slow = now < 35
    take("already under 35 mph, and the middle one of those by last reading", np.where(slow, abs(now - np.median(now[slow & whole])), np.inf) if (slow & whole).any() else np.full(len(ids), np.inf))
    take("steadiest over the two hours", swing)
    return out


def trace(args):
    raw, adj, ids, weekday = world_of(args.data)
    model, config = net_of("stmamba-s1", adj)
    windows, scaler = windows_of(raw, weekday, config), Scaler(*config["scaler"])
    N, row = len(ids), int((HOUR - START).total_seconds() // 300)
    at = row - 11 - REHEARSAL[0]
    x, real = stack(windows, [at])
    far = distances(ids)
    near = np.minimum(far, far.T)
    road = ((adj > 0) | (adj.T > 0)) & ~np.eye(N, dtype=bool)
    speed = np.where(raw > 0, raw, np.nan)
    past, ahead = speed[row - 11:row + 1], speed[row + 1:row + 13]
    chosen = four(past, ahead, ids)
    out = dict(row=row, at=at, sensors=[dict(index=i, why=w) for i, w in chosen])
    who = [i for i, _ in chosen]

    with torch.inference_mode():
        k = opened(model, x)
        own = model(x)
        out["check_hour"] = dict(mean=float((k["mean"] - own[0]).abs().max()), logb=float((k["logb"] - own[1]).abs().max()))
        shape = lambda t: list(t.shape)  # noqa: E731
        s = k["layer1"]["scan"]
        out["shapes"] = [["input", shape(x)], ["project + sensor embedding", shape(k["embedded"])], ["map as a bias", shape(k["bias"])],
                         ["attention weights, layer 1", shape(k["layer1"]["attention"])], ["after attention, layer 1", shape(k["layer1"]["after_attention"])],
                         ["one row per sensor for the scan", [N, 12, 32]], ["step size delta", shape(s["delta"])], ["decay exp(delta A)", shape(s["decay"])],
                         ["state after each reading", shape(s["state"])], ["after the scan, layer 1", shape(k["layer1"]["after_scan"])],
                         ["attention weights, layer 2", shape(k["layer2"]["attention"])], ["after the scan, layer 2", shape(k["layer2"]["after_scan"])],
                         ["last reading only, normalised", shape(k["features"])], ["head", shape(k["head"])], ["middle of the forecast", shape(k["mean"])],
                         ["Laplace width (log b)", shape(k["logb"])]]
        np.savez(args.work / "hour.npz", mean=scaler.inverse(k["mean"])[0].numpy(), b=(k["logb"].exp() * scaler.std)[0].numpy(),
                 attention=np.stack([k[f"layer{l}"]["attention"][0].mean((0, 1)).numpy() for l in (1, 2)]), past=past, ahead=ahead)

        # ---- insides over the validation days
        picks = np.arange(0, len(windows), SAMPLE)
        total = np.zeros((2, 4, N, N))
        maps, bias_only = np.zeros((N, N)), np.zeros((N, N))
        delta_sum, rate_sum, lag = np.zeros((2, 32)), np.zeros((2, 32, 4)), np.zeros((2, 12))
        read_size, skip_size = np.zeros((2, 32)), np.zeros((2, 32))
        jump = {name: [0, np.zeros((2, 32))] for name in ("calm", "fall", "rise")}
        level = {name: [0, np.zeros((2, 32))] for name in ("under 35 mph", "35 to 50 mph", "over 50 mph", "silent")}
        worst, worst_scan, dyn_all = 0.0, 0.0, []
        for i in picks:
            x1, _ = stack(windows, [i])
            k1, own = opened(model, x1), model(x1)
            worst = max(worst, float((k1["mean"] - own[0]).abs().max()), float((k1["logb"] - own[1]).abs().max()))
            maps += k1["map"][0].numpy()
            dyn_all.append(k1["learned_map"][0].numpy())
            bias_only += torch.softmax(k1["bias"][0], -1).numpy()
            v = np.where(x1[0, :, :, 1] > 0, scaler.inverse(x1[0, :, :, 0]), np.nan)  # [12, N]
            step = np.diff(v, axis=0)
            kinds = dict(calm=np.abs(step) <= 2, fall=step <= -10, rise=step >= 10)
            levels = {"under 35 mph": v < 35, "35 to 50 mph": (v >= 35) & (v < 50), "over 50 mph": v >= 50, "silent": np.isnan(v)}
            for l in (0, 1):
                part = k1[f"layer{l + 1}"]
                total[l] += part["attention"][0].mean(0).numpy()
                s = part["scan"]
                d = s["delta"].numpy()  # [N, 12, 32]
                delta_sum[l] += d.mean((0, 1))
                rate_sum[l] += (s["delta"][..., None] * -s["A"]).mean((0, 1)).numpy()
                # what each reading adds to the last output, exactly: write, fade through the later decays, read
                fade = torch.flip(torch.cumprod(torch.flip(torch.cat([s["decay"][:, 1:], torch.ones_like(s["decay"][:, :1])], 1), [1]), 1), [1])
                gives = (fade * s["write"] * s["C"][:, -1, None, None]).sum(-1)  # [N, 12, 32]
                worst_scan = max(worst_scan, float((gives.sum(1) - s["read"][:, -1]).abs().max()))
                size = gives.abs().numpy()
                lag[l] += (size.sum((0, 2)) / size.sum())
                read_size[l] += s["read"][:, -1].abs().mean(0).numpy()
                skip_size[l] += (s["fed"] * model.blocks[l].mamba.D)[:, -1].abs().mean(0).numpy()
                for name, mask in kinds.items():
                    jump[name][0] += int(mask.sum()) if l == 0 else 0
                    jump[name][1][l] += d[:, 1:].transpose(1, 0, 2)[mask].sum(0)
                for name, mask in levels.items():
                    level[name][0] += int(mask.sum()) if l == 0 else 0
                    level[name][1][l] += d.transpose(1, 0, 2)[mask].sum(0)
        n = len(picks)
        total, maps, bias_only, dyn_all = total / n, maps / n, bias_only / n, np.stack(dyn_all)
        out["check_sample"] = dict(windows=n, worst=worst, worst_scan_split=worst_scan)
        np.savez(args.work / "attention.npz", total=total, maps=maps, bias_only=bias_only, learned_map=dyn_all.mean(0), near=near, far=far, road=road, adj=adj)
        out["learned_map_change"] = float(np.abs(dyn_all - dyn_all.mean(0)).sum(2).mean() / 2)
        rate = rate_sum / n  # mean of delta*|A|: how much of the state fades per reading
        out["memory"] = dict(windows=n, delta=(delta_sum / n).tolist(), rate=rate.tolist(), lag=(lag / n).tolist(), read=(read_size / n).tolist(), skip=(skip_size / n).tolist(),
                             jumps={a: dict(count=c, delta=(m / max(c, 1)).tolist()) for a, (c, m) in jump.items()},
                             levels={a: dict(count=c, delta=(m / max(c, 1)).tolist()) for a, (c, m) in level.items()})

        # ---- traces of the four sensors through every channel, the page picks two
        np.savez(args.work / "scan.npz", **{f"{name}{l}": k[f"layer{l}"]["scan"][name][who].numpy() for l in (1, 2) for name in ("delta", "decay", "state", "write", "read", "fed")},
                 A1=k["layer1"]["scan"]["A"].numpy(), A2=k["layer2"]["scan"]["A"].numpy())

        # ---- switch parts off, hide readings
        few = np.arange(0, len(windows), FEW)
        base, table = [], {}
        cases = {"as trained": {}, "attention: map only, no query-key match": dict(attention="map"), "attention: only itself": dict(attention=torch.eye(N, dtype=torch.bool)),
                 "attention: only itself and road neighbours": dict(attention=torch.from_numpy(road | np.eye(N, dtype=bool))), "attention: only itself and sensors far away": dict(attention=torch.from_numpy(~road)),
                 "attention: removed": dict(attention="off"), "scan: state wiped at every reading": dict(memory="reset"), "scan: removed": dict(memory="off")}
        hide, shorter = {t: [] for t in range(12)}, {n: [] for n in range(1, 13)}
        for some in np.array_split(few, math.ceil(len(few) / 4)):
            x4, y4 = stack(windows, some)
            seen = (y4 > 0).numpy()
            miss = lambda m: (np.abs(scaler.inverse(m).numpy() - y4.numpy()) * seen).sum((0, 2))  # noqa: E731
            for name, switch in cases.items():
                r = opened(model, x4, **switch)
                if name == "as trained":
                    usual = r["mean"]
                    base.append(seen.sum((0, 2)))
                table.setdefault(name, []).append(miss(r["mean"]))
            for t in range(12):
                gone = x4.clone()
                gone[:, t, :, :2] = 0
                m = model(gone)[0]
                hide[t].append(np.concatenate([(m - usual).abs().mean((0, 2)).numpy() * scaler.std * len(some), miss(m)]))
                old = x4.clone()
                old[:, : 11 - t, :, :2] = 0  # only the newest t + 1 readings remain
                shorter[t + 1].append(miss(model(old)[0]))
        count = np.sum(base, 0)
        out["switched"] = dict(windows=len(few), mae={a: (np.sum(v, 0) / count).tolist() for a, v in table.items()})
        out["hidden"] = dict(windows=len(few), change=[(np.sum(hide[t], 0)[:12] / len(few)).tolist() for t in range(12)], mae=[(np.sum(hide[t], 0)[12:] / count).tolist() for t in range(12)], only_newest={n: (np.sum(v, 0) / count).tolist() for n, v in shorter.items()})

    # ---- gradients of the four sensors' forecasts at the chosen hour
    out["gradient"] = []
    for i in who:
        entry = dict(index=i)
        for minutes, h in ((15, 2), (60, 11)):
            leaf = x.clone().requires_grad_(True)
            model(leaf)[0][0, h, i].backward()
            g = leaf.grad[0, :, :, 0]
            entry[str(minutes)] = dict(own=g[:, i].tolist(), others=(g.abs().sum(1) - g[:, i].abs()).tolist())
        out["gradient"].append(entry)
    (args.work / "trace.json").write_text(json.dumps(out))
    print(out["check_hour"], out["check_sample"], out["sensors"], {a: np.mean(v) for a, v in out["switched"]["mae"].items()})


# ---------------------------------------------------------------- the JSON


def tidy(v, places=3):
    if isinstance(v, dict):
        return {k: tidy(x, places) for k, x in v.items()}
    if isinstance(v, (list, tuple, np.ndarray)):
        return [tidy(x, places) for x in v]
    if isinstance(v, (float, np.floating)):
        return round(float(v), places) if math.isfinite(v) else None
    return v.item() if isinstance(v, np.generic) else v


def log_of(name):
    folder, _ = run_of(name)
    with (folder / "log.csv").open() as f:
        lines = list(csv.DictReader(f))
    val = [float(l["val_mae"]) for l in lines]
    return dict(run=name, train_loss=tidy([float(l["train_loss"]) for l in lines], 4), val_mae=tidy(val, 4), best_epoch=int(np.argmin(val)) + 1, epochs=len(lines))


SEES = {  # model: what it sees, from the code of each model
    "st_mamba": ("both", "learned attention over all sensors, then a selective scan"), "mamba_emb": ("both", "the same, plus tables for time of day, weekday and (reading, sensor)"),
    "mamba_alone": ("time", "the scan only, each sensor on its own, with a sensor embedding"), "graph_net": ("both", "road neighbours' past hour in both directions, then an MLP"),
    "graph_risk": ("both", "graph_net with a second head for the chance of a jam"), "stid": ("time", "own past hour plus sensor and calendar tables"),
    "mlp": ("time", "graph_net without the road neighbours"), "gru": ("time", "own past hour, shared weights, no sensor identity"),
    "graph_wavenet": ("both", "dilated convolutions over time, road map and a learned map"), "staeformer": ("both", "attention over time, then over sensors, with learned tables"),
    "dcrnn": ("both", "recurrent, spreading along the roads both ways"), "agcrn": ("both", "recurrent, with a learned map and no road map"),
    "itransformer": ("time", "meant as attention between sensors; as built, attention runs between the moments of a batch"), "tsmixer": ("both", "plain layers mixing time, then sensors, no map"),
    "tcn": ("time", "dilated convolutions over the own past hour"), "dlinear": ("time", "two straight lines per sensor"),
    "lightgbm": ("both", "boosted trees on own hour, usual speed, road neighbours' averages, clock"), "xgboost": ("both", "same inputs as lightgbm"),
    "lgbm_memory": ("both", "lightgbm plus drift from usual over hours, days and weeks"), "lgbm_routing": ("both", "lightgbm trained with weights for routing"),
    "forest": ("both", "random forest, same inputs as lightgbm"), "linear": ("both", "straight line, same inputs as lightgbm"), "hist_boosting": ("both", "same inputs as lightgbm"),
    "catboost": ("both", "same inputs as lightgbm"), "extra_trees": ("both", "same inputs as lightgbm"), "var": ("both", "linear on the last six readings of all sensors, as differences from usual"),
    "similar_days": ("both", "average of the 40 most alike past moments of the whole city"), "fading": ("time", "difference from usual, shrinking with time"),
    "usual": ("time", "usual speed for that weekday and time, no current readings"), "last_week": ("time", "the speed one week earlier"), "persistence": ("time", "the last reading, repeated"),
    "average_3": ("mix", "mean of st_mamba, mamba_emb and xgboost"), "blend": ("mix", "weighted mix of eleven models"), "blend_by_state": ("mix", "weighted mix, weights by road state"),
    "median": ("mix", "median of eleven models"), "average": ("mix", "mean of eleven models")}


def shares(matrix, road, far_apart):
    own = float(np.diag(matrix).mean())
    near = float((matrix * road).sum(1).mean())
    return dict(self=own, road=near, far=float((matrix * far_apart).sum(1).mean()))


def write(args):
    raw, adj, ids, weekday = world_of(args.data)
    N = len(ids)
    model, config = net_of("stmamba-s1", adj)
    t, hour, att, sc = json.loads((args.work / "trace.json").read_text()), np.load(args.work / "hour.npz"), np.load(args.work / "attention.npz"), np.load(args.work / "scan.npz")
    speed = np.full((96 * DAY, N), np.nan, np.float32)  # whole days for the usual speeds; everything after validation stays NaN
    speed[: len(raw)] = np.where(raw > 0, raw, np.nan)
    world = World(speed, adj, ids, weekday)
    maker, rows = Maker(world), origins("val")
    real = np.stack([speed[rows + s + 1] for s in range(12)], 1)  # [window, 12, sensor]
    latest = maker.last(rows)[1]
    rehearsal, exam, extra = (json.loads((ROOT / p).read_text()) for p in ("output/metr-la/rehearsal.json", "output/metr-la/exam.json", "output/metr-la-extra/scores.json"))
    VAL = "validation, 2012-05-23 07:10 to 2012-06-04 04:40"
    TEST = "exam (test), 24 days, copied from output/metr-la/exam.json, nothing recomputed"
    row, who = t["row"], [s["index"] for s in t["sensors"]]
    checks, missing = {}, []

    # 1 shape
    parts = {}
    for name, p in model.named_parameters():
        top = name.split(".")
        key = {"inp": "input projection", "node_emb": "sensor embedding", "graph_q": "learned map (query)", "graph_scale": "gamma", "norm": "final norm", "head": "head"}.get(top[0])
        key = key or f"layer {int(top[1]) + 1}: " + {"n_s": "norms", "n_t": "norms", "gat": "attention", "mamba": "selective scan"}[top[2]]
        parts[key] = parts.get(key, 0) + p.numel()
    total = sum(p.numel() for p in model.parameters())
    if total != config["params"] or sum(parts.values()) != total:
        raise ValueError("Parameter count differs from the training record")
    block = model.blocks[0].mamba
    shape = dict(source="model/st_mamba.py with output/metr-la/neural/result/neural/stmamba-s1/best.pt; shapes read from a real forward pass", split="none (structure)",
                 steps=[dict(name=a, shape=b) for a, b in t["shapes"]], axes="batch, reading, sensor, channel; attention is batch, reading, head, listener, heard; state is sensor, reading, channel, state",
                 inputs=["speed (z-score, 0 if silent)", "was the sensor heard", "sine of the time", "cosine of the time", "weekday / 6"],
                 parameters=parts, total=total, buffer_numbers=int(model.A_static.numel()),
                 settings=dict(sensors=N, d_model=config["d_model"], heads=model.blocks[0].gat.h, head_width=model.blocks[0].gat.hd, layers=config["layers"], history=12, horizon=12, state_size=block.d_state,
                               inner_width=block.d_inner, dt_rank=block.dt_rank, convolution=block.conv.kernel_size[0], dropout=0.1, map_mix=[0.7, 0.3]),
                 training=dict(seed=config["seed"], batch=config["batch"], optimiser="AdamW", learning_rate=config["lr"], weight_decay=1e-4, schedule="halve the rate after 2 epochs without gain",
                               patience=config["patience"], epoch_limit=config["epochs"], loss="Laplace negative log likelihood, silent targets left out", hardware=config["hardware"],
                               scaler=dict(mean=round(config["scaler"][0], 3), std=round(config["scaler"][1], 3)), picked_on="lowest validation MAE (so validation scores flatter it a little)",
                               rows=dict(train=config["split_bounds"]["train"], val=config["split_bounds"]["val"], test=config["split_bounds"]["test"])))

    # 2 window
    first = {}
    for name in ("stmamba-s1", "graph_wavenet-s1", "gru-s1"):
        with np.load(((NEURAL if "wavenet" not in name else DEEP) / f"{name}.npz")) as z:
            first[name] = z["val"].astype(np.float32)
    with np.load(TREES / "lightgbm.npz") as z:
        first["lightgbm"] = z["val"].astype(np.float32)
    here = int(np.flatnonzero(rows == row)[0])
    checks["hour_against_saved_forecast_mph"] = float(np.abs(hour["mean"][STEPS] - first["stmamba-s1"][here]).max())
    each = np.nanmean(np.abs(first["stmamba-s1"] - real[:, STEPS]), (1, 2))
    still = np.nanmean(np.abs(latest[:, None] - real[:, STEPS]), (1, 2))
    known = np.isfinite(each) & np.isfinite(still)  # a few windows have no answers at all
    window = dict(source="trace of stmamba-s1; readings METR-LA; usual speeds from proof/features.py (earlier days only)", split=VAL, last_reading=HOUR.strftime("%Y-%m-%d %H:%M"),
                  rule="The hour is the one the project had already published (chosen then because a jam forms in it), so it is not a typical hour. The four sensors follow the stated rules, applied to readings only.",
                  minutes_ahead=list(range(5, 65, 5)),
                  how_typical=dict(error=each[here], validation_mean=each[known].mean(), validation_median=np.median(each[known]), share_of_windows_with_less_error=float((each[known] < each[here]).mean()), as_now_error=still[here],
                                   as_now_validation_mean=still[known].mean(), note="mean over 15, 30 and 60 minutes"),
                  whole_city=dict(mae=np.nanmean(np.abs(hour["mean"] - hour["ahead"]), 1), as_now=np.nanmean(np.abs(latest[here] - hour["ahead"]), 1),
                                  usual=np.nanmean(np.abs(maker.flat[row + 1:row + 13] - hour["ahead"]), 1)),
                  band="80% band is middle +- 1.609 b", sensors=[])
    for s in t["sensors"]:
        i = s["index"]
        window["sensors"].append(dict(id=ids[i], index=i, why=s["why"], past=hour["past"][:, i], ahead=hour["ahead"][:, i], middle=hour["mean"][:, i], b=hour["b"][:, i], as_now=hour["past"][-1, i],
                                      usual=maker.flat[row + 1:row + 13, i], others={k: v[here, :, i] for k, v in first.items() if k != "stmamba-s1"}))
    window["others_at_minutes"] = [15, 30, 60]

    # 3 attention
    near, far, road, eye = att["near"], att["far"], att["road"], np.eye(N, dtype=bool)
    rest = ~road & ~eye
    mean = att["total"].mean((0, 1))
    static = model.A_static.numpy()
    edges, bins = [0, 1, 2, 4, 8, 16], []
    for a, b in zip(edges, edges[1:]):
        m = ~eye & np.isfinite(near) & (near / 1000 >= a) & (near / 1000 < b)
        bins.append(dict(km=[a, None if b == np.inf else b], pairs=int(m.sum()), weight_per_pair=float(mean[m].mean()) if m.any() else None, share=float((mean * m).sum(1).mean()),
                         map_alone=float(att["bias_only"][m].mean()) if m.any() else None))
    unlisted = ~eye & ~np.isfinite(near)
    bins.append(dict(km="no road distance listed", pairs=int(unlisted.sum()), weight_per_pair=float(mean[unlisted].mean()) if unlisted.any() else None, share=float((mean * unlisted).sum(1).mean()),
                     map_alone=float(att["bias_only"][unlisted].mean()) if unlisted.any() else None))
    heard = (mean * ~eye).sum(0)
    top = np.argsort(-heard)[:10]
    gave = -(mean * np.log(np.maximum(mean, 1e-12))).sum(1)
    ahead, behind = road & (far < far.T), road & (far > far.T)
    group = np.argsort(near[who[0]], kind="stable")[:24]
    link = np.maximum(adj, adj.T)[np.ix_(group, group)] * ~np.eye(24, dtype=bool)
    order = np.argsort(np.linalg.eigh(np.diag(link.sum(1)) - link)[1][:, 1])  # neighbours on the road end up beside each other
    group = group[order]
    square = lambda m, digits=3: tidy(m[np.ix_(group, group)], digits)  # noqa: E731
    hourly = hour["attention"].mean(0)
    mix = [shares(att["total"][l, h], road, rest) for l in (0, 1) for h in range(4)]
    attention = dict(
        source="trace of stmamba-s1; road distances data/real/distances_la_2012.csv", split=VAL + f", every {SAMPLE}th window ({t['check_sample']['windows']}), averaged over 12 readings",
        meaning="weight[listener][heard]; each row sums to 1", kinds="road = linked on the METR-LA road map in either direction; far = not linked there, which includes sensors a few km away", gamma=dict(value=float(model.graph_scale), start=1.0, note="multiplies log(map + 0.0001) before the softmax"),
        share=dict(attention=shares(mean, road, rest), road_map_only=shares(static, road, rest), learned_map_only=shares(att["learned_map"], road, rest), bias_only=shares(att["bias_only"], road, rest),
                   if_equal=dict(self=1 / N, road=float(road.sum(1).mean() / N), far=float(rest.sum(1).mean() / N)),
                   by_layer_and_head=[dict(layer=1 + n // 4, head=1 + n % 4) | m for n, m in enumerate(mix)]),
        road_neighbours_mean=float(road.sum(1).mean()), road_split=dict(ahead=float((mean * ahead).sum(1).mean()), behind=float((mean * behind).sum(1).mean()), pairs_ahead=int(ahead.sum()), pairs_behind=int(behind.sum())),
        effective_sensors=dict(mean=float(np.exp(gave).mean()), note="exp(entropy) of each listener's average weights"),
        learned_map_changes_between_moments=t["learned_map_change"],
        most_heard=dict(share_of_all_listening_to_others=float(heard[top].sum() / heard.sum()), if_equal=10 / N, sensors=[dict(id=ids[i], total=heard[i]) for i in top]),
        by_distance=dict(note="distance is the shorter of the two directions along the road", bins=bins,
                         rank_correlation_with_distance=float(np.corrcoef(*(np.argsort(np.argsort(v)) for v in (near[~eye & np.isfinite(near)], mean[~eye & np.isfinite(near)])))[0, 1])),
        listeners=[dict(id=ids[i], index=i, self=hourly[i, i], road=float(hourly[i][road[i]].sum()), far=float(hourly[i][rest[i]].sum()),
                        top=[dict(id=ids[j], weight=hourly[i, j], km=None if not np.isfinite(near[i, j]) else near[i, j] / 1000, kind="self" if i == j else "road" if road[i, j] else "far") for j in np.argsort(-hourly[i])[:12]])
                   for i in who],
        listeners_note="weights at the hour of the window block, averaged over both layers, 4 heads and 12 readings",
        square=dict(rule="the first window sensor and its 23 nearest by road, ordered so that road neighbours sit side by side", ids=[ids[i] for i in group], attention=square(mean), road=square(static), road_note="row-normalised road map with 1 on the diagonal, as the model gets it"))
    checks["attention_rows_sum_to_one"] = float(np.abs(mean.sum(1) - 1).max())

    # 4 memory
    m = t["memory"]
    rate, reads = np.array(m["rate"]), np.array(m["read"])
    slowest = rate.min(-1)
    order = np.dstack(np.unravel_index(np.argsort(slowest, axis=None), slowest.shape))[0]
    order = [o for o in order if reads[tuple(o)] >= np.median(reads)]  # the very slowest channels hardly say anything
    keeper, forgetter = order[0], order[-1]
    middle = order[len(order) // 2]
    half = lambda r: 5 * math.log(2) / r  # noqa: E731

    def channel(l, c, why):
        s = int(np.argmin(rate[l, c]))
        return dict(layer=int(l) + 1, channel=int(c) + 1, state=s + 1, why=why, A=float(sc[f"A{l + 1}"][c, s]), rank_by_output=int((reads > reads[l, c]).sum()) + 1, mean_fade_per_reading=float(1 - np.exp(-rate[l, c, s])), half_life_minutes=half(rate[l, c, s]),
                    left_after_an_hour=float(np.exp(-12 * rate[l, c, s])),
                    sensors=[dict(id=ids[i], delta=tidy(sc[f"delta{l + 1}"][n, :, c], 4), decay=tidy(sc[f"decay{l + 1}"][n, :, c, s], 4), state=tidy(sc[f"state{l + 1}"][n, :, c, s], 4), write=tidy(sc[f"write{l + 1}"][n, :, c, s], 4))
                             for n, i in enumerate(who)])

    chosen = [channel(*keeper, "keeps: slowest fading among the 32 channels whose state says most"), channel(*middle, "the middle one of the same 32"), channel(*forgetter, "forgets: fastest fading among the same 32")]
    for c in chosen:  # state[t] = decay[t] * state[t-1] + write[t]
        n = c["layer"], c["channel"] - 1, c["state"] - 1
        d, w, h = (sc[f"{k}{n[0]}"][:, :, n[1], n[2]] for k in ("decay", "write", "state"))
        again = np.zeros_like(h)
        for step in range(12):
            again[:, step] = d[:, step] * (again[:, step - 1] if step else 0) + w[:, step]
        checks["state_from_decay_and_write"] = max(checks.get("state_from_decay_and_write", 0), float(np.abs(again - h).max()))
    calm = np.array(m["jumps"]["calm"]["delta"])
    react = np.array(m["jumps"]["fall"]["delta"]) / calm
    l, c = np.unravel_index(np.argmax(react), react.shape)
    life = half(slowest.ravel())
    hidden = t["hidden"]
    memory = dict(
        source="trace of stmamba-s1, model/mamba_block.py", split=VAL + f", every {SAMPLE}th window ({m['windows']}) and all {N} sensors", channels=chosen,
        half_life=dict(note="slowest state of each of the 64 channels, minutes until half is forgotten, at the mean delta*|A|", quartiles=np.percentile(life, (0, 25, 50, 75, 100)), over_an_hour=int((life > 60).sum()), all_minutes=tidy(np.sort(life), 1)),
        delta_when=dict(note="mean step size over all channels, at readings where the speed moved 10 mph or more in five minutes, against 2 mph or less",
                        groups=[dict(kind=k, count=v["count"], layer1=np.mean(v["delta"][0]), layer2=np.mean(v["delta"][1])) for k, v in m["jumps"].items()],
                        most_reactive=dict(layer=int(l) + 1, channel=int(c) + 1, calm=calm[l, c], fall=m["jumps"]["fall"]["delta"][l][c], rise=m["jumps"]["rise"]["delta"][l][c]),
                        channels_with_larger_delta_in_a_fall=int((react > 1).sum()), channels=64),
        delta_by_speed=[dict(speed=k, count=v["count"], layer1=np.mean(v["delta"][0]), layer2=np.mean(v["delta"][1])) for k, v in m["levels"].items()],
        reading_share=dict(note="share of what the state hands to the last output, by the reading that wrote it (oldest first); exact split of the scan, absolute values", layer1=m["lag"][0], layer2=m["lag"][1]),
        state_against_skip=dict(note="mean size of the state's part and of the direct part D*x in the scan output at the last reading", state=[np.mean(v) for v in m["read"]], direct=[np.mean(v) for v in m["skip"]]),
        hide_one_reading=dict(split=VAL + f", every {FEW}th window ({hidden['windows']})", note="one reading of all sensors marked as silent; mean change of the forecast in mph, oldest reading first. The newest reading counts twice: the forecast is built as a change from it",
                              minutes_ahead=[15, 30, 60], change=[[r[s] for s in STEPS] for r in hidden["change"]], mae=[[r[s] for s in STEPS] for r in hidden["mae"]]),
        only_newest_readings=dict(note="error when only the newest k readings are given, the older ones marked silent; same windows", k=list(range(1, 13)), minutes_ahead=[15, 30, 60], mae=[[hidden["only_newest"][str(k)][s] for s in STEPS] for k in range(1, 13)]),
        gradient=dict(note="d forecast / d reading at the hour of the window block, both in z-scores; own = same sensor (signed), others = sum of sizes over the other 206", sensors=[dict(id=ids[g["index"]], at15=g["15"], at60=g["60"]) for g in t["gradient"]]))

    # 5 error
    picks = np.arange(0, len(rows), GRID)
    y, now = real[picks], latest[picks]
    seen = np.isfinite(y)
    by_step = lambda guess: np.nanmean(np.abs(guess - y), (0, 2))  # noqa: E731
    lines, same, widths = [], {}, {}
    for name in RUNS:
        z = np.load(args.work / f"net-{name}.npz")
        saved = np.load((NEURAL if (NEURAL / name).exists() else DEEP) / f"{name}.npz")["val"][picks].astype(np.float32)
        off = np.abs(z["mean"][:, STEPS] - saved)
        same[name] = dict(largest_mph=float(off.max()), mean_mph=float(off.mean()))
        kind, seed = name.rsplit("-s", 1)
        lines.append(dict(model=NAMES.get(kind, kind), seed=int(seed), mae=by_step(z["mean"])))
        if name == "stmamba-s1":
            middle_guess, widths = z["mean"], z["b"]
    lines += [dict(model="persistence", mae=by_step(np.repeat(now[:, None], 12, 1))), dict(model="usual", mae=by_step(np.stack([maker.flat[rows[picks] + s + 1] for s in range(12)], 1)))]
    checks["network_reruns_against_saved_forecasts"] = same | dict(note="saved forecasts are rounded to half precision, which alone gives up to 0.031 mph; agcrn differs more only in 2 windows where every sensor is silent")
    full = json.loads((FIRST / "stmamba-seed1/val-metrics.json").read_text())
    recorded = [r["mae"] for r in full["per_horizon"]]
    all_rows = np.nanmean(np.abs(first["stmamba-s1"] - real[:, STEPS]), (0, 2))
    checks["recorded_validation_mae"] = dict(recorded_15_30_60=[recorded[s] for s in STEPS], recomputed_from_saved_forecasts=all_rows, difference=[float(a - recorded[s]) for a, s in zip(all_rows, STEPS)],
                                             traced_on_every_4th_window=[float(by_step(middle_guess)[s]) for s in STEPS])
    table = lambda r: [dict(model=e["name"], runs=e["runs"], mae=[s["mae"][0] for s in e["steps"]], range60=e["steps"][-1]["mae"][1:], less_error_than_lightgbm_60=e["steps"][-1]["vs"]) for e in r]  # noqa: E731
    slow = [np.digitize(latest, (35, 50)) == s for s in range(3)]
    states = {}
    for folder in (NEURAL, TREES, DEEP, CLASSIC):  # one hour ahead, all 3404 windows, first seed
        for path in sorted(folder.glob("*.npz")):
            kind = path.stem.rsplit("-s", 1)[0]
            name = NAMES.get(kind, kind)
            if name == "jam" or name in states or name in BROKEN:
                continue
            off = np.abs(np.load(path)["val"][:, -1].astype(np.float32) - real[:, -1])
            states[name] = [float(np.nanmean(off[s])) for s in slow] + [float(np.nanmean(off[(latest >= 50) & (real[:, -1] < 35)]))]
    was = rehearsal["slices"]["by_state"]
    checks["by_state_against_rehearsal"] = max(abs(states[n][s] - was[n][s]) for n in ("st_mamba", "lightgbm", "graph_net", "persistence", "usual") for s in range(3))
    half_way = len(picks) // 2
    fit, test = np.arange(half_way), np.arange(half_way + math.ceil(24 / GRID), len(picks))  # a gap, so no target is shared
    y0, logb = np.nan_to_num(y), np.log(widths)
    q = conformal_q(*(v[fit] for v in scores(middle_guess, logb, y0)), 0.2)
    fell = (now[:, None] >= 50) & (y < 35)

    def cover(factor):
        inside = np.abs(middle_guess - y) <= factor[None, :, None] * widths
        good, jam = seen[test], (seen & (y < 35))[test]
        return dict(coverage=[float(inside[test][:, h][good[:, h]].mean()) for h in range(12)], width_mph=[float((2 * factor[h] * widths[test][:, h])[good[:, h]].mean()) for h in range(12)],
                    all_steps=float(inside[test][good].mean()), real_speed_under_35=float(inside[test][jam].mean()), free_now_jammed_then=float(inside[test][fell[test]].mean()))

    plain = np.full(12, math.log(5))
    ablation_exam = {e["name"]: [s["mae"][0] for s in e["steps"]] for e in exam["forecast"]}
    ablation_val = {e["name"]: [s["mae"][0] for s in e["steps"]] for e in rehearsal["forecast"]}
    hours = lambda r: dict(count=r["slices"]["by_hour"]["count"]) | {k: v for k, v in r["slices"]["by_hour"].items() if k != "count"}  # noqa: E731
    first_clock, cost = json.loads((FIRST / "stmamba-seed1/latency.json").read_text()), json.loads((ROOT / "output/metr-la/serve/cost.json").read_text())
    parity = json.loads((FIRST / "stmamba-seed1/real-parity.json").read_text())
    ticks = json.loads((args.work / "clock.json").read_text())
    file_kb = lambda name: round((run_of(name)[0] / "best.pt").stat().st_size / 1024)  # noqa: E731
    error = dict(
        source="see each part", split="see each part", unit="mph, mean absolute error, silent targets left out",
        by_step=dict(source="saved weights re-run by scripts/explain_st_mamba.py", split=VAL + f", every {GRID}th window ({len(picks)})", minutes_ahead=list(range(5, 65, 5)), models=lines,
                     note="Tree models were trained for 15, 30 and 60 minutes only, so they have no 12-step line; see `recorded`."),
        st_mamba_all_windows=dict(source="output/kaggle/validation-2026-12-17/stmamba-seed1/val-metrics.json", split=VAL + ", all 3404 windows", mae=recorded),
        recorded=dict(minutes_ahead=[15, 30, 60], validation=dict(source="output/metr-la/rehearsal.json and output/metr-la-extra/scores.json", split=VAL, models=table(rehearsal["forecast"]) + table([e for e in extra["table"] if e["new"] and e["name"] not in BROKEN])),
                      exam=dict(source="output/metr-la/exam.json", split=TEST, models=table(exam["forecast"])),
                      note="less_error_than_lightgbm_60: percent less error than LightGBM with the 95% range from resampling days; below 0 is worse"),
        by_hour=dict(minutes_ahead=60, validation=dict(source="output/metr-la/rehearsal.json", split=VAL) | hours(rehearsal), exam=dict(source="output/metr-la/exam.json", split=TEST) | hours(exam)),
        by_state=dict(minutes_ahead=60, columns=["under 35 mph now", "35 to 50 mph now", "over 50 mph now", "over 50 mph now, under 35 an hour later"],
                      validation=dict(source="saved validation forecasts, first seed of each model", split=VAL, count=was["count"] + rehearsal["slices"]["new_jam"]["count"], models=states),
                      exam=dict(source="output/metr-la/exam.json", split=TEST, count=exam["slices"]["by_state"]["count"] + exam["slices"]["new_jam"]["count"],
                                models={k: v + exam["slices"]["new_jam"][k] for k, v in exam["slices"]["by_state"].items() if k != "count"})),
        bands=dict(source="Laplace width of stmamba-s1; utils/conformal.py", target=0.8, recorded_raw_all_windows=dict(split=VAL, coverage=[r["nominal_80_coverage"] for r in full["per_horizon"]]),
                   split=f"calibrated on the first half of the validation windows, measured on the second half ({len(test)} windows, two hours' gap)", factor_before=math.log(5), factor_after=q, before=cover(plain), after=cover(q),
                   note="New computation, not a recorded result: the older conformal files in results/ are on synthetic data. The model was picked on these same days."),
        ablations=dict(minutes_ahead=[15, 30, 60], retrained=dict(source="output/metr-la/rehearsal.json, output/metr-la/exam.json", split="both, as named", runs=dict(full=3, no_attention=1, with_time_tables=1),
                                                                  validation=dict(full=ablation_val["st_mamba"], no_attention=ablation_val["mamba_alone"], with_time_tables=ablation_val["mamba_emb"]),
                                                                  exam=dict(full=ablation_exam["st_mamba"], no_attention=ablation_exam["mamba_alone"], with_time_tables=ablation_exam["mamba_emb"])),
                       switched_off=dict(source="stmamba-s1 with one part replaced and no retraining, so it shows what the trained weights lean on, not what a model without the part could reach",
                                         split=VAL + f", every {FEW}th window ({t['switched']['windows']})", mae={k: [v[s] for s in STEPS] for k, v in t["switched"]["mae"].items()})),
        training=dict(source="log.csv of each run", split="train loss (Laplace NLL in z-scores), validation MAE in mph", runs=[log_of(n) for n in ("stmamba-s1", "stmamba-s2", "stmamba-s3", "stmamba_nograph-s1", "gru-s1", "graph_wavenet-s1")]),
        silent_sensors=dict(source="output/metr-la/rehearsal.json", split=VAL, note="60-minute error on the tenth of the sensors that were silenced, before and after", models={k: [v["before"], v["silent"]] for k, v in rehearsal["silent_sensors"].items()}),
        cost=dict(source="output/metr-la/serve/cost.json (one thread, laptop, fresh process each) and output/kaggle/validation-2026-12-17/stmamba-seed1/latency.json", split="none (timing)",
                  serve=cost, onnx_100_runs={k: first_clock[k] for k in ("p50_ms", "p95_ms", "load_ms", "onnx_bytes")}, onnx_against_pytorch_mph=f'{parity["max_error_mph"]:.6f}',
                  note="The two ONNX timings differ (16.7 and 32.1 ms) because the laptop was shared; read them as a range."))
    del error["split"], error["source"]

    # 6 models
    scored = {e["name"]: e for e in extra["table"]} | {e["name"]: e for e in rehearsal["forecast"]}
    tested = {e["name"]: e for e in exam["forecast"]}
    run_name = {NAMES.get(r.rsplit("-s", 1)[0], r.rsplit("-s", 1)[0]): r for r in reversed(RUNS)}
    gpu = json.loads((DEEP / "deep.json").read_text())
    served = {"lightgbm": "lightgbm", "graph_net": "graph_net (onnx)", "st_mamba": "st_mamba (onnx)"}
    listed = []
    for name, e in sorted(scored.items(), key=lambda kv: kv[1]["steps"][-1]["mae"][0]):
        r = run_name.get(name)
        listed.append((dict(broken=BROKEN[name]) if name in BROKEN else {}) | dict(model=name, sees=SEES[name][0], how=SEES[name][1], runs=e["runs"], parameters=run_of(r)[1]["params"] if r else None, file_kb=file_kb(r) if r else None,
                           validation=[s["mae"][0] for s in e["steps"]], exam=[s["mae"][0] for s in tested[name]["steps"]] if name in tested else None,
                           torch_ms=ticks[r]["p50_ms"] if r else None, kaggle_ms=gpu[r]["ms"] if r in gpu else None, served_ms=next((c["ms"] for c in cost if c["name"] == served.get(name)), None)))
    models = dict(source="output/metr-la/rehearsal.json, exam.json, output/metr-la-extra/scores.json, config.json of each run; torch_ms measured by this script", split="validation and exam columns as named; exam is null where a model never sat it",
                  minutes_ahead=[15, 30, 60], order="validation error at 60 minutes", rows=listed,
                  note="torch_ms: median of 30 forecasts, PyTorch, one thread, on the project laptop while in use. kaggle_ms: recorded on a Kaggle GPU. served_ms: recorded single-thread laptop runs of the exported file. The designs from papers are rebuilt from the idea, not the authors' code.")

    missing += ["A valid iTransformer score: " + BROKEN["itransformer"], "ST-Mamba retrained without the scan: never trained, no checkpoint; only the switch-off test exists",
                "Static-map-only ST-Mamba on METR-LA: trained on synthetic data only, so it is left out",
                "Tree and classical models at the other nine horizons: never trained for them",
                "Hour-of-day error for the extra models (Graph WaveNet and others): not recorded, and the exam was never run for them",
                "Exam coverage of the bands: not recorded", "Conformal calibration on METR-LA was never recorded; the before/after here is computed on validation days",
                "Parameter counts for tree and classical models: not a comparable number", "ONNX was not re-run: onnxruntime is not installed in .venv; its times and parity are recorded ones"]
    checks |= dict(by_hand_against_model=dict(hour=t["check_hour"], sample=t["check_sample"], unit="z-score; the allowed gap is 0.0001"))
    out = dict(about="ST-Mamba opened up: made by scripts/explain_st_mamba.py", data="METR-LA, 207 sensors, 5-minute speeds in mph", shape=shape, window=tidy(window, 2), attention=tidy(attention, 4), memory=tidy(memory, 4),
               error=tidy(error, 3), models=tidy(models, 3), checks=json.loads(json.dumps(checks, default=lambda v: [float(x) for x in v])), missing=missing)
    text = json.dumps(tidy(out, 9), separators=(",", ":"))
    (ROOT / "green/stmamba.json").write_text(text)
    print(len(text) // 1000, "kB")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("stage", choices=("nets", "trace", "clock", "write"))
    parser.add_argument("names", nargs="*")
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--work", type=Path, required=True, help="a scratch folder for the parts")
    args = parser.parse_args()
    args.work.mkdir(parents=True, exist_ok=True)
    os.nice(10)
    torch.set_num_threads(2)
    dict(nets=nets, trace=trace, clock=clock, write=write)[args.stage](args)


if __name__ == "__main__":
    main()
