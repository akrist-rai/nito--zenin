---
title: Route lab
date: Dec 21, 2026
description: Does coordinating routes beat letting riders choose for themselves? [Open the Route lab]({{lab}}) and compare five ways of choosing routes against two baselines. It is a simulation on an invented network, and it runs without any city data.
group: The idea and the evidence
order: 8
status: {tag:simulated}
decisions: D09, D19, D36
---

## What the lab is, and is not

The Route lab replays one hour of invented traffic on a small network and asks one question: if the people in a group were assigned routes by a coordinator that knows how many others are going where, would everyone's total travel time fall?

Everything in it is {tag:simulated}. The network has five routes and one shared junction. The capacities, the demand and the traffic generator are ours. No real rider, no real signal and no ride-hailing app is involved. The lab needs the local planner server to run, so if you are reading this on the published site, [follow the start-up steps](/docs/trip-planner/#starting-both-sites) first, or just read on: this page reproduces the main results.

## The two baselines

A saving is always a saving *against* something. The lab shows two.

1. **Everyone takes the fastest route.** Every rider in a group is shown the same travel times and takes the lowest. The whole group therefore moves together onto one route. This is the baseline the project first used. It is a herd by construction.
2. **Riders choose by softmax on travel time.** Each rider independently picks a route, with a probability that falls as the route's time rises. A route 30 seconds slower is about 2.7 times less likely to be chosen. The 30 seconds is the *temperature*, and it is {tag:assumed}: we have not measured how real riders choose. The lab uses 30 seconds; the sweep below shows what other values do.

## Follow 36 trips

Keep the defaults: delay on route B, 36 opted-in trips per half-minute window and seed 7. The first group has 24 trips to divide among A, B and C. The second has 12 to divide between D and E. Routes A and D both pass through junction J.

Move the slider to **7:00**. The clock counts minutes and seconds since the replay began. These are the assignments in that window:

| Route | Fastest | Softmax riders | Coordinated |
|---|---|---|---|
| A | 0 | 6 | 0 |
| B | 24 | 14 | 21 |
| C | 0 | 4 | 3 |
| D | 12 | 7 | 4 |
| E | 0 | 5 | 8 |

Each column adds up to 36. The fastest-route herd puts everyone on B and D, and J carries 100% of its assumed capacity. The softmax riders spread out, but by chance send slightly too many through A and D: J reaches 102%. Coordination sends fewer down D and more down E, and J falls to about 83%.

You can click a bar or use the slider's arrow keys to move half a minute at a time. Bookmark the address after moving the slider. It saves the scenario, demand, seed and window so you can reopen the same comparison. Only synthetic settings appear in the link.

## Read the totals

Each run covers 36 departure windows (18 minutes). Each window adds 54 other trips alongside the participating group. **All trips** includes both participating groups, so adding **Other users** again would count those trips twice. **Peak** is the highest load anywhere in the run, including queues left by earlier departures. It can exceed 100%.

For seed 7 and the delay scenario:

| Policy | How it chooses | All trips, vehicle-minutes | Saving against fastest | Saving against softmax riders |
|---|---|---|---|---|
| Fastest | Everyone in a group sees the same times and takes the lowest | 6,918 | baseline | −10.5% (worse) |
| Softmax riders | Each rider chooses independently, temperature 30 s assumed | 6,263 | 9.5% | baseline |
| Split | Prices the delay each new trip adds for others | 6,303 | 8.9% | −0.6% (worse) |
| Split + learned wait | Also estimates the recurring wait on B | 6,277 | 9.3% | −0.2% (worse) |
| Coordinated | Also reacts to a sudden fall in the share taking B | 6,258 | 9.5% | 0.1% |

Read the two right-hand columns together. Against the herd, coordination looks excellent. Against riders who simply choose with a little randomness, it is within a rounding error. The lab shows both boxes next to each other so the first one is never read without the second.

## One run is one draw

A single seed can mislead in either direction. Over 40 runs (seeds 100 to 139, delay scenario, 36 trips per window), the averages are:

| Scenario | Saving against fastest | Saving against softmax riders |
|---|---|---|
| Route B gets a 90 second delay | 9.09% (40 of 40 runs better) | 0.18% (35 of 40 runs better), at the assumed 30 s |
| Usual traffic | 8.36% | 0.84% (40 of 40) |
| Riders avoid a clear road | 5.93% | 1.38% (40 of 40) |

**The 0.18% depends on the assumed temperature.** Same seeds, same delay scenario, other temperatures:

| Temperature (seconds) | Delay scenario | Usual traffic | Riders avoid a clear road |
|---:|---|---|---|
| 5 (riders nearly all take the fastest route) | 5.22% (40 of 40 runs better) | 3.44% | 2.49% |
| 10 | 2.76% (40 of 40) | 1.79% | 1.32% |
| **30 (the value used elsewhere)** | **0.18% (35 of 40)** | 0.84% | 1.38% |
| 60 | **-0.05% (15 of 40)** | 0.87% | 1.84% |
| 120 | 0.06% (24 of 40) | 1.04% | 2.34% |
| 300 (riders barely react to travel time) | 0.16% (32 of 40) | 1.13% | 2.49% |

How to read it: **the saving is large only if riders are very sensitive to travel-time differences** (5 s and 10 s, where nearly everyone takes the fastest route and herds). From 30 s to 300 s in the delay scenario coordination and softmax riders are **essentially tied**: the saving sits between -0.05% and +0.18%, and at 60 s it is slightly negative. In the other two scenarios the saving is positive at every temperature tried. The table has six points; it does not support a trend between them, and the 0.18% sits in the flat region, not at a typical value. A specific saving over softmax riders in the delay scenario should not be claimed until the temperature is measured on real riders.

Demand changes the picture too. With the same seeds and the delay scenario, the saving against softmax riders is 0.5% at 12 trips per window, 0.2% at 36, 1.0% at 60, 7.0% at 90 and 8.6% at 120. At 90 and above the junction is far over capacity in every policy, so that is a stress test of the allocator, not a prediction for a city. {tag:simulated}

You can reproduce these with `python -m controllers.replay --start-seed 100 --seeds 40`, adding `--demand 90` for heavy load.

## Try a clear-road scare

Choose **Riders avoid a clear road**, keep the seed and demand fixed and select **Run replay**. Between minutes 6 and 12, riders stop choosing B for no reason: B has no extra 90 second delay. The monitor watches the share of independent choices in each window. If that share drops sharply it raises a warning, and the coordinator temporarily adds 20 seconds to B's estimated cost while real delay reports, assumed to arrive four windows late, catch up.

People can change their minds even on a clear road, so a warning sometimes costs a little rather than helping. The monitor in the lab is the older threshold rule. A sequential (CUSUM) detector beat it in a separate simulation (fewer misses, a shorter delay, no more false alarms at 20 choices per window), but it is not in this lab and has not been tested on real riders. Numbers and caveats are on the [detector page](/docs/detector/).

## Test the limits

1. Set demand to **0**. Only background traffic remains, so all five totals agree.
2. Try **120**. Look for overload at J and compare it with the network peak. The coordinator keeps every request, even when no route has enough capacity.
3. Choose **Usual traffic** and change the seed. Compare the predicted wait with the simulated wait on B. The wait model sees 600 earlier arrival times and waits. Its error excludes the separate disruption.

## What the lab cannot show

:::aside
**Signal timing.** The wait model is a supervised fit on synthetic data in which the true cycle is inside the range it searches. It does not show that a real signal can be learned from riders or buses.

**Real riders.** The softmax temperature is assumed (and the saving against softmax riders depends on it, see "One run is one draw"), and the lab has one coordinator. Several uncoordinated apps, which is the realistic case, herd more. See [the proposed architecture](/docs/architecture/).

**Real traffic.** One small network, invented capacities, perfect knowledge of current load. The 20% detour limit applies when each trip is assigned. Later arrivals can increase the final wait.
:::
