"""Allocate one departure batch across overlapping routes, using seconds and vehicles."""

from collections import Counter
from dataclasses import dataclass
from math import isfinite


@dataclass(frozen=True)
class Link:
    seconds: float
    capacity: float
    background: int = 0
    residual: float = 0
    caution_s: float = 0

    def __post_init__(self):
        if not all(isfinite(v) for v in vars(self).values()) or (
            self.seconds <= 0
            or self.capacity <= 0
            or self.background < 0
            or self.residual < 0
            or self.caution_s < 0
        ):
            raise ValueError("Invalid link cost, capacity or load")

    def time(self, added):
        load = self.background + self.residual + added
        return self.seconds * (1 + 0.35 * (load / self.capacity) ** 2)

    def marginal(self, added):
        # Residual pressure slows this batch. Earlier departures were already counted.
        trips = self.background + added
        return (trips + 1) * self.time(added + 1) - trips * self.time(added)


@dataclass(frozen=True)
class Batch:
    trips: int
    routes: dict[str, tuple[str, ...]]


def allocate(links: dict[str, Link], batches: list[Batch], *, detour=0.20):
    """Greedy marginal assignment. Route keys must be unique across batches.

    Recheck the predicted detour after each assignment. Minimise incremental overflow
    first if every eligible option is congested, keeping all demand in the tally.
    """
    if not isfinite(detour) or detour < 0:
        raise ValueError("Expected a nonnegative detour allowance")
    counts = {}
    for batch in batches:
        if not batch.routes or type(batch.trips) is not int or batch.trips < 0:
            raise ValueError("Invalid batch")
        for name, path in batch.routes.items():
            if (
                name in counts
                or not path
                or len(set(path)) != len(path)
                or not links.keys() >= set(path)
            ):
                raise ValueError("Duplicate route key or invalid path")
            counts[name] = 0
    loads = Counter()
    overflow = 0

    def score(path):
        excess = marginal = eta = 0
        for key in path:
            road, added = links[key], loads[key]
            spare = road.capacity - road.background - road.residual - added
            excess += min(1, max(0, 1 - spare))
            eta += road.time(added + 1) + road.caution_s
            marginal += road.marginal(added) + road.caution_s
        return excess, marginal, eta

    # Interleave cohorts so one large origin cannot take all the headroom first.
    for i in range(max((b.trips for b in batches), default=0)):
        for batch in batches:
            if i >= batch.trips:
                continue
            scores = {n: score(path) for n, path in batch.routes.items()}
            limit = min(v[2] for v in scores.values()) * (1 + detour)
            (excess, _, _), name = min(
                (v, n) for n, v in scores.items() if v[2] <= limit
            )
            counts[name] += 1
            loads.update(batch.routes[name])
            overflow += int(excess > 0)
    return {"counts": counts, "loads": dict(loads), "overflow_trips": overflow}


def network_seconds(links, loads):
    """Count time for both participating trips and other users of each link."""
    return sum(
        (road.background + loads.get(key, 0)) * road.time(loads.get(key, 0))
        for key, road in links.items()
    )
