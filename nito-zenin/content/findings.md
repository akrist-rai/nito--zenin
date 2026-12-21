---
title: What we found
date: Dec 21, 2026
description: An independent review of the project on 20 December 2026 found that the engineering is careful but the headline claims run ahead of the evidence. Here is the verdict in plain language, with the numbers and where each one comes from.
group: Start here
order: 1
---

## The verdict

The idea is sound and the code is carefully written. The **claims were ahead of the evidence**. Three of the five things the project set out to do are either only simulated or not shown at all, and the biggest source of improvement is not where the effort had been going.

| What the project set out to do | Where it stands |
|---|---|
| Nudge riders so total traffic falls | Plausible, {tag:simulated}, not shown on real roads |
| Learn signal timing from behaviour, without being told | {tag:unproven}: the code does not do this |
| Catch "everyone is avoiding route B" faster than usual methods | Partly done, and the detector is being replaced |
| Pick a bottleneck without sending everyone to the new best route | Partly: solved within one call, not across apps or across time |
| Use real data | Real bus-speed data exist. Real data on rider choices and junction waits do not |

The review was carried out by several read-only agents that checked the code, ran experiments and read the literature. Their reports are kept in the repository's `research/2026-12-20/` folder, which is not part of this site. Each section below names the report it comes from. The sections of the reports are written in more technical language than this page.

## 1. The headline saving depends on who you compare with {#baseline}

The project first reported that coordination used **9.1% fewer vehicle-minutes**. That number is real: we re-ran it and it reproduces, 9.09% over 40 simulated runs, better in all 40. {tag:simulated}

The comparison is with riders who all take whichever route looks fastest at the moment. In the simulation the whole group is sent down one route together, by construction. That is a herd. Real riders do not all pick the same route at the same instant, because their estimates differ and they have habits.

So we added a second baseline. In it, every rider independently chooses a route with a probability that falls as the route gets slower (a "softmax" on travel time, with a temperature of 30 seconds). Against that baseline the saving is:

| Scenario (simulated, seeds 100 to 139, 36 trips per window) | Against the fastest-route herd | Against softmax riders |
|---|---|---|
| Route B gets a 90 second delay | 9.09% (40 of 40 runs) | 0.18% (35 of 40 runs) |
| Usual traffic | 8.36% | 0.84% (40 of 40) |
| Riders avoid a clear road | 5.93% | 1.38% (40 of 40) |

Most of the gain was not the allocator. It was **not herding**. Splitting riders by capacity alone, without any other part of the system, is slightly *worse* than the softmax riders in the delay scenario (6,302 against 6,267 vehicle-minutes on average).

Two cautions. The 30 second temperature is {tag:assumed}: no one has measured real riders, and we have not run a sensitivity sweep over it. And the saving is **not constant**: when the simulated junction is badly overloaded (90 and 120 trips per 30 seconds, well beyond what the routes can carry), the saving against softmax riders rises to 7.0% and 8.6% in the delay scenario. {tag:simulated} That is a real pattern in the simulation, but the overloaded case is a stress test, not a forecast.

*Sources: report 02 (project standing), report 06 (AI system design), report 09 (redesign proposals), `controllers/replay.py`. Decisions [D03](/docs/decision-log/#D03) and [D09](/docs/decision-log/#D09).*

## 2. Learning traffic-signal timing is not shown {#signals}

The original pitch was that the model could work out traffic-light timing from how people behave, without being told. The review found the code does something narrower. It takes pairs of (arrival time, extra seconds waited), which is the answer, and fits a repeating pattern to them. It tries cycle lengths from 40 to 150 seconds in steps of 5. In the test data, the true cycle is 85 seconds, which is inside that range. When the true cycle was 87 seconds, or longer than 150, it failed in every run we tried (3 of 3 each). {tag:simulated}

The Indian data cannot test the claim either. The bus feed reports one speed per road link per hour, and a signal cycle lasts one to three minutes. {tag:measured}

So "learns signal timing implicitly" is {tag:unproven}. A fair test would use a traffic simulator with known signal plans first, then a stopwatch on a real junction, about two hours of fieldwork.

*Sources: reports 02, 06, 09. Decision [D18](/docs/decision-log/#D18).*

## 3. Catching sudden avoidance {#detector}

The coordinator watches what share of independent riders choose a given route. If that share drops sharply, something may be wrong with the route, and the coordinator can steer other riders away before slow speed reports arrive.

The monitor in the code is a simple fixed rule. The review found it works for very large drops, can miss moderate ones, and goes blind when few choices arrive in each time window. We are replacing it with a sequential detector (a cumulative-sum test, CUSUM) whose false-alarm rate is stated up front. Its results are still being settled, so **this site gives no detection-speed, miss or false-alarm figures yet**. They will be added when the comparison is final.

What we can say now: acting on a warning when the road was actually clear made total travel time slightly worse in simulation. The warning cannot tell a real problem from a change of mind.

*Source: report 06. Detector comparison: pending.*

## 4. Many apps at once can herd {#herding}

In reality there is not one coordinator. There are several apps, each advising its own riders without seeing the others' advice. In a toy test on a seven-link network, 8 apps that each ran an optimal allocator on their own riders used **11% more vehicle-minutes** than one central allocator (6,747 against 6,065). A shared record of expected load per route, with each app drawing riders at random from it, recovered almost all of that (6,092, within 0.4%). {tag:simulated}

This is the most realistic version of the problem, and it is a design we have not built. See the [proposed architecture](/docs/architecture/). The toy shows the failure mode and the fix's direction, not how big either is in a real city.

*Sources: reports 06 and 09.*

## 5. Forecasting: real results, on another city's data {#forecasting}

The forecasting work has real-data evidence, but it is on Los Angeles, not India.

- On the METR-LA sensor data (207 sensors, 2012), a state-space model called ST-Mamba reached a validation error of **2.816 mph**, against 3.850 mph for "assume the last reading carries on". {tag:measured} It is one training run, validated on one 13-day window. The final test block has not been opened.
- A "model selector" that chooses between forecasters could improve accuracy by at most about 1.5 to 3%, even with a perfect oracle, and the learned selector never beat always using ST-Mamba. {tag:measured}
- Alerts for "speed will be below 35 mph" work well on that data: a dedicated risk head scores between 0.97 and 0.99 on the area under the ROC curve (a score of 1 is perfect, 0.5 is a coin flip), depending on how far ahead it looks. {tag:measured} Alerts for the *onset* of a jam, when speed is still high, are much harder: the same kind of score is 0.93 to 0.95 but precision stays low because such onsets are rare.

Nothing like this exists for India yet, and the public forecast service serves a model trained on synthetic data. For India the adaptive models are locked until enough hours of data exist. See [data status](/docs/data-status/) and [understanding forecasts](/docs/forecasts/).

*Sources: reports 12, 13 and 14, which this site summarises only for the validation block.*

## 6. The real data are thin, and collection was losing time {#data}

Five Indian cities are collected every cycle. After about four days each has 15 to 19 usable hourly pairs against 72 needed. The hours from midnight to 6 a.m. India time have no pair at all. {tag:measured}

The main reason was not the feed, which refreshes every 10 minutes. It was the laptop doing the collecting going to sleep, which stretched and broke the hourly chain. A fix is on a review branch. Until enough data exist the planner uses the provider's typical-day profile.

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

:::aside
This page is a summary of a review, not legal or investment advice, and nothing here has been checked by an outside expert. Data-protection points (India's DPDP Act) are in [export and privacy](/docs/privacy/) and are not legal advice.
:::
