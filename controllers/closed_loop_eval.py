"""
Closed-loop experiment: perception -> decision -> control -> feedback.

    python -m controllers.closed_loop_eval --run runs/stmamba --days 3

For every 5-minute step the policy picks routes for a fixed set of OD pairs;
the simulator turns the resulting load into slower speeds; the forecaster sees
those *loaded* speeds next step (feedback). We compare mean/p95 travel time,
peak utilisation and route-switching across policies.
"""
import argparse
import json
import os

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import torch

from controllers.policies import MarginalSplit, Predictive, Reactive, ReactiveSplit, Shortest
from controllers.traffic_router import RoadNetwork
from controllers.traffic_simulator import TrafficSimulator
from dataset.traffic_dataset import load_world, make_splits, time_features
from experiments.legacy.train import build_model


class Forecaster:
    """Wraps a trained Model-1: loaded speed history -> (mean, std) in mph for the next P steps."""

    def __init__(self, model, scaler, steps_per_day, start_dow, hist=12):
        self.m, self.sc, self.spd, self.sdow, self.hist = model.eval(), scaler, steps_per_day, start_dow, hist

    @torch.no_grad()
    def __call__(self, speed_hist, t_end):
        """speed_hist [H, N] mph (observed up to and including global step t_end)."""
        z = torch.from_numpy(self.sc.transform(speed_hist).astype(np.float32))
        N = z.shape[1]
        tf = torch.from_numpy(time_features(np.arange(t_end - self.hist + 1, t_end + 1), self.spd, self.sdow))
        x = torch.cat([z.unsqueeze(-1), torch.ones_like(z).unsqueeze(-1),
                       tf[:, None, :].expand(-1, N, -1)], -1).unsqueeze(0)
        mean, logb = self.m(x)
        mph = self.sc.inverse(mean[0]).numpy()
        std = (np.sqrt(2.0) * np.exp(logb[0].numpy()) * self.sc.std) if logb is not None else np.zeros_like(mph)
        return mph, std


def choose_od_pairs(net, sim, n_od, rng, min_hops=5):
    pairs = []
    for index in rng.permutation(net.N ** 2):
        if len(pairs) == n_od:
            break
        s, d = divmod(int(index), net.N)
        if s == d:
            continue
        try:
            p, _ = net.shortest(sim.len_mi, int(s), int(d))
        except ValueError:                      # real road graphs can have unreachable pairs
            continue
        if len(p) >= min_hops and (s, d) not in pairs:
            pairs.append((int(s), int(d)))
    if len(pairs) != n_od:
        raise ValueError("Too few reachable OD pairs with the requested minimum path length")
    return pairs


def calibrate_flow(net, sim, od, target_util):
    """Flow per OD so that, under static shortest routing, the hottest node reaches `target_util`."""
    count = np.zeros(net.N)
    for s, d in od:
        count[net.shortest(sim.len_mi, s, d)[0]] += 1
    return target_util * (1 - sim.decay) / np.max(count / sim.cap)


def demand_profile(hour):
    g = lambda h, mu, s: np.exp(-0.5 * ((h - mu) / s) ** 2)
    return 0.35 + 0.65 * max(g(hour, 8.0, 1.5), g(hour, 17.2, 1.7))


