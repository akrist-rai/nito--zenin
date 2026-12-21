---
title: What we found
date: Dec 21, 2026
group: Start here
order: 3
status: {tag:measured} {tag:simulated} {tag:unproven}
decisions: D03, D09, D26, D36
---

::tldr An independent review on 20 December 2026 found careful engineering and claims that ran ahead of the evidence. Coordination saves 9.09% against a herd and is essentially tied with riders who choose for themselves at most assumed sensitivities. Learning signal timing is not shown. A better detector exists in simulation. Forecasting results are real but on Los Angeles data. The Indian data are real and thin. No app is connected.

:::metrics
9.09% | saved against everyone on the fastest route | simulated | #baseline | + 40 of 40 runs
0.18% | saved against softmax riders at an assumed 30 s | simulated | #baseline | = 35 of 40 runs: essentially tied
0% | of sudden drops missed by the new detector (old rule 34.5%) | simulated | #detector | + not in the lab yet
2.53 mph | best forecast error at +15 min, real Los Angeles sensors | measured | #forecasting | + ST-Mamba
16 to 20 | usable hourly pairs per Indian city, of 72 | measured | #data | - no night pairs
:::

## The verdict {#verdict}

:::matrix What the project set out to do, and where it stands
| Goal | Status | Where it stands |
|---|---|---|
| Nudge riders so total traffic falls | simulated | plausible; not shown on real roads |
| Learn signal timing from behaviour, without being told | unproven | the code fits labelled waits; it does not do this |
| Catch "everyone is avoiding route B" faster than usual methods | simulated | a faster detector wins against our old rule; not in the lab, not on real riders |
| Pick a bottleneck without sending everyone to the new best route | simulated | solved within one call; not across apps or over time |
| Use real data | measured | real bus speeds exist; real rider choices and junction waits do not |
:::

The review was done by read-only agents that checked the code, ran experiments and read the literature. Their reports sit in the repository's `research/2026-12-20/` folder, not on this site; each section below names its source.

## 1. The headline saving depends on who you compare with {#baseline}

The first reported number was "9.1% fewer vehicle-minutes". It reproduces: **9.09%** over 40 runs, better in all 40. {tag:simulated} But the comparison is a herd: every rider in a group takes the same fastest route.

::chart baselines-by-scenario | Same coordinator, same runs. Against riders who choose by a softmax on travel time, the bars shrink by four to fifty times.

| Scenario (seeds 100 to 139, 36 trips per window) | Against the fastest-route herd | Against softmax riders |
|---|---|---|
| Route B gets a 90 second delay | 9.09% (40 of 40 runs) | 0.18% (35 of 40 runs) |
| Usual traffic | 8.36% | 0.84% (40 of 40) |
| Riders avoid a clear road | 5.93% | 1.38% (40 of 40) |

Most of the gain was **not herding**, not the allocator: splitting by capacity alone used 6,302 vehicle-minutes against 6,267 for softmax riders in the delay scenario, slightly *worse*.

### The sweep over rider sensitivity {#sweep}

The softmax temperature is {tag:assumed}. Six values:

::chart sensitivity-delay | Drawn from the table below.

| Temperature (seconds) | Delay scenario | Usual traffic | Riders avoid a clear road |
|---:|---|---|---|
| 5 (riders nearly all take the fastest route) | 5.22% (40 of 40 runs better) | 3.44% | 2.49% |
| 10 | 2.76% (40 of 40) | 1.79% | 1.32% |
| **30 (the value used elsewhere)** | **0.18% (35 of 40)** | 0.84% | 1.38% |
| 60 | **-0.05% (15 of 40)** | 0.87% | 1.84% |
| 120 | 0.06% (24 of 40) | 1.04% | 2.34% |
| 300 (riders barely react to travel time) | 0.16% (32 of 40) | 1.13% | 2.49% |

