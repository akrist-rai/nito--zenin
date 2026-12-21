"""Combiner ladder, first rungs: single experts, equal average, cross-fitted stack, constant blend.

Rungs (all scored on the same elements, so their MAEs are comparable)
* each single expert;
* ``equal``       - V4, the plain mean of all experts;
* ``stack``       - V5, one non-negative sum-to-one weight vector per horizon, fitted to minimise the
                    mean absolute error on the *other* folds' days and applied to the held-out fold;
* ``const_blend`` - control: ONE simplex weight vector shared by every horizon, chosen on all the
                    data (in-sample, so it is optimistic by construction; it is a yardstick, not a
                    deployable rung).

Conventions
-----------
* ``preds[name]`` and ``truth`` are ``windows x horizons x sensors``. An element is scored only if
  the truth and every expert's forecast are finite there; everything else is missing and ignored.
  Callers must turn raw METR-LA zeros into NaN first.
* Cross-fitting: the distinct days are split into ``n_folds`` contiguous blocks (default 4, fewer if
  there are fewer days). A fold's weights are fitted on every other fold's days, never its own.
  There is no purge between folds (the day is the unit; a window straddling midnight is the only
  overlap), unlike the 24-window purge in the research harness.
* Weights come from a coarse grid over the simplex with spacing ``grid_step`` (default 0.05, so
  1/20 of the weight moves at a time). 2 to 4 experts only: 4 experts gives 1771 grid points.
  Absolute error is minimised directly (no squared-error proxy). Exact ties go to the first
  grid point, but float rounding can break a tie that is exact on paper (two identical experts
  gave 0.45/0.55, not 0.5/0.5), so do not read weights as stable under ties.
* Paired intervals are day-block bootstrap intervals from ``experiments.metrics.paired_diff_ci``.
  Each window's row is its summed absolute error times ``n_used / n_valid`` (``n_used`` is the
  number of windows with at least one valid element, ``n_valid`` the number of valid elements), so the mean
  of the rows equals the pooled MAE and the point estimate of a paired difference is exactly the
  MAE difference; the bootstrap resamples whole days. Differences are ``rung - reference``, so a
  negative number means the rung has the smaller error. ``best_single`` and the reference of
  ``diff_vs_best`` are chosen in-sample as the lowest MAE over all days; this is a reporting
  reference only and does not feed into any rung's weights, so it is not a leak into a rung.
* All randomness is the explicit ``seed`` of the bootstrap; fitting is deterministic.
"""
from __future__ import annotations

import itertools

import numpy as np

from experiments.metrics import paired_diff_ci

MAX_EXPERTS = 4


def _simplex_grid(k: int, step: float) -> np.ndarray:
    """All weight vectors with ``k`` non-negative entries that are multiples of ``step`` and sum to 1."""
    n = int(round(1.0 / step))
    if n < 1 or abs(n * step - 1.0) > 1e-9:
        raise ValueError(f"grid_step must divide 1 exactly, got {step}")
    rows = []
    for cut in itertools.combinations(range(n + k - 1), k - 1):
        edges = (-1,) + cut + (n + k - 1,)
        rows.append([edges[i + 1] - edges[i] - 1 for i in range(k)])
    return np.asarray(rows, dtype=float) / n


def _check_inputs(preds, truth, days):
    if not isinstance(preds, dict) or not 2 <= len(preds) <= MAX_EXPERTS:
        raise ValueError(f"need 2 to {MAX_EXPERTS} experts in a dict, got {len(preds) if isinstance(preds, dict) else type(preds)}")
    truth = np.asarray(truth, dtype=float)
    if truth.ndim != 3:
        raise ValueError(f"truth must be windows x horizons x sensors, got shape {truth.shape}")
    names = list(preds)
    P = []
    for name in names:
        p = np.asarray(preds[name], dtype=float)
        if p.shape != truth.shape:
            raise ValueError(f"preds[{name!r}] has shape {p.shape}, truth has {truth.shape}")
        P.append(p)
    days = np.asarray(days)
    if days.shape != (truth.shape[0],):
        raise ValueError(f"days must have one entry per window ({truth.shape[0]}), got shape {days.shape}")
    if len(np.unique(days)) < 2:
        raise ValueError("need at least 2 distinct days to cross-fit and bootstrap")
    return names, np.stack(P), truth, days


