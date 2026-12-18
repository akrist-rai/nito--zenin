"""Cost-sensitive, per-link speed corrections for hourly observations.

Only called with an archive. No LA weights, road embeddings or dense city graph.
"""

import math
from collections import defaultdict
from dataclasses import dataclass

import numpy as np
import torch
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor
from sklearn.metrics import average_precision_score
from threadpoolctl import threadpool_limits
from torch import nn

from model.mamba_block import MambaBlock

HISTORY = 4
LOCAL = 12
NAMES = ("profile", "persistence", "mlp", "graph_mlp", "trees", "spatial_mamba")
COST = np.array([0, 0, 0.01, 0.02, 0.01, 0.10])  # minimum additional expected gain in km/h


def stop_messages(keys, residual):
    """One directed mean-aggregation layer. Ignore U-turns, including their mass."""
    ends = [key.split(":", 1)[1].split("|") for key in keys]
    incoming, outgoing = defaultdict(list), defaultdict(list)
    lookup = {}
    for (a, b), value in zip(ends, residual):
        incoming[b].append(value)
        outgoing[a].append(value)
        lookup[a, b] = value

    def reduce(groups):
        return {stop: (sum(values), len(values)) for stop, values in groups.items()}

    inbound, outbound = reduce(incoming), reduce(outgoing)

    def pool(total, reverse):
        value, n = total
        if reverse is not None:
            value -= reverse
            n -= 1
        return value / max(1, n), math.log1p(n) / 4

    return np.array(
        [
            (
                *pool(inbound.get(a, (0, 0)), lookup.get((b, a))),
                *pool(outbound.get(b, (0, 0)), lookup.get((b, a))),
            )
            for a, b in ends
        ],
        dtype=np.float32,
    ).reshape(-1, 4)


def frame(snapshot, adjacency=None):
    """Snapshot values are [observed, metres, reference, typical, support, next typical]."""
    rows = snapshot["rows"]
    keys = [k for k, r in rows.items() if r[0] and r[2] and r[3] and r[5]]
    if not keys:
        return keys, np.zeros((0, LOCAL + 4), dtype=np.float32)
    speed, length, free, typical, support, expected = np.array([rows[k] for k in keys], dtype=np.float32).T
    angle = snapshot["hour"] * (math.pi / 12)
    delta = (speed - typical) / 10
    if adjacency is None:
        messages = stop_messages(keys, delta)
    else:
        # Benchmark-only. The fixed graph uses integer indices and weighted edges.
        graph = adjacency[np.ix_(keys, keys)]

        def pool(a):
            mass = a.sum(1)
            return (a @ delta) / np.maximum(1e-6, mass), np.log1p(mass) / 4

        messages = np.stack([*pool(graph.T), *pool(graph)], axis=1)
    local = np.stack(
        [
            speed / 30,
            expected / 30,
            delta,
            speed / free,
            (expected - typical) / 10,
            np.log1p(length) / 10,
            np.log1p(support) / 5,
            np.full_like(speed, math.sin(angle)),
            np.full_like(speed, math.cos(angle)),
            np.full_like(speed, snapshot["weekend"]),
            np.ones_like(speed),
            (speed - typical) / typical,
        ],
        axis=1,
    )
    return keys, np.column_stack([local, messages]).astype(np.float32)


@dataclass
class Batch:
    x: np.ndarray
    y: np.ndarray

    @property
    def baseline(self):
        return self.x[:, -1, 1] * 30

    @property
    def complete(self):
        return (self.x[:, :, 10] > 0).all(axis=1)


def examples(pairs, adjacency=None, inference=False):
    """Keep missing hours masked. Reset the entire history on a broken chain."""
    last, previous, blocks, labels = None, {}, [], []
    for old, new in pairs:
        keys, features = frame(old, adjacency)
        seq = np.zeros((len(keys), HISTORY, LOCAL + 4), np.float32)
        seq[:, -1] = features
        if old["source_updated"] == last:
            for i, key in enumerate(keys):
                if key in previous and previous[key][0] == old["rows"][key][1]:
                    seq[i, :-1] = previous[key][1][1:]
        if new is None:
            return keys, Batch(seq, np.empty(0))
        previous = {k: (old["rows"][k][1], seq[i]) for i, k in enumerate(keys)}
        last = new["source_updated"]
        if inference:
            continue
        future = new["rows"]
        indices = [
            i
            for i, k in enumerate(keys)
            if k in future and future[k][1] == old["rows"][k][1] and future[k][0] and future[k][0] > 0
        ]
        if indices:
            blocks.append(seq[indices])
            labels.extend(future[keys[i]][0] for i in indices)
    if not blocks:
        raise ValueError("No linked hourly targets")
    return Batch(np.concatenate(blocks), np.asarray(labels, dtype=np.float32))