:::steps How to read it
Sharp riders herd | The saving is large only if riders are very sensitive to travel-time differences (5 s, 10 s). | simulated
Then a tie | From 30 s to 300 s in the delay scenario coordination and softmax riders are essentially tied: −0.05% to +0.18%. | simulated
Other scenarios stay positive | Usual traffic and the clear-road scare are positive at every temperature. | simulated
Six points only | The table does not support a trend between its rows. | assumed
:::

Heavy load changes the size too: at 90 and 120 trips per window, far over capacity, the saving against softmax riders is 6.96% and 8.55%. A stress test, not a forecast. {tag:simulated}

*Sources: reports 02, 06 and 09; note 22; `controllers/replay.py`. Decisions [D03](/docs/decision-log/#D03), [D09](/docs/decision-log/#D09).*

## 2. Learning traffic-signal timing is not shown {#signals}

:::compare
### The pitch {tag:unproven}
The model works out when lights turn green and red from how people behave, without being told.
+++
### The code {tag:simulated}
Given (arrival time, extra seconds waited) pairs, which is the answer, it fits a repeating cycle, trying 40 to 150 s in steps of 5. True cycle 85 s: found. 87 s or above 150 s: failed in 3 of 3 runs each.
:::

The Indian feed cannot test it either: one speed per link per hour, while a cycle lasts one to three minutes. {tag:measured} A fair test: a simulator with known signal plans, then a stopwatch on one junction. See the [big picture](/docs/big-picture/#learning).

## 3. Catching sudden avoidance {#detector}

::chart detector-miss | At 20 choices per window the old rule missed 34.5% of drops; the CUSUM detector missed 0% with a median delay of 7 windows against 8.

False alarms at 20 choices: 10.6 against 13.9 onsets per block of 40,000 windows, within block-to-block noise. A threshold of 7 failed out of sample; 8 is used. The Route lab still runs the old rule. {tag:simulated} Details: [detector page](/docs/detector/).

## 4. Many apps at once can herd {#herding}

::chart herding-fast-trips | Blind apps pile riders onto the fast road; an ideal shared ledger keeps them near the central split.

The direction held on two toys; the size did not (+1.44% to +201.78%), so do not quote it. A design we have not built. See [herding](/docs/herding/).

## 5. Forecasting: real results, another city's data {#forecasting}

::chart mae-horizon | METR-LA, 207 sensors, 2012, one 13-day validation window, one training run.

ST-Mamba is the best single model (2.816 mph against 3.850 for persistence; 3.84 in the harness's own definition). The risk head gives the best slow-speed alert (ROC area 0.97 to 0.99) and the best calibration. A learned model chooser is mostly a clock and never beat always using ST-Mamba. Repeats on PEMS-BAY for the classical models. {tag:measured} Full ladder: [model ladder](/docs/model-ladder/).

## 6. The real data are thin {#data}

::chart data-pairs | Every city is far from the 72-pair gate, and no city has a pair between midnight and 6 a.m. India time.

The laptop collecting the data slept, then a DNS outage stopped it from about 09:55 to 14:35 IST on 21 December; a cloud collector has run only when started by hand. See [data status](/docs/data-status/). {tag:measured}

## 7. What is not built {#not-built}

:::matrix Missing pieces
| Piece | Status |
|---|---|
| Live link to Ola, Uber, Rapido or Google Maps | not-built |
| Multi-app coordination protocol | not-built |
| Randomised holdout of riders | not-built |
| Field pilot | not-built |
| Measurement of how real riders respond to advice | not-built |
:::

## What would settle it {#settle}

:::steps
Fix the evaluation | One benchmark, both baselines, a range of rider behaviour and adoption.
Randomised holdout | In any real pilot, so effects are measured, not guessed.
Junction test | For the signal-timing claim, simulator first.
More data | Including night hours, before trusting an Indian forecast.
Sealed test block | One frozen run before relying on any forecasting number.
:::

:::callout warning | Not advice
This page summarises a review. It is not legal or investment advice and no outside expert has checked it. Data-protection points are in [export and privacy](/docs/privacy/).
:::