def run_policy(policy, sim, base, t_global0, forecaster, od, flow, spd, hist=12, warm=12, tail=12,
               compliance=1.0, fallback=None):
    """
    Vehicles take time: a vehicle departing at t adds its load to each road when it
    ARRIVES there (offsets from observed speeds at departure, identical for all policies).
    Realised travel times are computed afterwards by driving every departure through the
    realised, time-varying speeds.
    """
    steps = len(base) - warm
    sim.reset()
    seen = [base[i].copy() for i in range(warm)]
    pending = np.zeros((len(base) + 20, sim.cap.shape[0]))
    realised = [None] * len(base)
    deps = []                                   # (t, od_index, path, share)
    for k in range(steps):
        t = k + warm
        obs = seen[-1]
        fc = None
        if policy.uses_forecast and getattr(policy, "oracle", False):
            fut = base[np.minimum(np.arange(t, t + 12), len(base) - 1)]
            slow = 1.0 + sim.gain * (sim.q / sim.cap) ** sim.power
            fc = (fut / slow, np.zeros_like(fut))
        elif policy.uses_forecast:
            fc = forecaster(np.stack(seen[-hist:]), t_global0 + t - 1)
        plan = policy.plan(obs, fc)
        if compliance < 1.0:       # a share of drivers ignores advice and takes the static shortest route
            plan = [[(p_, s_ * compliance) for p_, s_ in r] + [(fallback[i], 1.0 - compliance)] for i, r in enumerate(plan)]
        prof = demand_profile(((t - warm) % spd) / spd * 24)   # t - warm = steps since midnight
        now_cost = sim.node_minutes(obs)
        for i, r in enumerate(plan):
            for path, share in r:
                c = now_cost[path]
                off = np.minimum(((np.cumsum(c) - c) / 5.0).astype(int), 15)
                pending[t + off, path] += flow * prof * share
                deps.append((t, i, path, share))
        real = sim.step(base[t], pending[t])
        realised[t] = real.copy()
        seen.append(real.copy())
        util = sim.utilisation()
        realised_util = (util.max(), util.mean())
        realised[t] = (real.copy(), *realised_util)

    # ---- realised travel times (time-dependent traversal) ----
    R = np.stack([realised[t][0] for t in range(warm, len(base))])          # [steps, N]
    per_step = [[] for _ in range(steps)]
    for (t, i, path, share) in deps:
        clock = float((t - warm) * 5)
        for n in path:
            sp = R[min(int(clock // 5), steps - 1), n]
            clock += sim.len_mi[n] / max(sp, 1.0) * 60.0
        per_step[t - warm].append((i, share, clock - (t - warm) * 5))
    rec = []
    for k in range(steps - tail):
        d = per_step[k]
        by_od = {}
        for i, share, tt in d:
            by_od.setdefault(i, 0.0)
            by_od[i] += share * tt
        t = k + warm
        rec.append({"t": t, "hour": ((t - warm) % spd) / spd * 24, "mean_tt": float(np.mean(list(by_od.values()))),
                    "p95_od_tt": float(np.percentile(list(by_od.values()), 95)),
                    "max_util": realised[t][1], "mean_util": realised[t][2]})
    df = pd.DataFrame(rec)
    # route-switch rate: how often an OD's main route changes between consecutive steps
    shares, prim = {}, {}
    for t, i, path, share in deps:
        if t >= len(base) - tail:
            continue
        key = (t, i, tuple(path))
        shares[key] = shares.get(key, 0.) + share
        if shares[key] >= prim.get((t, i), (0, None))[0]:
            prim[(t, i)] = (shares[key], tuple(path))
    sw = [prim[(t, i)][1] != prim[(t - 1, i)][1] for (t, i) in prim if (t - 1, i) in prim]
    df["switch"] = float(np.mean(sw)) if sw else 0.0
    return df


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/synthetic_la.npz")
    ap.add_argument("--run", default="runs/stmamba")
    ap.add_argument("--days", type=int, default=3)
    ap.add_argument("--n-od", type=int, default=14)
    ap.add_argument("--utils", type=float, nargs="+", default=[1.0, 1.8, 3.0, 5.0],
                    help="peak utilisation of the hottest node under static shortest routing (load level)")
    ap.add_argument("--beta", type=float, default=1.0)
    ap.add_argument("--compliance", type=float, default=1.0,
                    help="share of drivers who follow advice; the rest take the static shortest route")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--out", default="results")
    a = ap.parse_args()
    if not 0 <= a.compliance <= 1 or a.days < 1 or a.n_od < 1:
        ap.error("Invalid compliance, days or OD count")
    os.makedirs(a.out, exist_ok=True)
    suffix = "" if a.compliance >= 1.0 else f"_comp{a.compliance}"

    world = load_world(a.data)
    if str(world.get('data_kind', 'synthetic')) != 'synthetic' and not bool(world.get('routing_validated', False)):
        raise ValueError('Real sensor graphs are not validated road networks; routing evaluation is disabled')
    cfg = json.load(open(os.path.join(a.run, "config.json")))
    _, scaler, bounds = make_splits(world, calibration=cfg.get("calibration_split", False))
    if cfg.get("loss") == "mae" or cfg["model"] in ("gru", "linear"):
        raise ValueError("The risk-aware policy requires a trained interval head")
    model = build_model(cfg["model"], world["adj"], cfg["d_model"], cfg["layers"])
    model.load_state_dict(torch.load(os.path.join(a.run, "best.pt"), map_location="cpu"))
    spd, sdow = int(world["steps_per_day"]), int(world["start_dow"])
    fc = Forecaster(model, scaler, spd, sdow)

    t0 = bounds["test"][0]
    # start on a weekday at midnight inside the test split
    while ((t0 // spd) + sdow) % 7 >= 5 or t0 % spd:
        t0 += 1
    if t0 + a.days * spd + 12 > len(world["clean"]):
        raise ValueError("Insufficient test data for requested duration and tail")
    base = world["clean"][t0 - 12: t0 + a.days * spd + 12].astype(np.float64)
    rng = np.random.default_rng(a.seed)
    cap = rng.uniform(0.8, 1.5, base.shape[1])
    sim = TrafficSimulator(world["dist"], cap)
    net = RoadNetwork(world["dist"])
    od = choose_od_pairs(net, sim, a.n_od, rng)
    fallback = [net.shortest(sim.len_mi, s_, d_)[0] for s_, d_ in od]
    allrows = []
    for util in a.utils:
        flow = calibrate_flow(net, sim, od, util)
        print(f"\n=== load level {util} | {len(od)} OD pairs | flow/OD {flow:.3f} | {a.days} days from step {t0}")
        policies = [Shortest(net, sim, od), Reactive(net, sim, od), ReactiveSplit(net, sim, od),
                    Predictive(net, sim, od), Predictive(net, sim, od, beta=a.beta),
                    Predictive(net, sim, od, oracle=True), MarginalSplit(net, sim, od)]
        series, rows = {}, []
        for p in policies:
            df = run_policy(p, sim, base, t0 - 12, fc, od, flow, spd, compliance=a.compliance, fallback=fallback)
            series[p.name] = df
            rush = df[(df.hour.between(7, 10)) | (df.hour.between(16, 19))]
            rows.append({"load": util, "compliance": a.compliance, "policy": p.name, "mean_tt_min": df.mean_tt.mean(),
                         "rush_mean_tt_min": rush.mean_tt.mean(), "p95_od_tt_min": df.p95_od_tt.mean(),
                         "peak_util": df.max_util.max(), "mean_peak_util": df.max_util.mean(),
                         "route_switch_rate": df.switch.mean()})
        res = pd.DataFrame(rows)
        base_tt = res.loc[res.policy == "shortest", "mean_tt_min"].iloc[0]
        res["vs_shortest_%"] = (res.mean_tt_min / base_tt - 1) * 100
        print(res.drop(columns="load").round(2).to_string(index=False))
        allrows.append(res)

        fig, ax = plt.subplots(1, 2, figsize=(12, 4))
        for name, df in series.items():
            d = df.iloc[:288]
            ax[0].plot(d.hour, d.mean_tt, label=name, lw=1.3)
            ax[1].plot(d.hour, d.max_util, label=name, lw=1.3)
        ax[0].set(xlabel="hour of day (day 1)", ylabel="mean travel time (min)", title=f"Travel time (load {util})")
        ax[1].set(xlabel="hour of day (day 1)", ylabel="max node utilisation", title="Bottleneck load")
        for x in ax:
            x.grid(alpha=.3)
        ax[0].legend(fontsize=8)
        fig.tight_layout(); fig.savefig(os.path.join(a.out, f"closed_loop_load{util}{suffix}.png"), dpi=150); plt.close(fig)

    out = pd.concat(allrows)
    out.round(3).to_csv(os.path.join(a.out, f"closed_loop{suffix}.csv"), index=False)


if __name__ == "__main__":
    main()