def partitions(pairs):
    """Separate expert, gate and validation time blocks before creating any tensors."""
    if len(pairs) < 72:
        raise ValueError("Need 72 hourly transitions")
    a, b = int(len(pairs) * 0.60), int(len(pairs) * 0.80)
    return pairs[: a - 1], pairs[a : b - 1], pairs[b:]


class Correction(nn.Module):
    def __init__(self, name):
        super().__init__()
        self.name = name
        self.temporal = name == "spatial_mamba"
        width = LOCAL if name == "mlp" else LOCAL + 4
        self.projection = nn.Sequential(nn.Linear(width, 24), nn.SiLU())
        if self.temporal:
            self.memory = MambaBlock(24)
            self.norm = nn.LayerNorm(24)
        self.readout = nn.Sequential(nn.Linear(24, 24), nn.SiLU(), nn.Linear(24, 1))

    def forward(self, x):
        if self.temporal:
            h = self.projection(x)
            h = (h + self.memory(self.norm(h)))[:, -1]
        else:
            h = self.projection(x[:, -1, :LOCAL] if self.name == "mlp" else x[:, -1])
        return self.readout(h).squeeze(-1)


def neural(name, batch, epochs):
    model = Correction(name)
    opt = torch.optim.AdamW(model.parameters(), lr=0.004)
    x = torch.from_numpy(batch.x)
    y = torch.from_numpy((batch.y - batch.baseline) / 10)
    eligible = np.flatnonzero(batch.complete) if model.temporal else np.arange(len(x))
    for _ in range(epochs):
        for ids in torch.as_tensor(eligible)[torch.randperm(len(eligible))].split(1024):
            if not len(ids):
                continue
            error = nn.functional.smooth_l1_loss(model(x[ids]), y[ids], beta=0.2, reduction="none")
            if model.temporal:
                severe = y[ids].abs() >= torch.maximum(0.75 * x[ids, -1, 1], torch.tensor(0.3))
                error = error * (1 + severe.float())
            opt.zero_grad()
            error.mean().backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
    return model.eval()


def table(x):
    current = x[:, -1]
    return np.column_stack(
        [
            current,
            x[:, -2, 10],
            (current[:, 0] - x[:, -2, 0]) * x[:, -2, 10],
            x[:, :, 10].sum(axis=1),
            np.abs(current[:, 2]),
            current[:, 12] - current[:, 14],
        ]
    )


def tree():
    return HistGradientBoostingRegressor(
        max_iter=45,
        max_leaf_nodes=12,
        max_bins=64,
        min_samples_leaf=60,
        l2_regularization=5,
        random_state=42,
        early_stopping=False,
    )


class Bank:
    def __init__(self, batch, epochs, mamba_epochs=None):
        self.heavy = int(batch.complete.sum()) >= 256
        self.models = {name: neural(name, batch, epochs) for name in ("mlp", "graph_mlp")}
        if self.heavy:
            self.models["spatial_mamba"] = neural("spatial_mamba", batch, mamba_epochs or epochs)
        self.models["trees"] = tree().fit(table(batch.x), batch.y - batch.baseline)

    @torch.inference_mode()
    def predict(self, name, x):
        baseline = x[:, -1, 1] * 30
        if name == "profile":
            return baseline
        if name == "persistence":
            return x[:, -1, 0] * 30
        if name == "trees":
            correction = self.models[name].predict(table(x))
        else:
            correction = (
                torch.cat([self.models[name](z) for z in torch.from_numpy(x).split(2048)]).numpy() * 10
            )
        return np.clip(baseline + correction, 0.1, 130)

    def dispatch(self, batch, choice):
        result = np.empty(len(choice), np.float32)
        for i, name in enumerate(NAMES):
            ids = np.flatnonzero(choice == i)
            if len(ids):
                result[ids] = self.predict(name, batch.x[ids])
        return result

    def replay(self, batch):
        rows = []
        for i, name in enumerate(NAMES):
            choice = np.full(len(batch.x), i)
            if name == "spatial_mamba":
                choice[~batch.complete] = 0
                if not self.heavy:
                    choice.fill(0)
            rows.append(self.dispatch(batch, choice))
        return np.stack(rows, axis=1)

    def fit_router(self, batch, outlier_weight):
        error = np.abs(self.replay(batch) - batch.y[:, None])
        x = table(batch.x)
        unusual = error[:, 0] >= np.maximum(3, 0.25 * batch.baseline)
        weights = np.where(unusual, outlier_weight, 1.0)
        self.gates = {}
        for i in range(1, len(NAMES)):
            keep = batch.complete if i == 5 else np.ones(len(x), bool)
            if keep.sum() >= 100 and (i != 5 or self.heavy):
                self.gates[i] = tree().fit(
                    x[keep], (error[:, 0] - error[:, i])[keep], sample_weight=weights[keep]
                )

    def choose(self, batch):
        x = table(batch.x)
        gain = np.full((len(x), len(NAMES)), -np.inf)
        gain[:, 0] = 0
        for i, model in self.gates.items():
            gain[:, i] = model.predict(x) - COST[i]
        gain[~batch.complete, 5] = -np.inf
        return gain.argmax(axis=1)


