"""Sweep the logit rider baseline's temperature. Run with python -m experiments.logit_sensitivity.

Everything here is simulated. theta_s is an assumed constant with no real-data
calibration; this module only shows how far the saving of `coordinated` over `logit`
moves when it changes.
"""

import numpy as np

from controllers.replay import replay
from experiments.metrics import paired_diff_ci

THETAS = (5.0, 10.0, 30.0, 60.0, 120.0, 300.0)
SEEDS = range(100, 140)
EVENTS = ("delay", "none", "shift")


def sweep(thetas=THETAS, seeds=SEEDS, events=EVENTS, demand=36, n_boot=2000):
    """Paired percentage saving of `coordinated` over `logit`, per theta and event.

    Returns {theta: {event: (estimate, low, high)}}. The estimate is the mean of the
    per-seed savings (the same figure as controllers.replay.paired_saving); the 95%
    interval is a bootstrap over seeds, each seed being one block.
    """
    seeds = list(seeds)
    out = {}
    for theta in thetas:
        out[theta] = {}
        for event in events:
            shares, blocks = [], []
            for seed in seeds:
                p = replay(seed, demand, event, theta_s=theta)["policies"]
                base = p["logit"]["minutes"]
                if base > 0:
                    shares.append(100 * (base - p["coordinated"]["minutes"]) / base)
                    blocks.append(seed)
            out[theta][event] = paired_diff_ci(
                shares, np.zeros(len(shares)), blocks, n_boot=n_boot
            )
    return out


def positive_seeds(theta, event, seeds=SEEDS, demand=36):
    """Number of seeds where coordinated beats logit at this theta."""
    wins = 0
    for seed in seeds:
        p = replay(seed, demand, event, theta_s=theta)["policies"]
        wins += p["coordinated"]["minutes"] < p["logit"]["minutes"]
    return wins


if __name__ == "__main__":
    result = sweep()
    print("SIMULATED. Saving of coordinated over logit, % of logit vehicle-minutes (95% CI)")
    print("theta_s | " + " | ".join(EVENTS))
    for theta, by_event in result.items():
        cells = [
            "{:+.2f} [{:+.2f}, {:+.2f}]".format(*by_event[e]) for e in EVENTS
        ]
        print(f"{theta:g} | " + " | ".join(cells))
    for theta in THETAS:
        print(
            f"theta_s={theta:g} delay: coordinated better in "
            f"{positive_seeds(theta, 'delay')}/{len(SEEDS)} seeds"
        )