def evaluate_ladder(preds: dict[str, np.ndarray], truth: np.ndarray, days: np.ndarray, seed: int = 0,
                    n_folds: int = 4, grid_step: float = 0.05, n_boot: int = 2000) -> dict:
    """Score the first rungs of the combiner ladder; see the module docstring for the rules.

    Returns a dict with
      ``rungs``               name -> ``{"mae", "diff_vs_best": (est, low, high)}`` for every single
                              expert, ``equal``, ``stack`` and ``const_blend``;
      ``best_single``         the single expert with the lowest MAE (the reference of the diffs);
      ``weights``             expert -> mean over folds of the stack weight, one value per horizon;
      ``fold_weights``        ``folds x horizons x experts`` stack weights, expert order = ``names``;
      ``folds``               the held-out day labels of each fold; ``names`` the expert order;
      ``const_blend_weights`` expert -> weight of the single global blend;
      ``window_loss``/``window_days``  the per-window rows behind the intervals (for ``paired``);
      ``n_valid``             number of scored elements.
    """
    names, P, truth, days = _check_inputs(preds, truth, days)
    k, n_win, n_h, _ = P.shape
    valid = np.isfinite(truth) & np.all(np.isfinite(P), axis=0)
    y = np.where(valid, truth, 0.0)
    X = np.where(valid, P, 0.0)  # (k, W, H, S); invalid elements are masked out of every sum below
    n_valid = int(valid.sum())
    if n_valid == 0:
        raise ValueError("no element has finite truth and finite forecasts from every expert")

    day_ids = np.unique(days)
    folds = [np.asarray(f) for f in np.array_split(day_ids, min(n_folds, len(day_ids)))]
    grid = _simplex_grid(k, grid_step)

    # L[d, h, g]: summed absolute error of grid point g on day d, horizon h
    L = np.zeros((len(day_ids), n_h, len(grid)))
    chunk = 128
    for di, d in enumerate(day_ids):
        rows = days == d
        for h in range(n_h):
            m = valid[rows, h]
            if not m.any():
                continue
            x = X[:, rows, h][:, m]  # (k, n)
            t = y[rows, h][m]
            for g0 in range(0, len(grid), chunk):
                comb = grid[g0:g0 + chunk] @ x  # (g, n)
                L[di, h, g0:g0 + chunk] = np.abs(comb - t).sum(1)

    # stack: fold weights from the other folds' days only
    fold_weights = np.zeros((len(folds), n_h, k))
    for fi, f in enumerate(folds):
        train = ~np.isin(day_ids, f)
        best = L[train].sum(0).argmin(1)  # (H,)
        fold_weights[fi] = grid[best]
    win_fold = np.empty(n_win, dtype=int)
    for fi, f in enumerate(folds):
        win_fold[np.isin(days, f)] = fi
    const_w = grid[L.sum((0, 1)).argmin()]

    # per-window rows
    n_used = int((valid.reshape(n_win, -1).sum(1) > 0).sum())
    scale = n_used / n_valid
    has_obs = valid.reshape(n_win, -1).any(1)

    def rows_for(pred):  # pred: (W, H, S)
        e = (np.abs(pred - y) * valid).reshape(n_win, -1).sum(1) * scale
        return np.where(has_obs, e, np.nan)

    loss = {name: rows_for(X[i]) for i, name in enumerate(names)}
    loss["equal"] = rows_for(X.mean(0))
    stack_pred = np.einsum("whk,kwhs->whs", fold_weights[win_fold], X)
    loss["stack"] = rows_for(stack_pred)
    loss["const_blend"] = rows_for(np.tensordot(const_w, X, axes=1))

    mae = {r: float(np.nanmean(v)) for r, v in loss.items()}
    best_single = min(names, key=lambda nme: mae[nme])
    rungs = {}
    for r in loss:
        diff = paired_diff_ci(loss[r], loss[best_single], days, n_boot=n_boot, seed=seed)
        rungs[r] = {"mae": mae[r], "diff_vs_best": tuple(float(x) for x in diff)}
    return {
        "rungs": rungs,
        "best_single": best_single,
        "names": names,
        "weights": {name: fold_weights[:, :, i].mean(0) for i, name in enumerate(names)},
        "fold_weights": fold_weights,
        "folds": folds,
        "const_blend_weights": {name: float(const_w[i]) for i, name in enumerate(names)},
        "window_loss": loss,
        "window_days": days,
        "n_valid": n_valid,
    }


def paired(result: dict, a: str, b: str, seed: int = 0, n_boot: int = 2000) -> tuple[float, float, float]:
    """Day-block paired interval for ``MAE(a) - MAE(b)`` between any two rungs of ``result``."""
    loss = result["window_loss"]
    return tuple(float(x) for x in paired_diff_ci(loss[a], loss[b], result["window_days"], n_boot=n_boot, seed=seed))
