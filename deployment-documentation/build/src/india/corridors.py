"""Time, distance and fuel scenarios on the observed directed bus-link graph."""

import argparse
import heapq
import json
import math
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Petrol:
    mass_kg: float = 1200
    drag_area: float = 0.65
    rolling: float = 0.012
    efficiency: float = 0.23
    idle_lph: float = 0.8
    price_inr: float = 100
    stops_per_km: float = 1
    idle_share: float = 0.5

    def __post_init__(self):
        if (
            any(not math.isfinite(v) or v < 0 for v in vars(self).values())
            or not self.mass_kg
            or not 0 < self.efficiency <= 1
            or self.idle_share > 1
            or not self.price_inr
        ):
            raise ValueError("Invalid petrol scenario")

    def litres(self, row):
        # Assume a fraction of excess time is stationary. Never add it to journey time twice.
        if row["delay_s"] is None:
            return None
        idle = row["delay_s"] * self.idle_share
        distance = row["length_m"]
        v = distance / (row["seconds"] - idle)
        force = self.mass_kg * 9.81 * self.rolling + 0.5 * 1.2 * self.drag_area * v * v
        starts = distance / 1000 * self.stops_per_km
        joules = distance * force + starts * 0.5 * self.mass_kg * v * v
        return joules / (32e6 * self.efficiency) + self.idle_lph * idle / 3600


def compare(rows, origin, destination, scenario=Petrol()):
    """Compare identical edge coverage. IDs are the city-specific stop keys after the colon."""
    edges = defaultdict(list)
    for row in rows:
        fuel = scenario.litres(row)
        if fuel is None:
            continue
        a, b = row["id"].split(":", 1)[1].split("|")
        edges[a].append((b, row["id"], (row["seconds"], row["length_m"], fuel)))
    if not origin or origin == destination:
        raise ValueError("Choose two distinct stop keys")

    def shortest(metric):
        queue = [(0.0, origin)]
        best = {origin: 0.0}
        previous = {}
        while queue:
            value, a = heapq.heappop(queue)
            if value != best[a]:
                continue
            if a == destination:
                path = []
                totals = [0.0, 0.0, 0.0]
                while a != origin:
                    a, link, costs = previous[a]
                    path.append(link)
                    totals = [x + y for x, y in zip(totals, costs)]
                return dict(
                    links=path[::-1],
                    seconds=totals[0],
                    metres=totals[1],
                    litres=totals[2],
                    inr=totals[2] * scenario.price_inr,
                )
            for b, link, costs in edges[a]:
                new = value + costs[metric]
                if new < best.get(b, math.inf):
                    best[b] = new
                    previous[b] = (a, link, costs)
                    heapq.heappush(queue, (new, b))
        raise ValueError("No connected directed path with adequate observations and reference speeds")

    return {name: shortest(i) for i, name in enumerate(("time", "distance", "fuel"))}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("origin")
    parser.add_argument("destination")
    for key, value in vars(Petrol()).items():
        parser.add_argument("--" + key.replace("_", "-"), type=float, default=value)
    args = vars(parser.parse_args())
    data = json.loads(args.pop("snapshot").read_text())
    paths = compare(data["rows"], args.pop("origin"), args.pop("destination"), Petrol(**args))
    print(
        json.dumps(
            dict(
                source_updated=data["source_updated"],
                assumptions=args,
                costs=paths,
                scope="Bus corridor scenarios only. No turn restrictions or car ETAs.",
            ),
            indent=2,
        )
    )