EVENTS = ("slow", "ordinary", "fast")


def event_labels(batch):
    delta = batch.y - batch.baseline
    threshold = np.maximum(3, 0.25 * batch.baseline)
    return np.select([delta <= -threshold, delta >= threshold], [0, 2], default=1)


def fit_events(training, validation, seed):
    """Only release probabilities that beat a frozen prior on later hours."""
    y = event_labels(training)
    actual = event_labels(validation)
    counts = np.bincount(y, minlength=3)
    support = np.bincount(actual, minlength=3)
    audit = dict(active=False, classes=list(EVENTS), training=counts.tolist(), validation=support.tolist())
    if counts.min() < 50 or support.min() < 30:
        return None, dict(audit, reason="insufficient class support")
    model = HistGradientBoostingClassifier(
        max_iter=55,
        max_leaf_nodes=12,
        min_samples_leaf=60,
        max_bins=64,
        l2_regularization=5,
        random_state=seed,
        early_stopping=False,
    ).fit(table(training.x), y)
    probability = model.predict_proba(table(validation.x))
    truth = np.eye(3)[actual]
    prior = counts / counts.sum()
    scores = ((probability - truth) ** 2).mean(axis=0)
    reference = ((prior - truth) ** 2).mean(axis=0)
    active = bool(scores.sum() < reference.sum() and (scores[[0, 2]] < reference[[0, 2]]).all())
    audit.update(
        active=active,
        reason="passed" if active else "no gain over training frequency",
        brier=float(scores.sum()),
        prior_brier=float(reference.sum()),
        directions={
            EVENTS[i]: dict(
                brier=float(scores[i]),
                prior_brier=float(reference[i]),
                prevalence=float(truth[:, i].mean()),
                average_precision=float(average_precision_score(truth[:, i], probability[:, i])),
            )
            for i in (0, 2)
        },
    )
    return model if active else None, audit


def assess(bank, batch):
    choices = bank.choose(batch)
    routed = bank.dispatch(batch, choices)
    all_preds = bank.replay(batch)
    np.testing.assert_allclose(routed, all_preds[np.arange(len(choices)), choices], atol=1e-4)
    residual = batch.y - batch.baseline
    threshold = np.maximum(3, 0.25 * batch.baseline)
    unusual = np.abs(residual) >= threshold
    slow = residual <= -threshold
    metrics = {}

    def measure(name, pred):
        err = np.abs(pred - batch.y)

        def subset(keep):
            return float(err[keep].mean()) if keep.any() else None

        metrics[name] = dict(
            mae=float(err.mean()),
            ordinary=subset(~unusual),
            unusual=subset(unusual),
            slowdown=subset(slow),
            speedup=subset(residual >= threshold),
        )

    for i, name in enumerate(NAMES):
        if name != "spatial_mamba" or bank.heavy:
            measure(name, all_preds[:, i])
    rule = (batch.x[:, -1, 11] <= -0.25) & (batch.x[:, -1, 2] <= -0.3) & batch.complete & bank.heavy
    measure("rule", np.where(rule, all_preds[:, 5], all_preds[:, 2]))
    measure("mean", all_preds.mean(axis=1))
    measure("router", routed)
    measure("oracle", all_preds[np.arange(len(routed)), np.abs(all_preds - batch.y[:, None]).argmin(axis=1)])
    reference = min(NAMES[:2], key=lambda k: metrics[k]["mae"])
    # A standalone expert can win. Require enough outliers to justify switching.
    base = metrics[reference]
    feasible = [
        name
        for name in (*NAMES[2:], "router")
        if name in metrics
        and unusual.sum() >= 50
        and metrics[name]["mae"] < 0.98 * base["mae"]
        and metrics[name]["unusual"] <= base["unusual"]
    ]
    winner = min(feasible, key=lambda k: metrics[k]["mae"]) if feasible else reference
    return dict(
        models=metrics,
        validation_examples=len(routed),
        outliers=int(unusual.sum()),
        slowdowns=int(slow.sum()),
        complete_histories=int(batch.complete.sum()),
        reference=reference,
        selected=winner,
        assigned={k: int((choices == i).sum()) for i, k in enumerate(NAMES)},
    )


