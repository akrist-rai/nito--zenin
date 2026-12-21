---
title: Planner and Route lab
date: Dec 21, 2026
group: Serving
order: 12
status: {tag:measured} {tag:simulated}
decisions: D09, D19, D36, D37
---

::tldr Two local tools run from the repository. The **planner** finds the fastest, shortest and lowest-fuel route between two covered bus stops in five Indian cities, from real observed bus speeds {tag:measured}. The **Route lab** asks whether coordinating routes beats letting riders choose, on an invented network: 9.09% against a herd on the fastest route, essentially tied with riders who choose with a little randomness {tag:simulated}. [Open the planner]({{planner}}) or [the Route lab]({{lab}}) after starting them.

:::metrics
5 | Indian cities with real observed bus speeds in the planner | measured | #planner |
900 m | the farthest a map tap snaps to a covered stop | measured | #planner |
9.09% | Route lab saving against the fastest-route herd, 40 seeds | simulated | #one-run-is-one-draw | + 40 of 40 runs
0.18% | against softmax riders at an assumed 30 s | simulated | #one-run-is-one-draw | = 35 of 40 runs
:::

## Starting both {#starting-both-sites}

```bash
python -m pip install -r requirements-india.txt -r requirements-api.txt
npm --prefix nito-zenin ci
npm --prefix nito-zenin/web ci
npm --prefix nito-zenin run build:all
npm --prefix nito-zenin run preview
```

The planner opens on port 8787 and this guide on 8788. To include signals and bumps, prepare the optional map layer before collecting: `python -m scripts.india_overpass bengaluru`, then `python -m india.pipeline --city bengaluru`. The server is for localhost only; do not expose it to the internet.

## The planner {#planner}

:::steps One trip, start to finish
Pick a city | Or select **Collect latest hour** if the archive is empty. | measured
Pick two stops | Type a name or tap the map; a tap snaps to the nearest covered stop within 900 m. | measured
Read three routes | Fastest, shortest and lowest fuel, searched on the same links. | measured
Change the period | Observed hour, next hour or typical hour; try every hour of the day. | measured
Export | Save the route as a file; see [export and privacy](/docs/privacy/). | measured
:::

::figure stop-snap | A tap on the map snaps to the nearest covered stop within 900 metres; a stop with no readings cannot be planned through. | How a map tap becomes a stop.

::figure three-goals | The same pair of stops with three routes: fastest by time, shortest by distance, cheapest by fuel. They often differ. | Three goals, one graph. How the answer is computed is on the [request lifecycle](/docs/request-lifecycle/).

:::matrix What the map and panels mean
| You see | It means | Status |
|---|---|---|
| Link colour | speed lost against that link's own reference, not one city-wide number | measured |
| Unusually slow | down by at least 25% **and** at least 3 km/h against typical | measured |
| Next hour | the typical-hour profile or the last observation; learned models are locked until 72 pairs | measured |
| Signal and bump dots | OpenStreetMap points near a link: hints, not a count of stops | unproven |
| Group stress test | 36 extra trips with a budget of 24 per link, split by the allocator | simulated |
:::

::figure no-road | Two stops with no measured link between them: the planner refuses instead of drawing a straight line. | A disconnected pair is refused, never invented.

:::matrix Troubleshooting, most likely cause first
| Symptom | Likely cause | Try |
|---|---|---|
| The planner link on this site does not open | it runs on your computer, not on this site | start both, above |
| A stop is missing | the city has no collected observations | collect a snapshot, then refresh |
| No route found (422) | the pair is disconnected in that period | try the other direction or a nearby stop |
| "New observations available" (409) | a newer snapshot arrived while planning | reload the map |
| Reading looks old | the provider has not published a new hour | wait, or collect again |
| Pune shows nothing | its feed was not fresh enough | not collected |
:::

## The Route lab {#lab}

The Route lab replays one hour of invented traffic on a small network: five routes and one shared junction, capacities and demand chosen by us. No real rider, signal or app is involved. {tag:simulated}

## The two baselines

:::compare A saving is always a saving against something
### Everyone takes the fastest route
Every rider in a group sees the same travel times and takes the lowest, so the whole group moves onto one route together. The project's first baseline: a herd by construction.
+++
### Riders choose by softmax on travel time
Each rider picks independently, less often the slower a route is. A route 30 seconds slower is about 2.7 times less likely. The 30 seconds is the *temperature*, {tag:assumed}: nobody has measured how real riders choose.
:::

::figure herd-vs-spread | Two panels with a start, an end and two roads. Left: every car on route B and route C empty. Right: cars shared between both roads. | The two baselines, drawn. An illustration, not data.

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

