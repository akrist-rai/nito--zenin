---
title: The allocator
date: Dec 21, 2026
group: How it is built
order: 5
status: {tag:simulated}
decisions: D26, D36, D43
---

::tldr `controllers/coordination.allocate()` hands out trips one at a time, each to the route where it adds the least delay for everyone, among routes within 20% of the best travel time. On a two-route toy with 100 trips it settles at 33 fast and 67 slow, not 100 on the fast road. The splitting helpers in `controllers/splitting.py` turn counts into shares, keep every route above a floor, damp changes between windows and sample a route per rider, so identical riders do not herd. All numbers here are computed by the real code on a {tag:simulated} toy.

:::metrics
33 / 67 | trips on the fast and slow road, of 100 | simulated | #steps | = not 100 / 0
1209.2 s | marginal cost of the 30th trip on the fast road (the first costs 600.2 s) | simulated | #marginal |
10.0 | herding index when the whole group swings together | simulated | #herding | - 1 is the sampling floor
0.96 | herding index with per-rider sampling | simulated | #herding | + at the floor
:::

## Step by step {#steps}

:::walkthrough allocator-steps | The allocator on a two-route toy, step by step, from link costs to per-rider routes. | Every number on the drawing comes from `content/data/technical/worked-examples.json`, written by running the code.
1. **The toy.** Two parallel roads from A to B: fast, 600 s free-flow, capacity 30; slow, 780 s, capacity 70. One batch of 100 trips.
2. **`Link.time(added)`** grows with the square of load over capacity: the fast road full (30 trips) takes 810 s, the slow road full (70) 1,053 s.
3. **`Link.marginal(added)`** is what one more trip costs everyone on the link: its own time plus the extra time it causes the trips already there. 600.2 s on the empty fast road, 1,209.2 s once it holds 29.
4. **`allocate()`** gives each trip to the cheapest route among those within 20% of the best ETA, preferring a route with spare capacity. The fast road stops being cheapest after 33 trips; 3 trips overflowed a link on the way.
5. **`shares_from_counts`** turns counts into shares: 0.33 and 0.67.
6. **`floor_shares(eps=0.02)`** keeps every route possible (0.3368 / 0.6632); **`damp(lam=0.5)`** moves halfway from the last window's 0.5 / 0.5, to 0.4184 / 0.5816, so advice does not swing.
7. **`assign_riders(seed=7)`** draws a route per rider from those shares. The draw depends only on the seed and the rider id: 4 of these 10 riders get the fast road.
:::

## The cost being minimised {#marginal}

:::math Link cost and marginal cost (`controllers/coordination.py`)
t_\ell(x) = s_\ell \left( 1 + 0.35 \left( \frac{b_\ell + r_\ell + x}{c_\ell} \right)^2 \right) ;; travel time with x trips added; s free-flow seconds, c capacity, b background trips, r residual queue
m_\ell(x) = (b_\ell + x + 1)\, t_\ell(x+1) - (b_\ell + x)\, t_\ell(x) ;; what one more trip adds for everyone on the link
\mathrm{score}(p) = \left( \sum_{\ell \in p} \min(1, \max(0, 1 - \mathrm{spare}_\ell)),\; \sum_{\ell \in p} m_\ell + \kappa_\ell,\; \sum_{\ell \in p} t_\ell(x_\ell + 1) + \kappa_\ell \right) ;; compared in order: overflow, marginal cost, ETA; κ is the detector's caution seconds
p^* = \arg\min \, \{ \mathrm{score}(p) : \mathrm{eta}(p) \le 1.2 \min_q \, \mathrm{eta}(q) \}
:::

::chart allocator-trace | The two marginal costs, trip by trip. Each trip goes to the cheaper road, so the curves meet and braid around the 33rd trip.

## The algorithm {#trace}

```python
for i in range(max(batch.trips for batch in batches)):    # interleave cohorts
    for batch in batches:
        if i >= batch.trips: continue
        scores = {name: score(path) for name, path in batch.routes.items()}
        limit = min(eta for _, _, eta in scores.values()) * (1 + detour)
        (excess, _, _), name = min((v, n) for n, v in scores.items() if v[2] <= limit)
        counts[name] += 1; loads.update(batch.routes[name]); overflow += excess > 0
```

:::matrix Cost and guarantees of `allocate()`
| Property | Value | Status |
|---|---|---|
| Time | O(T · R · L): trips × routes per batch × links per route; scores are recomputed for every trip | measured: 0.84 ms for 36 trips, 0.4 to 0.6 s at the API's 1,000-trip ceiling |
| Memory | one counter per link and per route | measured |
| Optimality | greedy, one trip at a time; not proven optimal, no global re-balancing | unproven |
| Determinism | ties broken by route name, so identical inputs give identical counts | measured: tests |
| Detour cap | 20% over the best ETA, rechecked after every trip | measured: code |
| A compiled kernel | same output in 60 of 60 random scenarios, 112 to 162 times faster | not-built: a prototype in report 03 |
:::

## Why counts must become per-rider draws {#herding}

A model that answers "which route is faster?" gives the same answer to every identical rider, so a whole group moves together. The splitting helpers prevent that, and the herding index measures it.

:::math Splitting and the herding index (`controllers/splitting.py`)
\tilde{s}_r = \varepsilon + (1 - n\varepsilon)\, s_r ;; floor: every one of n routes keeps at least ε
s_r^{(t)} = (1 - \lambda)\, s_r^{(t-1)} + \lambda\, \tilde{s}_r ;; damping between windows
H = \frac{\mathrm{sd}(a_t)}{\sqrt{\bar{a}(1 - \bar{a}) / n}} ;; advised share a_t over windows, n riders per window; about 1 under independent sampling
:::

:::compare Two ways to give 100 riders a 30% route, 100 windows
### The whole group swings {tag:simulated}
Every window all riders get the same answer, all fast or all slow: H = **10.0**. Each swing moves the jam.
+++
### Per-rider sampling {tag:simulated}
`assign_riders` draws each rider independently at 30%: H = **0.96**, the binomial floor. The road sees a steady share.
:::

```python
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
```

The returned propensity is the probability the rider had of getting that route, which is what a later randomised evaluation needs. The helpers are tested and used in the provider experiment (`experiments/herding_providers.py`); the planner and the Route lab still call `allocate()` alone. {tag:simulated}

## Why not let one model pick the route {#classifier}

:::matrix A route classifier against the allocator, two-road toy
| Question | Classifier ("is A faster?") | Allocator + sampling | Status |
|---|---|---|---|
| Same answer for identical riders? | yes, so everyone moves together | no, per-rider draws | simulated |
| ROC area offline | 0.986 | not a classifier | simulated |
| ROC area once 50% follow it | 0.11 | not applicable | simulated |
| ROC area once 80% follow it | 0.004: its advice creates the jam it predicted against | not applicable | simulated |
| Uses capacity and current load | no | yes, through the marginal cost | simulated |
:::

The classifier numbers come from report 18's toy; the reasoning is on [why we built it this way](/docs/why-we-built-it/#allocator). Several apps that each run their own allocator still herd: see [herding](/docs/herding/).

:::callout claim
- The 33 / 67 split and the herding indices are properties of a two-road toy, not of a city.
- The allocator is greedy; we do not claim it finds the best possible split.
:::
