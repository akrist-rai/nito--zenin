---
title: What we found
date: Dec 21, 2026
description: An independent review of the project on 20 December 2026 found that the engineering is careful but the headline claims run ahead of the evidence. Here is the verdict in plain language, with the numbers and where each one comes from.
group: Start here
order: 1
status: {tag:measured} {tag:simulated} {tag:unproven}
decisions: D03, D09, D26, D36
---

## The verdict

The idea is sound and the code is carefully written. The **claims were ahead of the evidence**. Three of the five things the project set out to do are either only simulated or not shown at all, and the biggest source of improvement is not where the effort had been going.

| What the project set out to do | Where it stands |
|---|---|
| Nudge riders so total traffic falls | Plausible, {tag:simulated}, not shown on real roads |
| Learn signal timing from behaviour, without being told | {tag:unproven}: the code does not do this |
| Catch "everyone is avoiding route B" faster than usual methods | A faster detector exists and wins in a simulation ({tag:simulated}); it is not in the lab and not tested on real riders |
| Pick a bottleneck without sending everyone to the new best route | Partly: solved within one call, not across apps or across time |
| Use real data | Real bus-speed data exist. Real data on rider choices and junction waits do not |

The review was carried out by several read-only agents that checked the code, ran experiments and read the literature. Their reports are kept in the repository's `research/2026-12-20/` folder, which is not part of this site. Each section below names the report it comes from. The sections of the reports are written in more technical language than this page.

## 1. The headline saving depends on who you compare with {#baseline}

The project first reported that coordination used **9.1% fewer vehicle-minutes**. That number is real: we re-ran it and it reproduces, 9.09% over 40 simulated runs, better in all 40. {tag:simulated}

The comparison is with riders who all take whichever route looks fastest at the moment. In the simulation the whole group is sent down one route together, by construction. That is a herd. Real riders do not all pick the same route at the same instant, because their estimates differ and they have habits.

So we added a second baseline. In it, every rider independently chooses a route with a probability that falls as the route gets slower (a "softmax" on travel time). The temperature, which says how strongly riders react to a time difference, is an assumption; we used 30 seconds first. At 30 seconds the saving is:

| Scenario (simulated, seeds 100 to 139, 36 trips per window) | Against the fastest-route herd | Against softmax riders |
|---|---|---|
| Route B gets a 90 second delay | 9.09% (40 of 40 runs) | 0.18% (35 of 40 runs) |
| Usual traffic | 8.36% | 0.84% (40 of 40) |
| Riders avoid a clear road | 5.93% | 1.38% (40 of 40) |

Most of the gain was not the allocator. It was **not herding**. Splitting riders by capacity alone, without any other part of the system, is slightly *worse* than the softmax riders in the delay scenario (6,302 against 6,267 vehicle-minutes on average).

That 0.18% turned out to be fragile, so we ran the sweep over the temperature:

| Temperature (seconds) | Delay scenario | Usual traffic | Riders avoid a clear road |
|---:|---|---|---|
| 5 (riders nearly all take the fastest route) | 5.22% (40 of 40 runs better) | 3.44% | 2.49% |
| 10 | 2.76% (40 of 40) | 1.79% | 1.32% |
| **30 (the value used elsewhere)** | **0.18% (35 of 40)** | 0.84% | 1.38% |
| 60 | **-0.05% (15 of 40)** | 0.87% | 1.84% |
| 120 | 0.06% (24 of 40) | 1.04% | 2.34% |
| 300 (riders barely react to travel time) | 0.16% (32 of 40) | 1.13% | 2.49% |

{tag:simulated} Saving of coordination over softmax riders, per temperature. Seeds 100 to 139, 36 trips per window, saving against the same seed's softmax run. The two right-hand columns were better in 40 of 40 runs at every temperature. Run-to-run (seed) variation is the only uncertainty the intervals in the research note cover; the choice of scenario, the softmax form and the demand are not covered. No temperature has been measured on real riders. {tag:assumed}

