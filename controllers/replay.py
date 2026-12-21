"""Paired synthetic departures. Run with python -m controllers.replay."""

import argparse
import random
from collections import Counter
from dataclasses import asdict
from statistics import mean

from controllers.baselines import logit_counts
from controllers.coordination import Batch, Link, allocate, network_seconds
from controllers.patterns import ShareMonitor, learn_wait

# A and D converge at J. The two trip markets see different alternatives.
ROUTES = {"A": ("A", "J"), "B": ("B",), "C": ("C",), "D": ("D", "J"), "E": ("E",)}
SECONDS = {"A": 65, "B": 80, "C": 110, "D": 75, "E": 115, "J": 25}
CAPACITY = {"A": 36, "B": 34, "C": 37, "D": 32, "E": 30, "J": 48}
POLICIES = ("fastest", "logit", "split", "periodic", "coordinated")
STEP_S = 30
START, END, STEPS = 12, 24, 36


def scenario(seed, event):
    rng = random.Random(seed)
    offset = rng.randrange(85)

    def wait(t):
        # Generator only. The learner sees timestamps and noisy extra seconds.
        return max(0, 38 - (t + offset) % 85)

    arrivals = sorted(rng.sample(range(-7200, -120), 600))
    profile = learn_wait(
        arrivals, [max(0, wait(t) + rng.gauss(0, 2)) for t in arrivals]
    )
    monitor = ShareMonitor()
    windows = []
    for i in range(STEPS):
        drop = event != "none" and START <= i < END
        disrupted = event == "delay" and drop
        # Independent choices from the last completed interval. The change takes
        # effect at its start. Speed reports in this scenario lag by four windows.
        choices = rng.choices(
            "ABC", weights=(50, 2, 48) if drop else (30, 40, 30), k=40
        )
        background = Counter(choices)
        background["D"] = rng.randint(5, 10)
        background["E"] = 14 - background["D"]
        background["J"] = background["A"] + background["D"]
        alert = monitor.observe(background["B"], len(choices))
        arrival = (i + 1) * STEP_S + 15
        windows.append(
            {
                "elapsed_s": (i + 1) * STEP_S,
                "event": drop,
                "background": dict(background),
                "share": background["B"] / len(choices),
                "reference": monitor.expected,
                "alert": alert,
                "wait_s": wait(arrival),
                "predicted_s": profile.predict(arrival),
                "incident_s": 90 if disrupted else 0,
            }
        )
    return profile, windows


def roads(bg, residual, extra, caution=0):
    return {
        k: Link(
            v + (extra if k == "B" else 0),
            CAPACITY[k],
            bg.get(k, 0),
            residual[k],
            caution if k == "B" else 0,
        )
        for k, v in SECONDS.items()
    }


