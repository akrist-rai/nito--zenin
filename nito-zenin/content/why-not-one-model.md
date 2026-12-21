---
title: Why not let one model pick the route?
date: Dec 21, 2026
group: Essays
order: 6
kind: essay
written: 2026-12-21
status: {tag:simulated} {tag:not-built}
decisions: D09, D26, D35
---

::tldr A model that answers "which route is faster?" gives the same answer to everyone who asks the same question, so if people follow it they all end up on one road. In a toy test and in our own replay, spreading riders was a job for an allocator, not a classifier. The allocator exists; the rest of the design is proposed.

:::metrics
0.986 | a route classifier's ROC area offline, before anyone follows it | simulated | #toy | = toy, report 13
0.004 | the same model's score once 80% of riders follow it | simulated | #toy | - its advice moved the outcome
100 of 100 | trips on the fast road when 8 blind apps each optimise alone | simulated | #toy | - central allocator: 33
7 of 10 | riders on route B in one real draw of the splitter, from a planned 70% | simulated | #split |
:::

## The idea, in plain words {#idea}

Suppose you train a model to answer one question: **for this trip, right now, is route A or route B faster?** It is easy to imagine putting that model inside an app and sending every rider down whichever route it names. It is also easy to see why people like the idea: the question is simple, the labels (which route was faster afterwards) can be measured, and a good model scores well on the usual accuracy measures.

The trouble is not the model. It is what happens when many people ask it at the same time. A **classifier** is a model that picks a label. Given the same inputs it returns the same label every time, so two riders with the same start, destination, time and forecast get the same route. A group of riders who all see the same advice and all follow it is a **herd**.

*An analogy, not a measurement:* a sign at a fork that says "take the left road, it is quicker today". The sign may be right when one car reads it. When a thousand cars read it, the left road jams, and the sign has made itself wrong.

::figure herd-vs-spread | Two panels with a start, an end and two roads, route B on top and route C below. On the left every car is on route B and route C is empty, so one road jams. On the right the cars are shared between both roads. | Drawn by hand to show the idea. It is an illustration, not data.

## Same question, same answer {#same}

:::compare Two common fixes, and why neither works
### Make it calibrated
"60% chance route A is faster", right 60% of the time. That describes how often A wins under the old advice. It does not say "send 60% of riders to A".
+++
### Sample from its probability
Draw each rider's route with probability 0.6. That only reproduces the same share, and ignores that the share itself changes how fast each road is.
:::

The deeper problem is that advice changes the outcome it predicts. The proposed design therefore treats "how many riders go where" as a separate step with its own method, not a by-product of a classifier.

## What happened in a toy test {#toy}

Report 13 of our review (a toy two-route network, not real traffic) trained a classifier on which route was faster. Offline, before anyone followed it, it scored ROC-AUC 0.986. Once simulated riders followed it, the same model's score fell to 0.11 when half the riders adopted it and 0.004 when 80% did, because its advice moved the very outcome it was predicting. In that toy, classifiers that always pick the likely winner, or sample from their probability, cost between 5% and 41% more than a good allocator, depending on how many riders adopted them. {tag:simulated} These are toy numbers from report 13, section 1.5, and were not re-run for this site.

The multi-app version was re-run inside the repository. Note 21 sets up a two-road toy with 100 trips and splits them over k independent providers, each unaware of the others. Against one central allocator, in the same toy:

| Providers (k) | Each provider alone | With a shared record of who was sent where |
|---|---|---|
| 2 | +1.44% | +0.66% |
| 4 | +45.01% | +0.71% |
| 8 | +201.78% | +0.19% |

::chart herding-fast-trips | Where the extra seconds come from: blind providers put more and more of the 100 trips on the fast road.

{tag:simulated} Extra network seconds against the central allocator, 40 seeds, from note 21. The direction is the point: independent providers each make a locally sensible choice and together overload the fast road. **The size does not carry over.** Note 21 itself says the percentages depend on this toy's detour rule and demand and should not be quoted as a general figure; an earlier report had put the 8-provider cost at +11%, on a different toy. The right-hand column assumes every provider sees every earlier provider's exact choices instantly, so it is a best case for the shared record, which is a proposal only. {tag:not-built}

## What our own replay shows

The Route lab replays one small synthetic network. Its "everyone takes the fastest route" policy is exactly the herd: every rider in a group sees the same times and takes the lowest. Here is one real window of that replay (seed 7, delay scenario, 36 trips per window), assembled from the replay's own output and rounded to two decimals. It is the 13th half-minute window, the first one in which route B is hit by a 90 second delay.

