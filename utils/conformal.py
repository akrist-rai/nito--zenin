"""Split-conformal and online (adaptive) conformal wrappers for the Laplace head.

Score = |y - mean| / b  (b = predicted Laplace scale), so intervals keep the model's
heteroscedastic shape and only a per-horizon multiplier q_h is calibrated.
Interval: mean +- q_h * b.
"""
import numpy as np


def scores(mean, logb, y):
    """mean, logb, y: [W, P, N] arrays (y raw speed, 0 = missing). Returns (score, mask)."""
    m = y > 0
    return np.abs(y - mean) / np.exp(logb), m


def conformal_q(cal_scores, cal_mask, alpha):
    """Per-horizon finite-sample quantile. cal_*: [W, P, N] -> q [P]."""
    if not 0 < alpha < 1:
        raise ValueError("alpha must be strictly between zero and one")
    if cal_scores.shape != cal_mask.shape or cal_scores.ndim != 3:
        raise ValueError("Scores and masks must have matching [window,horizon,sensor] shape")
    P = cal_scores.shape[1]
    q = np.zeros(P)
    for h in range(P):
        s = cal_scores[:, h][cal_mask[:, h]]
        n = len(s)
        if not n or not np.isfinite(s).all():
            raise ValueError(f"Horizon {h} has no finite observed calibration sample")
        rank = int(np.ceil((n + 1) * (1 - alpha)))
        # The (n+1)-st order statistic is infinity, not the observed maximum.
        q[h] = np.inf if rank > n else np.partition(s, rank - 1)[rank - 1]
    return q


def aci_run(cal_scores, cal_mask, test_scores, test_mask, alpha=0.2, gamma=0.02, delay=12):
    """Adaptive conformal inference (Gibbs & Candes style) over the test windows in time order.

    The multiplier for window t is the (1 - alpha_t) quantile of the calibration scores; alpha_t
    is updated from the miss rate of window t - delay (labels arrive late). Returns q [W, P].
    """
    if test_scores.ndim != 3 or cal_scores.ndim != 3:
        raise ValueError("Expected window, horizon and sensor axes")
    W, P = test_scores.shape[0], test_scores.shape[1]
    if delay < P or not 0 < alpha < 1 or not np.isfinite(gamma) or gamma <= 0:
        raise ValueError("Require delay >= horizon and valid alpha/gamma")
    if cal_scores.shape[1] != P or test_mask.shape != test_scores.shape:
        raise ValueError("Mismatched calibration or test arrays")
    conformal_q(cal_scores, cal_mask, alpha)  # Validate nonempty, finite calibration sets.
    cal = [np.sort(cal_scores[:, h][cal_mask[:, h]]) for h in range(P)]
    a = np.full(P, alpha)
    q = np.zeros((W, P))
    for t in range(W):
        if t >= delay:
            u = t - delay
            for h in range(P):
                m = test_mask[u, h]
                if m.any():
                    miss = float((test_scores[u, h][m] > q[u, h]).mean())
                    a[h] += gamma * (alpha - miss)
        # At issuance t the last target of window t-P has just arrived.
        for h in range(P):
            lvl = float(np.clip(1 - a[h], 0.0, 1.0))
            rank = int(np.ceil(lvl * (len(cal[h]) + 1)))
            q[t, h] = np.inf if rank > len(cal[h]) else cal[h][max(0, rank - 1)]
    return q


def evaluate_intervals(q, logb, mean, y):
    """q: [P] or [W,P]. Returns coverage and mean width (mph) over observed entries."""
    q = np.asarray(q)
    qb = q[None, :, None] if q.ndim == 1 else q[:, :, None]
    half = qb * np.exp(logb)
    m = y > 0
    cov = ((np.abs(y - mean) <= half) & m).sum() / m.sum()
    width = (2 * half)[m].mean()
    return float(cov), float(width)