def run_policy(policy, windows, demand, typical, theta_s=30.0):
    residual = Counter()
    history = []
    total = other = overflow = 0
    peak = 0
    trips = Counter()
    for i, w in enumerate(windows):
        bg = w["background"]
        reported = windows[i - 4]["incident_s"] if i >= 4 else 0
        predicted = (
            w["predicted_s"] if policy in ("periodic", "coordinated") else typical
        )

        warning = (
            policy == "coordinated"
            and w["alert"]
            and not reported
            and (i < 4 or not windows[i - 4]["alert"])
        )
        estimate = roads(bg, residual, predicted + reported, 20 if warning else 0)
        actual = roads(bg, residual, w["wait_s"] + w["incident_s"])
        groups = [
            Batch(n, {k: ROUTES[k] for k in names})
            for n, names in [(demand - demand // 3, "ABC"), (demand // 3, "DE")]
        ]
        if policy == "fastest":
            # All requests in a cohort see the same pre-dispatch ETA.
            counts = {}
            loads = Counter()
            for group in groups:
                best = min(
                    group.routes,
                    key=lambda n: sum(estimate[k].time(0) for k in ROUTES[n]),
                )
                counts[best] = group.trips
                for k in ROUTES[best]:
                    loads[k] += group.trips
        elif policy == "logit":
            # Independent riders choose by a softmax on the same ETA that
            # fastest minimises. No coordination across riders.
            counts = Counter()
            loads = Counter()
            for group in groups:
                eta = {
                    n: sum(estimate[k].time(0) for k in ROUTES[n])
                    for n in group.routes
                }
                for n, c in logit_counts(group.trips, eta, theta_s).items():
                    counts[n] += c
                    for k in ROUTES[n]:
                        loads[k] += c
            counts = dict(counts)
        else:
            plan = allocate(estimate, groups)
            counts, loads = plan["counts"], plan["loads"]
            overflow += plan["overflow_trips"]
        trips.update(counts)
        seconds = network_seconds(actual, loads)
        total += seconds
        other += sum(r.background * r.time(loads.get(k, 0)) for k, r in actual.items())
        pressure = {
            k: r.background + r.residual + loads.get(k, 0) for k, r in actual.items()
        }
        usage = {k: v / CAPACITY[k] for k, v in pressure.items()}
        peak = max(peak, max(usage.values()))
        residual = {k: 0.65 * max(0, v - CAPACITY[k]) for k, v in pressure.items()}
        history.append({"counts": counts, "usage": usage, "minutes": seconds / 60})
    return {
        "minutes": total / 60,
        "other_minutes": other / 60,
        "peak": peak,
        "counts": dict(trips),
        "overflow_trips": None if policy in ("fastest", "logit") else overflow,
        "history": history,
    }


def replay(seed=7, demand=36, event="delay", theta_s=30.0):
    if event not in ("none", "delay", "shift") or not 0 <= demand <= 120:
        raise ValueError("Invalid replay")
    profile, windows = scenario(seed, event)
    # Evaluate on departures unseen during both fitting and cycle selection.
    typical = profile.typical_s
    policies = {p: run_policy(p, windows, demand, typical, theta_s) for p in POLICIES}
    first = next((i for i, w in enumerate(windows) if w["event"] and w["alert"]), None)
    return {
        "scope": "synthetic",
        "seed": seed,
        "demand": demand,
        "event": event,
        "windows": windows,
        "capacity": CAPACITY,
        "policies": policies,
        "window_s": STEP_S,
        "detection_s": (first - START + 1) * STEP_S if first is not None else None,
        "false_alert_windows": sum(
            w["alert"] and i < START for i, w in enumerate(windows)
        )
        if event != "none"
        else sum(w["alert"] for w in windows),
        "model": dict(
            **asdict(profile),
            replay_mae_s=mean(abs(w["wait_s"] - w["predicted_s"]) for w in windows),
            typical_mae_s=mean(abs(w["wait_s"] - typical) for w in windows),
        ),
    }


def paired_saving(runs, baseline, policy="coordinated"):
    """Mean per-seed saving of `policy` versus `baseline`, in percent of the
    baseline's vehicle-minutes. Seeds with a zero baseline are skipped."""
    shares = [
        100 * (r["policies"][baseline]["minutes"] - r["policies"][policy]["minutes"])
        / r["policies"][baseline]["minutes"]
        for r in runs
        if r["policies"][baseline]["minutes"] > 0
    ]
    return mean(shares) if shares else 0.0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start-seed", type=int, default=0)
    parser.add_argument("--seeds", type=int, default=20)
    parser.add_argument("--demand", type=int, default=36)
    args = parser.parse_args()
    if args.seeds < 1 or not 0 <= args.demand <= 120:
        parser.error("Use positive seeds and demand between 0 and 120")
    for event in ("none", "delay", "shift"):
        runs = [
            replay(s, args.demand, event)
            for s in range(args.start_seed, args.start_seed + args.seeds)
        ]
        print(
            f"Scenario={event}, seeds={args.start_seed}..{args.start_seed + args.seeds - 1}, trips per batch={args.demand}"
        )
        for policy in POLICIES:
            rows = [run["policies"][policy] for run in runs]
            print(
                policy,
                {
                    k: round(mean(r[k] for r in rows), 2)
                    for k in ("minutes", "other_minutes", "peak")
                },
            )
        paired = [
            r["policies"]["fastest"]["minutes"]
            - r["policies"]["coordinated"]["minutes"]
            for r in runs
        ]
        print(
            "Paired minutes saved (min, mean, max)",
            tuple(round(x, 2) for x in (min(paired), mean(paired), max(paired))),
        )
        for baseline in ("fastest", "logit"):
            wins = sum(
                r["policies"]["coordinated"]["minutes"]
                < r["policies"][baseline]["minutes"]
                for r in runs
            )
            print(
                f"Coordinated vs {baseline}: mean paired saving "
                f"{paired_saving(runs, baseline):.2f}%, better in {wins}/{len(runs)} seeds"
            )
        print(
            "Wait MAE (seconds)",
            {
                k: round(mean(r["model"][k] for r in runs), 2)
                for k in ("typical_mae_s", "replay_mae_s")
            },
        )
        print("False alert windows", sum(r["false_alert_windows"] for r in runs))
        if event != "none":
            print("Detection seconds", Counter(r["detection_s"] for r in runs))