:::annotated One window of the replay, seed 7, delay scenario | json
{
  "elapsed_s": 390, ;; seconds since the replay began: window 13 of 36
  "event": true, ;; the disruption is happening in this window
  "incident_s": 90, ;; seconds of delay added to route B
  "share": 0.0, ;; of 40 other riders this window, none chose B
  "reference": 0.41, ;; the usual share on B that the old monitor has learned
  "alert": false, ;; nothing has been flagged yet; speed reports lag by four windows
  "trips_per_policy": {
    "fastest": {"B": 24, "D": 12}, ;; each group sent entirely down one route
    "logit": {"A": 8, "B": 13, "C": 3, "D": 7, "E": 5}, ;; riders choosing independently
    "coordinated": {"A": 3, "B": 21, "C": 0, "D": 7, "E": 5} ;; the allocator, which does not yet know about the delay
  },
  "vehicle_minutes": {"fastest": 214.4, "logit": 192.5, "coordinated": 204.9} ;; in this one window the softmax riders lost the least
}
:::

Two honest things follow from that record. First, the herd is visible: 24 trips on B, 12 on D, none anywhere else. Second, a single window can mislead. Here the independent riders did better than the coordinator, which had not yet been told about the delay. Over the whole run the totals for this seed are 6,918 vehicle-minutes for the herd, 6,263 for softmax riders and 6,258 for the coordinator. {tag:simulated} Averaged over 40 seeds the coordinator's edge over softmax riders is small and depends on an assumed rider temperature; [why the first number was too good](/docs/why-the-first-number-was-too-good/) walks through that.

## How riders are split instead {#split}

The splitting in the proposed design happens after a solver has decided how many riders should go on each route. A small helper in `controllers/splitting.py` then gives each rider a route by a seeded draw. The draw depends only on the seed and the rider's id, so the result does not change if the riders are listed in a different order, and the chance with which each route was chosen (its **propensity**) is returned with the route so it can be logged.

::figure share-strip | A strip of ten riders, r1 to r10, becomes a strip of routes B, A, B, B, B, A, B, A, B, B: seven on route B and three on route A, from planned shares of 70 and 30 percent. | A real draw of the function below with shares A 0.3 and B 0.7, seed 7, riders r1 to r10.

This is the real function, copied from the repository:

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

Read it as three steps: {tag:simulated}

:::steps
Check the shares | They must be finite, non-negative and sum to one.
Draw per rider | A number between 0 and 1 from a generator seeded by `"{seed}:{rider}"`, so rider order does not matter.
Walk the routes | In alphabetical order, adding up shares; the first route whose running total passes the draw wins, and its share is logged as the propensity.
:::

The helper is tested, but the allocator endpoint and the Route lab do not call it yet. {tag:not-built}

## Where a model does belong

None of this says models are useless. It says which job they should be given.

::figure layered-stack | A stack of layers. From the top: safety and evaluation, proposed; splitter, the allocator, which is built; routes and ETA correction, proposed; combiner, proposed; at the bottom, forecasters and a risk head, both proposed. Only the allocator exists. | The proposed design. Only the allocator exists.

- **Forecasters and a risk head** produce predictions and an alert for a sudden slowdown. On real Los Angeles sensors, a dedicated risk head scored slightly better than the best forecaster on the "speed will fall below 35 mph" alert (area under the curve 0.990, 0.983 and 0.974 at three horizons, against 0.988, 0.980 and 0.969). {tag:measured} One 13-day validation block, one training run; see [forecasting evidence](/docs/forecasting-evidence/).
- **A model that chooses which forecaster to trust** turned out to be mostly a clock: a rule using only time of day matched it (0.837 against 0.839 on the same score). {tag:measured}
- **A model that corrects travel-time estimates** is how some deployed ETA systems use tree models (report 13 cites a 5% error reduction in one published case), but it has not been built or tested here. {tag:not-built}
- **The allocator** decides shares by pricing the delay each extra trip adds for others. It exists and runs in the replay. {tag:simulated}

:::callout claim
- We have not shown that any of this reduces traffic in a real city. Everything about splitting is from a toy network or from one small synthetic replay.
- The toy numbers (0.986 falling to 0.11 and 0.004; 5% to 41%) come from report 13 and were not re-run. The multi-provider table was re-run, and its sizes should not be quoted.
- "Both routes benefit" cannot be promised. Moving riders to a better total can leave some riders worse off, so any real design would need a cap on how much worse one rider can be made.
- We do not claim a classifier is useless. We claim it is the wrong tool for deciding how many riders take each route.
- No app is connected. No real rider has been given advice.
:::