@threadpool_limits.wrap(limits=2)
def train(pairs, adjacency=None, epochs=6, seed=42, outlier_weight=None, mamba_epochs=None):
    if epochs < 1 or (mamba_epochs is not None and mamba_epochs < 1):
        raise ValueError("Epoch budgets must be positive")
    parts = partitions(pairs)
    batches = [examples(p, adjacency) for p in parts]
    if any(len(b.y) < n for b, n in zip(batches, (500, 200, 200))):
        raise ValueError("Insufficient hourly labels")
    with torch.random.fork_rng(devices=[]):
        torch.manual_seed(seed)
        bank = Bank(batches[0], epochs, mamba_epochs)
        tuning = []
        if outlier_weight is None:
            gate_pairs = parts[1]
            cut = int(len(gate_pairs) * 0.65)
            early = examples(gate_pairs[: cut - 1], adjacency)
            later = examples(gate_pairs[cut:], adjacency)
            unusual = np.abs(later.y - later.baseline) >= np.maximum(3, 0.25 * later.baseline)
            outlier_weight = 1.0
            if unusual.sum() >= 50 and len(early.y) >= 200:
                predictions = bank.replay(later)
                errors = np.abs(predictions - later.y[:, None])
                baseline = errors[:, :2].mean(axis=0).argmin()
                limit = float(errors[unusual, baseline].mean())
                for weight in (1.0, 4.0, 12.0, 32.0):
                    bank.fit_router(early, weight)
                    err = errors[np.arange(len(later.y)), bank.choose(later)]
                    tuning.append(
                        dict(
                            weight=weight,
                            mae=float(err.mean()),
                            unusual=float(err[unusual].mean()),
                            reference_unusual=limit,
                        )
                    )
                allowed = [r for r in tuning if r["unusual"] <= limit]
                outlier_weight = min(allowed or tuning, key=lambda r: r["mae" if allowed else "unusual"])[
                    "weight"
                ]
        if not np.isfinite(outlier_weight) or outlier_weight <= 0:
            raise ValueError("Outlier weight must be positive")
        bank.fit_router(batches[1], outlier_weight)
        report = assess(bank, batches[2])
        bank.events, report["events"] = fit_events(batches[0], batches[2], seed)
    report.update(
        seed=seed,
        tuning=tuning,
        outlier_weight=outlier_weight,
        epochs=epochs,
        mamba_epochs=mamba_epochs or epochs,
        examples=[len(b.y) for b in batches],
        time_blocks=[[p[0][0]["source_updated"], p[-1][1]["source_updated"]] for p in parts],
    )
    return bank, report


def attach_clock(s):
    from datetime import datetime

    from .observe import IST

    clock = datetime.fromtimestamp(s["source_updated"], IST)
    return dict(s, hour=clock.hour + clock.minute / 60, weekend=int(clock.weekday() >= 5))


def forecast(history, pairs, mamba_epochs=None):
    linked = [(attach_clock(a), attach_clock(b)) for a, b in pairs]
    # The matched training-budget replay favoured a longer temporal fit with
    # a fixed rare-event cost. A city still needs its own later validation win.
    bank, report = train(linked, mamba_epochs=18 if mamba_epochs is None else mamba_epochs, outlier_weight=12)
    keys, latest = examples([*linked[-3:], (attach_clock(history[-1]), None)], inference=True)
    if not keys:
        return dict(pairs=len(pairs), policy="unavailable", forecasts={}, decisions={}, audit=report)
    policy = report["selected"]
    choice = bank.choose(latest) if policy == "router" else np.full(len(keys), NAMES.index(policy))
    choice[(choice == 5) & ~latest.complete] = 0
    predictions = bank.dispatch(latest, choice)
    probabilities = {}
    if bank.events is not None:
        scores = bank.events.predict_proba(table(latest.x))
        probabilities = {key: dict(zip(EVENTS, row)) for key, row in zip(keys, scores.tolist())}
    return dict(
        pairs=len(pairs),
        policy=policy,
        probabilities=probabilities,
        audit=report,
        forecasts=dict(zip(keys, predictions.tolist())),
        decisions={key: NAMES[i] for key, i in zip(keys, choice)},
    )