How to read it: **the saving is large only if riders are very sensitive to travel-time differences** (5 s and 10 s, where nearly everyone takes the fastest route and herds). From 30 s to 300 s in the delay scenario coordination and softmax riders are **essentially tied**: the saving sits between -0.05% and +0.18%, and at 60 s it is slightly negative. In the other two scenarios the saving is positive at every temperature tried. The table has six points; it does not support a trend between them, and the 0.18% sits in the flat region, not at a typical value. A specific saving over softmax riders in the delay scenario should not be claimed until the temperature is measured on real riders.

Two more cautions. The temperature is {tag:assumed} at every row. And the saving is **not constant** in demand either: when the simulated junction is badly overloaded (90 and 120 trips per 30 seconds, well beyond what the routes can carry), the saving against softmax riders rises to 7.0% and 8.6% in the delay scenario. {tag:simulated} That is a real pattern in the simulation, but the overloaded case is a stress test, not a forecast.

*Sources: report 02 (project standing), report 06 (AI system design), report 09 (redesign proposals), `controllers/replay.py`. Decisions [D03](/docs/decision-log/#D03) and [D09](/docs/decision-log/#D09).*

## 2. Learning traffic-signal timing is not shown {#signals}

The original pitch was that the model could work out traffic-light timing from how people behave, without being told. The review found the code does something narrower. It takes pairs of (arrival time, extra seconds waited), which is the answer, and fits a repeating pattern to them. It tries cycle lengths from 40 to 150 seconds in steps of 5. In the test data, the true cycle is 85 seconds, which is inside that range. When the true cycle was 87 seconds, or longer than 150, it failed in every run we tried (3 of 3 each). {tag:simulated}

The Indian data cannot test the claim either. The bus feed reports one speed per road link per hour, and a signal cycle lasts one to three minutes. {tag:measured}

So "learns signal timing implicitly" is {tag:unproven}. A fair test would use a traffic simulator with known signal plans first, then a stopwatch on a real junction, about two hours of fieldwork.

*Sources: reports 02, 06, 09. Decision [D18](/docs/decision-log/#D18).*

## 3. Catching sudden avoidance {#detector}

The coordinator watches what share of independent riders choose a given route. If that share drops sharply, something may be wrong with the route, and the coordinator can steer other riders away before slow speed reports arrive.

The monitor in the Route lab is a fixed threshold rule. A sequential detector (a cumulative-sum test, CUSUM) was written to replace it and compared head to head in a **simulation** where each rider chooses the route independently with a fixed probability. {tag:simulated} Details and tables are on the [detector page](/docs/detector/). In short:

- At 20 choices per window and a drop from 40% to 24%, the old rule missed **34.5%** of drops (median delay 8 windows) and the CUSUM detector missed **0%** (median delay 7 windows). At 40 choices per window the old rule missed **75.5%**. With 15 choices per window the old rule cannot raise any alert, and the new detector missed none.
- At 20 choices per window the new detector raised fewer false alarms: 10.6 against 13.9 alert onsets per block of 40,000 windows. That gap is within block-to-block noise, so we do not call the two matched.
- The new detector's threshold was set by **false-alarm rate**, not by speed. An earlier threshold of 7 looked fine on one block and **failed out of sample** (a false alarm about every 1,930 windows, under the target of 2,000), so it was raised to 8 at the cost of one more window of delay.

This is a simple controlled case: a step change in an otherwise constant share, with independent riders. It does not show how the detector behaves on real riders, and the new detector is in the code but **not yet in the Route lab**, which still uses the old rule. {tag:unproven} The detector also cannot tell a real problem from a change of mind: acting on a warning when the road was actually clear made total travel time slightly worse in simulation.

*Sources: report 06 and the detector comparison note (`11-detector-comparison.md`).*

## 4. Many apps at once can herd {#herding}

In reality there is not one coordinator. There are several apps, each advising its own riders without seeing the others' advice. In two toy networks, apps that each ran an optimal allocator on their own riders used more vehicle-minutes than one central allocator: **+11%** for 8 apps in the first toy, and between +47% and +202% for 8 apps when it was re-run in two others. The size depends on the toy; do not quote it. A shared record of expected load per route, with each app drawing riders at random from it, recovered almost all of the loss in the toys (+0.19% at 8 apps in the re-run, a best case that assumes the record is perfect). {tag:simulated} See the [essay](/docs/why-not-one-model/).

This is the most realistic version of the problem, and it is a design we have not built. See the [proposed architecture](/docs/architecture/). The toy shows the failure mode and the fix's direction, not how big either is in a real city.

*Sources: reports 06 and 09.*

## 5. Forecasting: real results, on another city's data {#forecasting}

The forecasting work has real-data evidence, but it is on Los Angeles (and San Francisco), not India. The full write-up with plots is on the [forecasting evidence page](/docs/forecasting-evidence/). {tag:measured}

- On the METR-LA sensor data (207 sensors, 2012), ST-Mamba is the **best single model**: a validation error of **2.816 mph**, against 3.850 mph for "assume the last reading carries on" (3.84 in the evaluation harness, which defines persistence slightly differently). The lead over a small neural network is 0.135 mph, about 4.6%.
- A **risk head** gives the best alert that speed will fall below 35 mph: area under the ROC curve 0.97 to 0.99, and the best calibration of any model. Alerts for the *onset* of a jam are much harder: the score is still 0.93 to 0.95, but precision stays low because such onsets are rare.
- A learned **model selector is mostly a clock** (time of day and weekend alone give almost the same score as 13 features), cannot gain more than about 1.5 to 3% even with a perfect oracle, and never beat always using ST-Mamba. **Blending** two models beats switching between them, but a fixed 80/20 blend does as well as learned weights. A learned **residual correction** helps a little overall and makes recovery worse at 30 minutes.
- The classical-model findings repeat on a second dataset (PEMS-BAY).

The limits are on the evidence page and they matter: one 13-day validation window, one training run, optimistic confidence intervals, and a sealed test block that has not been opened.

Nothing like this exists for India yet, and the public forecast service serves a model trained on synthetic data. For India the adaptive models are locked until enough hours of data exist. See [data status](/docs/data-status/) and [understanding forecasts](/docs/forecasts/).

*Sources: reports 12, 13, 14 and 18.*

## 6. The real data are thin, and collection was losing time {#data}

Five Indian cities are collected every cycle. After about four days each has 15 to 19 usable hourly pairs against 72 needed. The hours from midnight to 6 a.m. India time have no pair at all. {tag:measured}

The main reason was not the feed, which refreshes every 10 minutes. It was the laptop doing the collecting going to sleep, which stretched and broke the hourly chain. The fix is merged, and a cloud collector has been built to cover the night; see [how we collect city data](/docs/how-we-collect-city-data/). Until enough data exist the planner uses the provider's typical-day profile.

*Source: report 07. Decision [D13](/docs/decision-log/#D13).*

## 7. What is not built {#not-built}

- No live link to Ola, Uber, Rapido or Google Maps. {tag:not-built}
- No multi-app coordination protocol, and no randomised holdout of riders to measure cause and effect. {tag:not-built}
- No field pilot. Every coordination number on this site comes from a simulation we wrote. {tag:not-built}
- No measurement of how real riders respond to advice. {tag:not-built}

## What would settle it

1. **Fix the evaluation first.** One benchmark with fair baselines, reporting savings against both, and over a range of rider behaviour and of adoption.
2. **A randomised holdout** in any real pilot, so effects can be measured, not guessed.
3. **A junction test** for the signal-timing claim, starting in a simulator.
4. **More days of data**, including night hours, before anyone trusts a learned forecast for India.
5. **One run on the sealed test block** with a frozen recipe, before any forecasting number here is relied on.

:::aside
This page is a summary of a review, not legal or investment advice, and nothing here has been checked by an outside expert. Data-protection points (India's DPDP Act) are in [export and privacy](/docs/privacy/) and are not legal advice.
:::
