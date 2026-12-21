"""Central allocator vs K blind providers vs K providers sharing a ledger.

Fixed before any result was seen (see research/2026-12-20/21-herding-providers.md):

Toy network. Two parallel single-link routes and one departure batch of 100 trips.
Link.time is the repo's BPR form seconds * (1 + 0.35 * (load / capacity) ** 2).
    fast: 600 s free flow, capacity 30   (quick but small)
    slow: 780 s free flow, capacity 70   (longer but roomy)
Modes.
    central: one allocate() over the whole batch.
    blind:   the batch is split evenly over k providers (the remainder goes to a
             seeded random subset); each runs allocate() on its own riders as if
             it were alone, and the counts are added.
    shared:  providers go one after another. Each sees the trips already planned
             by earlier providers as Link.background, runs allocate(), turns the
             counts into shares, floors them (EPS = 0.02), damps them towards the
             previous round's advised shares (LAM = 0.5; the first round is
             undamped) and then samples a route per rider with assign_riders. The
             sampled counts, not the advised shares, go into the ledger.
The same 20 seeds feed the tests; the note uses 40. Nothing here was tuned after
seeing results.

    python -m experiments.herding_providers          # the comparison table
"""

import random
from collections import Counter
from dataclasses import replace
from statistics import fmean, stdev

from controllers.coordination import Batch, Link, allocate, network_seconds
from controllers.splitting import (
    assign_riders,
    damp,
    floor_shares,
    herding_index,
    shares_from_counts,
)

TOY_LINKS = {
    "fast": Link(seconds=600, capacity=30),
    "slow": Link(seconds=780, capacity=70),
}
TOY_BATCH = Batch(trips=100, routes={"fast": ("fast",), "slow": ("slow",)})
# Report 13's toy network, used only for the post-hoc sensitivity in the note.
R13_LINKS = {
    "fast": Link(seconds=600, capacity=55),
    "slow": Link(seconds=780, capacity=55),
}
EPS = 0.02  # exploration floor per route in "shared"
LAM = 0.5  # damping step in "shared"
MODES = ("central", "blind", "shared")
KS = (1, 2, 4, 8)


def _loads(batch, counts):
    loads = Counter()
    for route, n in counts.items():
        for link in batch.routes[route]:
            loads[link] += n
    return dict(loads)


def _provider_trips(trips, k, rng):
    sizes = [trips // k] * k
    for i in rng.sample(range(k), trips % k):
        sizes[i] += 1
    return sizes


def run_providers(
    links: dict[str, Link], batch: Batch, k: int, mode: str, seed: int
) -> dict:
    """Route one batch with the chosen provider arrangement; see module docstring."""
    if mode not in MODES:
        raise ValueError(f"Unknown mode {mode!r}")
    if type(k) is not int or k < 1:
        raise ValueError("k must be a positive int")
    counts = {name: 0 for name in batch.routes}
    advised = []

    if mode == "central":
        counts = allocate(links, [batch])["counts"]
        if batch.trips:
            advised.append(shares_from_counts(counts))
    else:
        sizes = _provider_trips(batch.trips, k, random.Random(seed))
        prev = None
        for p, size in enumerate(sizes):
            if size == 0:
                continue
            sub = Batch(trips=size, routes=batch.routes)
            seen = links
            if mode == "shared":
                planned = _loads(batch, counts)
                seen = {
                    key: replace(
                        road, background=road.background + planned.get(key, 0)
                    )
                    for key, road in links.items()
                }
            own = allocate(seen, [sub])["counts"]
            shares = shares_from_counts(own)
            if mode == "blind":
                advised.append(shares)
                for route, n in own.items():
                    counts[route] += n
                continue
            shares = floor_shares(shares, EPS)
            if prev is not None:
                shares = damp(prev, shares, LAM)
            prev = shares
            advised.append(shares)
            riders = [f"p{p}-r{i}" for i in range(size)]
            for route, _ in assign_riders(shares, riders, seed).values():
                counts[route] += 1

    return {
        "counts": counts,
        "network_seconds": network_seconds(links, _loads(batch, counts)),
        "advised_shares": advised,
    }


def measure(seeds, links=TOY_LINKS, batch=TOY_BATCH, ks=KS):
    """Per (mode, k): per-seed seconds, fast-route trips and advised fast shares."""
    rows = {}
    for k in ks:
        for mode in MODES:
            runs = [run_providers(links, batch, k, mode, s) for s in seeds]
            rows[mode, k] = {
                "seconds": [r["network_seconds"] for r in runs],
                "fast": [r["counts"]["fast"] for r in runs],
                "advised": [a["fast"] for r in runs for a in r["advised_shares"]],
            }
    return rows


def _paired(x, ref):
    diffs = [100 * (a - b) / b for a, b in zip(x, ref)]
    se = stdev(diffs) / len(diffs) ** 0.5 if len(diffs) > 1 else 0.0
    return fmean(diffs), 1.96 * se


def main(n_seeds=40):
    seeds = range(n_seeds)
    rows = measure(seeds)
    print(
        "| k | mode | mean network s | vs central (paired, %) | mean fast trips |"
        " herding index (advised) |"
    )
    print("|---:|---|---:|---:|---:|---:|")
    for k in KS:
        ref = rows["central", k]["seconds"]
        for mode in MODES:
            r = rows[mode, k]
            gap, half = _paired(r["seconds"], ref)
            n_rider = TOY_BATCH.trips / k
            hi = herding_index(r["advised"], n_rider)
            print(
                f"| {k} | {mode} | {fmean(r['seconds']):.0f} | {gap:+.2f} ± {half:.2f} |"
                f" {fmean(r['fast']):.1f} | {hi:.2f} |"
            )


if __name__ == "__main__":
    main()
