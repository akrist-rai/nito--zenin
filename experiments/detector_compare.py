"""Head-to-head: binomial CUSUM (ShareCusum) against the windowed ShareMonitor.

Both detectors see the same simulated counts for every trial and every seed.
Stationary runs (no change) give false alarms per 1,000 windows; change runs
give detection delay and miss rate. Alarm figures only compare fairly when read
together, so they are always printed side by side.

    python -m experiments.detector_compare            # the comparison table
    python -m experiments.detector_compare --sweep    # onsets vs threshold, n=20
"""

import argparse
import random
import statistics
import sys

from controllers.patterns import ShareCusum, ShareMonitor

SEEDS = 20  # stationary runs
WINDOWS = 2000  # windows per stationary run
TRIALS = 200  # change trials
WARM = 40  # windows at the old share before the change
HORIZON = 40  # windows allowed after the change before it counts as a miss
NS = (15, 20, 40)
SHIFTS = ((0.40, 0.24), (0.40, 0.18))
# Stationary seed blocks of SEEDS seeds each: the pinned block 0, three blocks
# used while calibrating, and ten fresh ones. False-alarm rates are pooled over
# all of them; one 40,000-window block alone is too noisy to call two detectors
# matched (block counts for the same detector range 2-23 for ShareCusum and 5-20 for
# ShareMonitor at n=20, threshold 8; research/2026-12-20/11-detector-comparison.md).
POOL_BASES = (0, 100, 200, 300) + tuple(range(1000, 1200, SEEDS))


def stationary_onsets(factory, n=20, p=0.4, seeds=SEEDS, windows=WINDOWS, base=0):
    """Total alert onsets (False/None -> True) over `seeds` runs of `windows`."""
    onsets = 0
    for seed in range(base, base + seeds):
        rng, detector, previous = random.Random(seed), factory(), False
        for _ in range(windows):
            state = detector.observe(rng.binomialvariate(n, p), n)
            onsets += bool(state) and not previous
            previous = bool(state)
    return onsets


def pooled_onsets(factory, n=20, p=0.4, bases=POOL_BASES):
    """Onsets per seed block, for blocks starting at each seed in `bases`."""
    return [stationary_onsets(factory, n=n, p=p, base=b) for b in bases]


def arl0(onsets_per_block):
    """Mean windows between alert onsets implied by pooled onsets per block."""
    return SEEDS * WINDOWS / statistics.mean(onsets_per_block)


def detection_trials(
    factory, n=20, p_from=0.4, p_to=0.24, trials=TRIALS, warm=WARM, horizon=HORIZON
):
    """Run `trials` seeded series: `warm` windows at p_from, then p_to.

    Returns (delays, misses). The delay is the number of windows from the change
    (1 = the first changed window) to the first window whose state is True; a
    trial with no True state within `horizon` windows is a miss.
    """
    delays, misses = [], 0
    for seed in range(1000, 1000 + trials):
        rng, detector = random.Random(seed), factory()
        for _ in range(warm):
            detector.observe(rng.binomialvariate(n, p_from), n)
        for step in range(1, horizon + 1):
            if detector.observe(rng.binomialvariate(n, p_to), n):
                delays.append(step)
                break
        else:
            misses += 1
    return delays, misses


def table(factories=None):
    factories = factories or {"ShareMonitor": ShareMonitor, "ShareCusum": ShareCusum}
    rows = []
    for n in NS:
        blocks = {name: pooled_onsets(f, n=n) for name, f in factories.items()}
        false_alarms = {
            name: 1000 * statistics.mean(b) / (SEEDS * WINDOWS)
            for name, b in blocks.items()
        }
        for name, b in blocks.items():
            print(
                f"n={n} {name}: onsets per block mean {statistics.mean(b):.1f} "
                f"(min {min(b)}, max {max(b)}), ARL0 ~ "
                f"{'inf' if not any(b) else format(arl0(b), '.0f')} windows",
                file=sys.stderr,
            )
        for p_from, p_to in SHIFTS:
            for name, factory in factories.items():
                delays, misses = detection_trials(factory, n, p_from, p_to)
                rows.append(
                    (
                        n,
                        f"{p_from:.2f}->{p_to:.2f}",
                        name,
                        statistics.median(delays) if delays else None,
                        misses / TRIALS,
                        false_alarms[name],
                    )
                )
    return rows


def render(rows):
    lines = [
        "| n | shift | detector | median delay (windows) | miss rate | false alarms / 1,000 windows |",
        "|---:|---|---|---:|---:|---:|",
    ]
    for n, shift, name, delay, miss, fa in rows:
        shown = "never detects" if delay is None else f"{delay:g}"
        lines.append(f"| {n} | {shift} | {name} | {shown} | {miss:.1%} | {fa:.2f} |")
    return "\n".join(lines)


def sweep(thresholds, n=20, **cusum):
    """Onsets vs threshold: pinned seeds 0-19, then the pooled mean over POOL_BASES."""
    print(f"stationary onsets, {SEEDS} seeds x {WINDOWS} windows, p=0.4, n={n}; {cusum}")
    monitor = pooled_onsets(ShareMonitor, n=n)
    print(
        f"ShareMonitor: pinned {monitor[0]}, pooled mean {statistics.mean(monitor):.1f} "
        f"per block over {len(monitor)} blocks, blocks {monitor}"
    )
    for threshold in thresholds:
        factory = lambda t=threshold: ShareCusum(threshold=t, **cusum)
        delays, misses = detection_trials(factory, n=n)
        pooled = pooled_onsets(factory, n=n)
        print(
            f"ShareCusum threshold {threshold:4.1f}: pinned {pooled[0]:3d}, pooled mean "
            f"{statistics.mean(pooled):5.1f} per block (ARL0 ~ "
            f"{arl0(pooled):.0f}), median delay "
            f"{statistics.median(delays) if delays else None}, misses {misses}/{TRIALS}"
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--sweep", type=float, nargs="*", metavar="THRESHOLD")
    parser.add_argument("--warmup", type=int, default=ShareCusum().warmup)
    parser.add_argument("--reference", type=float, default=None)
    args = parser.parse_args()
    if args.sweep is not None:
        sweep(
            args.sweep or [5, 6, 7, 8, 9, 10],
            warmup=args.warmup,
            reference=args.reference,
        )
    else:
        print(render(table()))
        print(
            f"\nShareCusum threshold={ShareCusum().threshold:g} nats, drop=0.6, warmup={ShareCusum().warmup}; "
            f"{TRIALS} change trials (seeds 1000-{999 + TRIALS}, {WARM} windows warm, "
            f"{HORIZON}-window horizon); false alarms pooled over {len(POOL_BASES)} blocks of "
            f"{SEEDS} seeds x {WINDOWS} windows at p=0.40 (block bases {POOL_BASES})."
        )
