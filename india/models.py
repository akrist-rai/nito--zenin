"""Small CPU experiments. No fixed-site freeway network is needed."""

import math
from collections import Counter

import numpy as np
from sklearn.ensemble import (
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
)
from sklearn.metrics import average_precision_score, mean_absolute_error
from sklearn.model_selection import GroupKFold
from threadpoolctl import threadpool_limits


def characteristics(row):
    """No OSM counts, police metadata or coordinates as predictors."""
    values = np.array([np.nan if v is None else v for v in row["profile"]])
    if np.isfinite(values).sum() < 12:
        return None
    p10, median, p90 = np.nanpercentile(values, [10, 50, 90])
    periods = [
        np.nanmean(s) / p90 if np.isfinite(s).any() else np.nan
        for s in (values[6:8], values[8:11], values[12:16], values[17:21], values[21:])
    ]
    return [row["length_m"], median, p90, p10 / p90, np.nanstd(values) / p90, *periods]


def block(row):
    # Hold out entire ~2 km tiles. Use endpoint midpoint, invariant under reversal.
    a, b = row["line"][0], row["line"][-1]
    return tuple(math.floor((x + y) * 25) for x, y in zip(a, b))


def precision(y, scores):
    n = max(1, math.ceil(len(y) * 0.1))
    ranked = np.argsort(-scores, kind="stable")
    return dict(
        average_precision=float(average_precision_score(y, scores)),
        top_decile_precision=float(y[ranked[:n]].mean()),
    )


@threadpool_limits.wrap(limits=1)
def review(rows):
    """Spatial cross-fitting ranks untagged links for manual review. Absence is unlabelled."""
    reports = {}
    items = []
    for row in rows:
        row["review"] = {}
        if row["signal"] is None or row["bump"] is None or row["length_m"] < 100:
            continue
        x = characteristics(row)
        if x is not None:
            items.append((row, x, str(block(row))))
    if len(items) < 200 or len(set(g for _, _, g in items)) < 5:
        return dict(status="insufficient mapped coverage or profiles", eligible=len(items))
    x = np.asarray([v for _, v, _ in items])
    groups = [g for _, _, g in items]
    folds = list(GroupKFold(n_splits=5).split(x, groups=groups))
    for kind in ("signal", "bump"):
        y = np.array([int(bool(r[kind])) for r, _, _ in items])
        if any(min(np.bincount(y[t], minlength=2)) < 20 for t, _ in folds):
            reports[kind] = dict(status="too few mapped examples")
            continue
        predictions = []
        for width in (1, x.shape[1]):
            scores = np.zeros(len(y))
            for train, test in folds:
                model = HistGradientBoostingClassifier(
                    max_iter=45,
                    max_leaf_nodes=7,
                    min_samples_leaf=30,
                    l2_regularization=3,
                    early_stopping=False,
                    random_state=42,
                )
                model.fit(x[train, :width], y[train])
                scores[test] = model.predict_proba(x[test, :width])[:, 1]
            predictions.append(scores)
        baseline, profile = (precision(y, s) for s in predictions)
        useful = profile["average_precision"] > max(y.mean(), baseline["average_precision"]) and profile[
            "top_decile_precision"
        ] > max(0.20, y.mean(), baseline["top_decile_precision"])
        # Rank only untagged links. Even the highest score is not a confirmed feature.
        shortlist = []
        if useful:
            candidates = np.flatnonzero(y == 0)
            shortlist = candidates[np.argsort(-predictions[1][candidates], kind="stable")[:20]]
            for rank, i in enumerate(shortlist, 1):
                items[i][0]["review"][kind] = rank
        reports[kind] = dict(
            mapped_links=int(y.sum()),
            prevalence=float(y.mean()),
            length_only=baseline,
            hourly_profile=profile,
            review_count=len(shortlist),
        )
    return dict(eligible=len(items), tiles=len(set(groups)), **reports)


def temporal_pairs(history):
    """Pair each observation with the first snapshot 60–80 minutes later, never across a gap."""
    previous_target = -math.inf
    for i, old in enumerate(history):
        if old["source_updated"] < previous_target:
            continue
        for new in history[i + 1 :]:
            delta = new["source_updated"] - old["source_updated"]
            if delta < 3600 or new["source_updated"] < old["collected"] + 3600:
                continue
            if delta <= 4800:
                previous_target = new["source_updated"]
                yield old, new
            break


def compact(snapshot):
    return dict(
        city=snapshot["city"],
        source_updated=snapshot["source_updated"],
        collected=snapshot["collected"],
        rows={
            r["id"]: [
                r["speed"],
                r["length_m"],
                r["free"],
                r["typical"],
                r["buses"],
                r["profile"][(int(snapshot["ist"][11:13]) + 1) % 24],
            ]
            for r in snapshot["rows"]
        },
    )


def score_issued(history, latest):
    """Score each issued forecast at its first qualifying future observation only."""
    for i in range(len(history) - 1, -1, -1):
        old = history[i]
        if latest["source_updated"] - old["source_updated"] > 4800:
            break
        if not old.get("issued"):
            continue
        target = next(temporal_pairs([*history[i:], latest]), None)
        if not target or target[0] is not old or target[1] is not latest:
            continue
        errors, unusual, brier = [], [], []
        for key, (speed, risk) in old["issued"].items():
            row = latest["rows"].get(key)
            before = old["rows"][key]
            if not row or row[1] != before[1] or not row[0]:
                continue
            errors.append(abs(speed - row[0]))
            delta = row[0] - before[5]
            threshold = max(3, 0.25 * before[5])
            if abs(delta) >= threshold:
                unusual.append(errors[-1])
            if risk:
                event = "slow" if delta <= -threshold else "fast" if delta >= threshold else "ordinary"
                brier.append(sum((value - (label == event)) ** 2 for label, value in risk.items()))
        return dict(
            issued_at=old["source_updated"],
            observed_at=latest["source_updated"],
            policy=old["policy"],
            issued=len(old["issued"]),
            matched=len(errors),
            mae_kmh=float(np.mean(errors)) if errors else None,
            outliers=len(unusual),
            unusual_mae_kmh=float(np.mean(unusual)) if unusual else None,
            brier=float(np.mean(brier)) if brier else None,
        )


