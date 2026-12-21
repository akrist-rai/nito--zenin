---
title: Why the first number was too good
date: Dec 21, 2026
group: Essays
order: 7
kind: essay
written: 2026-12-21
status: {tag:simulated} {tag:assumed}
decisions: D03, D09, D36, D37
---

::tldr The project's first headline was "coordination saves 9.1% of travel time". It reproduces: 9.09%, in 40 of 40 runs. But it is measured against riders who all take the same road, which is a herd by construction. Against riders who choose a little at random the saving is between about -0.05% and +0.18% over most plausible settings, and large only if riders are very sensitive to travel time.

:::metrics
9.09% | saved against everyone on the fastest route | simulated | #comparison | + 40 of 40 runs
0.18% | saved against softmax riders at an assumed 30 s | simulated | #fairer | = 35 of 40 runs
−0.05% | at 60 s: coordination slightly behind | simulated | #moved | - 15 of 40 runs
5.22% | at 5 s, when riders herd | simulated | #moved | + 40 of 40 runs
:::

## A number is a comparison {#comparison}

"Saves 9.1%" is incomplete until you say **against what**. The first comparison in this project was against a rider group that all takes whichever route looks fastest. In the replay that group is sent down one road together: a herd. Any scheme that does not do that looks good against it.

D03 in the [decision log](/docs/decision-log/#D03) records the moment we stopped trusting the number until a fairer baseline existed. When we re-ran it, the figure itself held up: **9.09%** fewer vehicle-minutes than the herd, better in all 40 runs (seeds 100 to 139, 36 trips per window, delay scenario). {tag:simulated} A **vehicle-minute** is one vehicle on the road for one minute, summed over all trips.

## The fairer comparison {#fairer}

Real riders do not all pick the same road at the same instant. Their estimates differ and they have habits. So we added a baseline where each rider chooses independently, with a chance that falls as a route gets slower. That is a **softmax** on travel time, and its **temperature** says how sharply riders react: at 30 seconds, a route 30 seconds slower is about 2.7 times less likely to be chosen. The 30 seconds was our assumption.

Against those riders, in the same simulation:

::chart baselines-by-scenario | The same runs scored against two baselines.

| Scenario (40 seeds, 36 trips per window) | Against the herd | Against softmax riders at 30 s |
|---|---|---|
| Route B gets a 90 second delay | 9.09% (40 of 40 runs) | 0.18% (35 of 40 runs) |
| Usual traffic | 8.36% | 0.84% (40 of 40) |
| Riders avoid a clear road | 5.93% | 1.38% (40 of 40) |

Most of the gain was not the coordinator's cleverness. It was **not herding**. Splitting riders by capacity alone, with no other component, used 6,302 vehicle-minutes on average against 6,267 for softmax riders in the delay scenario: slightly worse. {tag:simulated}

## Then we moved the assumption {#moved}

Because 30 seconds was a guess, we asked what happens if riders are more or less sensitive. Same seeds, same delay scenario:

::figure baseline-bars | Bar chart drawn to scale. One tall bar: 9.09 percent saved against riders who all take the fastest route. Six bars for softmax riders by assumed temperature: 5.22 percent at 5 seconds, 2.76 at 10, 0.18 at 30, minus 0.05 at 60, 0.06 at 120 and 0.16 at 300 seconds. Beyond 10 seconds the savings are almost invisible. | Drawn to scale from the table below. Simulated, delay scenario, 40 seeds.

| Temperature (seconds) | Delay scenario | Usual traffic | Riders avoid a clear road |
|---:|---|---|---|
| 5 (riders nearly all take the fastest route) | 5.22% (40 of 40 runs better) | 3.44% | 2.49% |
| 10 | 2.76% (40 of 40) | 1.79% | 1.32% |
| **30 (the value used elsewhere)** | **0.18% (35 of 40)** | 0.84% | 1.38% |
| 60 | **-0.05% (15 of 40)** | 0.87% | 1.84% |
| 120 | 0.06% (24 of 40) | 1.04% | 2.34% |
| 300 (riders barely react to travel time) | 0.16% (32 of 40) | 1.13% | 2.49% |

::chart sensitivity-ci | The same delay column with its 95% intervals: from 30 s on, every interval sits on or next to zero.

{tag:simulated} {tag:assumed} The intervals in note 22 cover seed-to-seed variation only. They do not cover the scenario, the softmax form or the demand. No temperature has been measured on real riders.

How to read it:

- **The saving is large only if riders are very sensitive to travel-time differences** (5 s and 10 s), because such riders herd onto the same road and coordination removes that.
- **From 30 s to 300 s in the delay scenario the two are essentially tied:** the saving sits between -0.05% and +0.18%, and at 60 s it is slightly negative. The 0.18% we first quoted is in that flat region, next to a sign change.
- **In the other two scenarios the saving is positive at every temperature tried**, between 0.84% and 3.44% with no incident and between 1.32% and 2.49% when riders avoid a clear road.
- The table has six points. It does not support any claim about the curve between them.

::chart demand-load | Load matters more than cleverness: the saving appears when the junction is overloaded.

One more point about size: at very heavy load (90 and 120 trips per window, when the junction is far over capacity in every policy) the saving against softmax riders at 30 s rises to 6.96% and 8.55%. That is a stress test of the allocator, not a prediction for a city.

## What this changes

The honest answer to "how much does coordination help?" is "it depends on how sharply riders respond to travel time, which we have not measured". That is a better statement than either 9.09% or 0.18%. It also says what data would settle it: rider choice data, which does not exist in this project. See [what we found](/docs/findings/) and the [evidence ledger](/docs/evidence/).

:::callout claim
- We do not claim coordination saves 9.1%, 9.09%, 0.18% or any single figure in a real city.
- We do not claim the 30 second temperature is right, or that the table shows a trend between its six rows.
- We do not claim the heavy-load result (6.96% and 8.55%) is a forecast.
- All numbers come from one small synthetic network with invented capacities. No real rider, signal or app is involved.
- A real answer needs measured rider behaviour or a randomised pilot. Neither exists.
:::