::chart lab-seed7 | The whole run for seed 7: the herd loses about 650 vehicle-minutes, the other two are within five.

Read the two right-hand columns together. Against the herd, coordination looks excellent. Against riders who simply choose with a little randomness, it is within a rounding error. The lab shows both boxes next to each other so the first one is never read without the second.

## One run is one draw

A single seed can mislead in either direction. Over 40 runs (seeds 100 to 139, delay scenario, 36 trips per window), the averages are:

| Scenario | Saving against fastest | Saving against softmax riders |
|---|---|---|
| Route B gets a 90 second delay | 9.09% (40 of 40 runs better) | 0.18% (35 of 40 runs better), at the assumed 30 s |
| Usual traffic | 8.36% | 0.84% (40 of 40) |
| Riders avoid a clear road | 5.93% | 1.38% (40 of 40) |

::chart baselines-by-scenario | The two right-hand columns of the table, drawn.

**The 0.18% depends on the assumed temperature.** Same seeds, same delay scenario, other temperatures:

::chart sensitivity-lines | All three scenarios across the six temperatures.

| Temperature (seconds) | Delay scenario | Usual traffic | Riders avoid a clear road |
|---:|---|---|---|
| 5 (riders nearly all take the fastest route) | 5.22% (40 of 40 runs better) | 3.44% | 2.49% |
| 10 | 2.76% (40 of 40) | 1.79% | 1.32% |
| **30 (the value used elsewhere)** | **0.18% (35 of 40)** | 0.84% | 1.38% |
| 60 | **-0.05% (15 of 40)** | 0.87% | 1.84% |
| 120 | 0.06% (24 of 40) | 1.04% | 2.34% |
| 300 (riders barely react to travel time) | 0.16% (32 of 40) | 1.13% | 2.49% |

:::steps How to read it
The saving is large only if riders are very sensitive | At 5 s and 10 s nearly everyone takes the fastest route and herds; coordination wins clearly. | simulated
Then essentially tied | From 30 s to 300 s in the delay scenario the saving sits between -0.05% and +0.18%, slightly negative at 60 s. | simulated
Other scenarios stay positive | Usual traffic and the clear-road scare are positive at every temperature tried. | simulated
Six points only | The table does not support a trend between them; 0.18% sits in the flat region, not at a typical value. | assumed
:::

::chart demand-load | Demand changes the picture more than the policy does.

Demand changes the picture too. With the same seeds and the delay scenario, the saving against softmax riders is 0.5% at 12 trips per window, 0.2% at 36, 1.0% at 60, 7.0% at 90 and 8.6% at 120. At 90 and above the junction is far over capacity in every policy, so that is a stress test of the allocator, not a prediction for a city. {tag:simulated}

You can reproduce these with `python -m controllers.replay --start-seed 100 --seeds 40`, adding `--demand 90` for heavy load.

## Try a clear-road scare

Choose **Riders avoid a clear road**, keep the seed and demand fixed and select **Run replay**. Between minutes 6 and 12, riders stop choosing B for no reason: B has no extra 90 second delay. The monitor watches the share of independent choices in each window. If that share drops sharply it raises a warning, and the coordinator temporarily adds 20 seconds to B's estimated cost while real delay reports, assumed to arrive four windows late, catch up.

:::callout note | The lab still runs the old detector
People can change their minds even on a clear road, so a warning sometimes costs a little rather than helping. The monitor in the lab is the older threshold rule. A sequential (CUSUM) detector beat it in a separate simulation (fewer misses, a shorter delay, no more false alarms at 20 choices per window), but it is not in this lab and has not been tested on real riders. Numbers and caveats are on the [detector page](/docs/detector/).
:::

## Test the limits

:::steps
Demand 0 | Only background traffic remains, so all five totals agree.
Demand 120 | Look for overload at J and compare it with the network peak. The coordinator keeps every request, even when no route has enough capacity.
Usual traffic, new seed | Compare the predicted wait with the simulated wait on B. The wait model sees 600 earlier arrival times and waits.
:::

## What the lab cannot show

:::matrix What the lab cannot show
| Topic | Status | Why |
|---|---|---|
| Signal timing | unproven | the wait model is a supervised fit on synthetic data whose true cycle is inside its search range |
| Real riders | assumed | the softmax temperature is chosen, and the lab has one coordinator; several uncoordinated apps herd more, see [herding](/docs/herding/) |
| Real traffic | simulated | one small network, invented capacities, perfect knowledge of current load; the 20% detour limit applies at assignment, later arrivals can still raise the wait |
:::