def forecast_features(old):
    hour = (old["source_updated"] / 3600 + 5.5) % 24
    for key, (speed, length, free, typical, buses, expected) in old["rows"].items():
        if expected and free and typical:
            yield (
                key,
                [
                    speed,
                    expected,
                    speed - typical,
                    speed / free,
                    length,
                    buses,
                    math.sin(hour * math.pi / 12),
                    math.cos(hour * math.pi / 12),
                ],
            )


@threadpool_limits.wrap(limits=1)
def future(history, mamba_epochs=None):
    """Train residuals on old pairs. Evaluate on disjoint later snapshots before using ML."""
    history = sorted(history, key=lambda h: h["source_updated"])
    if len({h["city"] for h in history}) != 1:
        raise ValueError("Use one city per archive")
    pairs = list(temporal_pairs(history))
    result = dict(pairs=len(pairs), policy="profile", forecasts={})
    latest = history[-1]
    for key, x in forecast_features(latest):
        result["forecasts"][key] = x[1]
    if len(pairs) < 24:
        return result
    if len(pairs) >= 72:
        # Imported only on the archive host, never required for a single Kaggle snapshot.
        from .adaptive import forecast

        try:
            return forecast(history, pairs, mamba_epochs=mamba_epochs)
        except ValueError as exc:
            if str(exc) not in ("Insufficient hourly labels", "No linked hourly targets"):
                raise
            result["adaptive_unavailable"] = str(exc)
    split = pairs[int(0.75 * len(pairs))][0]["source_updated"]
    train, audit = [], []
    for old, new in pairs:
        if new["source_updated"] >= split and old["source_updated"] < split:
            continue
        pool = train if new["source_updated"] < split else audit
        for key, x in forecast_features(old):
            target = new["rows"].get(key)
            if target and target[1] == x[4]:
                pool.append([*x, target[0]])
    if len(train) < 500 or len(audit) < 200:
        return result
    train, audit = np.asarray(train), np.asarray(audit)
    model = HistGradientBoostingRegressor(
        loss="absolute_error", max_iter=50, max_leaf_nodes=12, early_stopping=False, random_state=42
    )
    model.fit(train[:, :-1], train[:, -1] - train[:, 1])

    def predict(x):
        return np.clip(x[:, 1] + model.predict(x), 0.1, 130)

    predictions = {"persistence": audit[:, 0], "profile": audit[:, 1], "residual": predict(audit[:, :-1])}
    errors = {k: float(mean_absolute_error(audit[:, -1], v)) for k, v in predictions.items()}
    policy = min(("profile", "persistence"), key=errors.get)
    unusual = np.abs(audit[:, -1] - audit[:, 1]) >= np.maximum(3, 0.25 * audit[:, 1])
    tail = (
        {k: float(np.abs(values[unusual] - audit[unusual, -1]).mean()) for k, values in predictions.items()}
        if unusual.sum() >= 50
        else {}
    )
    if tail and errors["residual"] < 0.98 * errors[policy] and tail["residual"] <= tail[policy]:
        policy = "residual"
    rows = list(forecast_features(latest))
    if rows:
        keys, values = zip(*rows)
        x = np.asarray(values)
        forecast = predict(x) if policy == "residual" else x[:, int(policy == "profile")]
        result["forecasts"] = dict(zip(keys, forecast.tolist()))
    return dict(
        result,
        policy=policy,
        validation_mae_kmh=errors,
        unusual_mae_kmh=tail,
        outliers=int(unusual.sum()),
        train_rows=len(train),
        audit_rows=len(audit),
        split=split,
    )


def day_pattern(rows):
    # Compare the same roads through the day. Night service is too sparse for this panel.
    panel = [r["profile"] for r in rows if all(r["profile"][6:22])]
    if not panel:
        return {"links": 0}
    # Equal-weight link medians are descriptive, not traffic-volume weighted.
    medians = np.median(np.asarray([r[6:22] for r in panel]), axis=0)
    return dict(
        links=len(panel),
        hours_ist=list(range(6, 22)),
        speed_kmh=medians.tolist(),
        slowest_ist=6 + int(medians.argmin()),
        fastest_ist=6 + int(medians.argmax()),
    )


def summarize(data):
    rows = data["rows"]

    def median(key):
        values = [r[key] for r in rows if r[key] is not None]
        return float(np.median(values)) if values else None

    return dict(
        city=data["city"],
        source_updated=data["source_updated"],
        as_of=data["ist"],
        rows=len(rows),
        rejected=data["rejected"],
        possibly_capped=data["possibly_capped"],
        day_pattern=day_pattern(rows),
        patterns=dict(Counter(r["pattern"] for r in rows)),
        median_kmh=median("speed"),
        median_congestion=median("congestion"),
        median_delay_s=median("delay_s"),
        police_period=data["police_period"],
        near_hotspot=sum(bool(r["hotspot"]) for r in rows),
        links_near_signal=sum(bool(r["signal"]) for r in rows),
        links_near_bump=sum(bool(r["bump"]) for r in rows),
        map_info=data["map_info"],
        raw_sha256=data["raw_sha256"],
        map_sha256=data["map_sha256"],
    )
