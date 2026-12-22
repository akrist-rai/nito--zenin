"""Small pure helpers for splitting riders across routes with a logged propensity."""

import random
from math import isfinite, sqrt
from statistics import fmean, pstdev


def shares_from_counts(counts: dict[str, int]) -> dict[str, float]:
    """Normalise route counts (e.g. from allocate) into shares that sum to one."""
    if any(c < 0 for c in counts.values()):
        raise ValueError("Counts must be nonnegative")
    total = sum(counts.values())
    if total <= 0:
        raise ValueError("Cannot form shares from zero total count")
    return {name: c / total for name, c in counts.items()}


def floor_shares(shares: dict[str, float], eps: float) -> dict[str, float]:
    """Give every route at least eps: eps + (1 - n*eps) * share."""
    n = len(shares)
    if not isfinite(eps) or eps < 0 or n * eps >= 1:
        raise ValueError("Floor must satisfy 0 <= eps and n*eps < 1")
    return {name: eps + (1 - n * eps) * s for name, s in shares.items()}


def damp(
    prev: dict[str, float], target: dict[str, float], lam: float
) -> dict[str, float]:
    """Convex step from prev towards target: (1 - lam) * prev + lam * target."""
    if not 0 < lam <= 1:
        raise ValueError("lam must be in (0, 1]")
    if prev.keys() != target.keys():
        raise ValueError("prev and target must have the same routes")
    return {name: (1 - lam) * prev[name] + lam * target[name] for name in prev}


def assign_riders(
    shares: dict[str, float], riders: list[str], seed: int
) -> dict[str, tuple[str, float]]:
    """Sample a route per rider; return {rider: (route, propensity)}.

    Each rider's draw depends only on (seed, rider), so results do not depend on
    rider order. Routes are walked in sorted-name order against cumulative shares.
    """
    if not shares or any(not isfinite(s) or s < 0 for s in shares.values()):
        raise ValueError("Shares must be finite and nonnegative")
    total = sum(shares.values())
    if abs(total - 1) > 1e-9:
        raise ValueError("Shares must sum to one")
    names = sorted(shares)
    out = {}
    for rider in riders:
        u = random.Random(f"{seed}:{rider}").random()
        cum = 0.0
        # Float rounding can leave u above the cumulative sum; fall back to the last
        # route that has positive share so the logged propensity is never zero.
        chosen = [name for name in names if shares[name] > 0][-1]
        for name in names:
            cum += shares[name]
            if u < cum:
                chosen = name
                break
        out[rider] = (chosen, shares[chosen])
    return out


def herding_index(advised: list[float], n: int) -> float:
    """Std-dev of advised share relative to the binomial floor sqrt(p(1-p)/n).

    About 1 when shares are sampled independently per rider; far above 1 when the
    advice swings all riders together (argmax-style herding).
    """
    if not advised or n <= 0:
        raise ValueError("Need a nonempty series and n > 0")
    sd = pstdev(advised)
    if sd == 0:
        return 0.0
    mean = fmean(advised)
    if mean <= 0 or mean >= 1:
        return float("inf")
    return sd / sqrt(mean * (1 - mean) / n)
