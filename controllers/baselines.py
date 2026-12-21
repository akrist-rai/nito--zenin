"""Rider baselines that choose independently, without coordination."""

import math
from collections.abc import Mapping


def logit_counts(
    trips: int, times: Mapping[str, float], theta_s: float = 30.0
) -> dict[str, int]:
    """Split trips by a softmax on ETA: share(r) = softmax(-times[r] / theta_s).

    Largest-remainder rounding keeps the total exact and the result
    deterministic (ties go to the earlier route in `times`).
    """
    if theta_s <= 0:
        raise ValueError("theta_s must be positive")
    names = list(times)
    if not names:
        raise ValueError("At least one route is required")
    fastest = min(times.values())
    weights = [math.exp(-(times[n] - fastest) / theta_s) for n in names]
    scale = trips / sum(weights)
    exact = [w * scale for w in weights]
    counts = [math.floor(x) for x in exact]
    leftover = trips - sum(counts)
    by_remainder = sorted(range(len(names)), key=lambda i: (counts[i] - exact[i], i))
    for i in by_remainder[:leftover]:
        counts[i] += 1
    return dict(zip(names, counts))
