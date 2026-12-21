"""Block-bootstrap, calibration and event metrics (numpy only).

Conventions
-----------
* Rows where any input is NaN are dropped, together with the matching entries of every
  other aligned array, before anything is scored.
* The bootstrap resamples whole blocks (calendar days in this project) with replacement and
  concatenates their rows; the interval is the percentile interval, i.e. the
  ``(1-level)/2`` and ``(1+level)/2`` quantiles (numpy linear interpolation) of the
  statistic over ``n_boot`` resamples. Fewer than two blocks cannot give an interval, so it
  raises ``ValueError`` instead of returning a zero-width one.
* All randomness comes from an explicit ``seed``; nothing is seeded at import time.
"""
from __future__ import annotations

import numpy as np


def _aligned(*arrays, names=None) -> list[np.ndarray]:
    """Equal-length 1-D arrays with every row that is NaN in any float input removed."""
    arrs = [np.asarray(a) for a in arrays]
    names = names or [f"arg{i}" for i in range(len(arrs))]
    n = arrs[0].shape[0] if arrs[0].ndim else -1
    for a, name in zip(arrs, names):
        if a.ndim != 1:
            raise ValueError(f"{name} must be 1-D, got shape {a.shape}")
        if a.shape[0] != n:
            raise ValueError(f"{name} has length {a.shape[0]}, expected {n}")
    keep = np.ones(n, dtype=bool)
    for a in arrs:
        if a.dtype.kind in "fc":
            keep &= ~np.isnan(a)
    return [a[keep] for a in arrs]


def _block_rows(blocks: np.ndarray) -> list[np.ndarray]:
    """Row indices of each block, in sorted block-id order."""
    ids, inv = np.unique(blocks, return_inverse=True)
    if len(ids) < 2:
        raise ValueError(
            f"need at least 2 blocks for a block bootstrap, got {len(ids)} "
            "(after dropping NaN rows); a single block gives no between-block variation"
        )
    order = np.argsort(inv, kind="stable")
    counts = np.bincount(inv, minlength=len(ids))
    return np.split(order, np.cumsum(counts)[:-1])


def _check_level(level: float) -> None:
    if not 0.0 < level < 1.0:
        raise ValueError(f"level must be in (0, 1), got {level}")


def block_bootstrap_ci(values, blocks, stat=np.mean, n_boot: int = 2000, seed: int = 0,
                       level: float = 0.95) -> tuple[float, float, float]:
    """Percentile block-bootstrap interval for ``stat(values)``.

    Returns ``(estimate, low, high)``; ``estimate`` is ``stat`` on the NaN-cleaned data.
    """
    _check_level(level)
    if n_boot < 1:
        raise ValueError(f"n_boot must be at least 1, got {n_boot}")
    v, b = _aligned(values, blocks, names=["values", "blocks"])
    rows = _block_rows(b)
    estimate = float(stat(v))
    rng = np.random.default_rng(seed)
    k = len(rows)
    draws = rng.integers(0, k, size=(n_boot, k))
    boots = np.empty(n_boot)
    for i, d in enumerate(draws):
        boots[i] = stat(v[np.concatenate([rows[j] for j in d])])
    alpha = (1.0 - level) / 2.0
    low, high = np.quantile(boots, [alpha, 1.0 - alpha])
    return estimate, float(low), float(high)


def paired_diff_ci(a, b, blocks, n_boot: int = 2000, seed: int = 0) -> tuple[float, float, float]:
    """Block-bootstrap interval for ``mean(a - b)`` (95%); NaN in ``a`` or ``b`` drops the row."""
    a_, b_, blk = _aligned(a, b, blocks, names=["a", "b", "blocks"])
    return block_bootstrap_ci(a_ - b_, blk, np.mean, n_boot=n_boot, seed=seed)


def brier_skill(p, y) -> float:
    """``1 - Brier(p) / Brier(base rate)``: 0 for the constant base-rate forecast, 1 for perfect."""
    p, y = _aligned(p, y, names=["p", "y"])
    y = y.astype(float)
    if len(y) == 0:
        raise ValueError("no rows left to score")
    base = y.mean()
    ref = np.mean((base - y) ** 2)
    if ref == 0.0:
        raise ValueError("Brier skill is undefined when y has a single class")
    return float(1.0 - np.mean((np.clip(p, 0.0, 1.0) - y) ** 2) / ref)


def ece_equal_mass(p, y, bins: int = 15) -> float:
    """Expected calibration error on ``bins`` equal-count bins of the sorted probabilities."""
    p, y = _aligned(p, y, names=["p", "y"])
    if len(p) == 0:
        raise ValueError("no rows left to score")
    p = np.clip(p.astype(float), 0.0, 1.0)
    y = y.astype(float)
    order = np.argsort(p, kind="stable")
    ece = 0.0
    for g in np.array_split(order, bins):
        if len(g):
            ece += len(g) / len(p) * abs(p[g].mean() - y[g].mean())
    return float(ece)


def average_precision(score, y) -> float:
    """Average precision ``sum_n (R_n - R_{n-1}) P_n`` over distinct score thresholds.

    Tied scores form one threshold (recall steps once, at the pooled precision), so the
    result does not depend on the order of tied rows.
    """
    s, y = _aligned(score, y, names=["score", "y"])
    y = y.astype(bool)
    n_pos = int(y.sum())
    if n_pos == 0:
        raise ValueError("average precision needs at least one positive")
    order = np.argsort(-s, kind="stable")
    s, y = s[order], y[order]
    tp = np.cumsum(y)
    fp = np.cumsum(~y)
    last = np.r_[s[1:] != s[:-1], True]          # last row of each run of tied scores
    tp, fp = tp[last], fp[last]
    precision = tp / (tp + fp)
    recall = tp / n_pos
    return float(np.sum(np.diff(np.r_[0.0, recall]) * precision))


def cost_threshold(c_fp: float, c_fn: float) -> float:
    """Bayes-optimal alarm threshold ``c_fp / (c_fp + c_fn)`` on a calibrated probability."""
    if c_fp < 0 or c_fn < 0 or c_fp + c_fn <= 0:
        raise ValueError(f"costs must be non-negative and not both zero, got {c_fp}, {c_fn}")
    return float(c_fp / (c_fp + c_fn))


def regret_minutes(chosen, best) -> float:
    """Mean of ``chosen - best``; ``best`` is the optimum so any negative entry is an error."""
    c, b = _aligned(chosen, best, names=["chosen", "best"])
    if len(c) == 0:
        raise ValueError("no rows left to score")
    diff = c.astype(float) - b.astype(float)
    if (diff < 0).any():
        raise ValueError(f"chosen < best in {int((diff < 0).sum())} rows; regret must be non-negative")
    return float(diff.mean())
