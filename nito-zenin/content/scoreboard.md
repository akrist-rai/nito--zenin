---
title: Scoreboard
date: Dec 22, 2026
group: Start here
order: 2
status: {tag:measured} {tag:simulated} {tag:assumed}
decisions: D03, D09, D11, D36, D37, D47, D58
---

::tldr Every headline number on one page, each with its status, its interval where one exists, and a link to the page that explains it. Coordination: big against a herd, essentially tied with softmax riders at most assumed temperatures. Detection: better than our old rule, in simulation. Forecasting: ST-Mamba best on real Los Angeles sensors. Indian data: real but thin. Nothing here comes from a real rider.

:::matrix The verdict: what the project set out to do, and where it stands
| Goal | Status | Where it stands |
|---|---|---|
| Nudge riders so total traffic falls | simulated | plausible; not shown on real roads |
| Learn signal timing from behaviour, without being told | unproven | the code fits labelled waits; it does not do this |
| Catch "everyone is avoiding route B" faster than usual methods | simulated | a faster detector wins against our old rule; not in the lab, not on real riders |
| Pick a bottleneck without sending everyone to the new best route | simulated | solved within one allocator; not across apps or over time |
| Use real data | measured | real bus speeds exist; real rider choices and junction waits do not |
:::

## Coordination {#coordination}

:::metrics | Saving of the coordinator, delay scenario, 40 seeds, 36 trips per window
9.09% | against everyone on the fastest route | simulated | /docs/route-lab/#one-run-is-one-draw | + better in 40 of 40 runs
0.18% | against softmax riders at 30 s, interval 0.13 to 0.23 | simulated | #sensitivity | = 35 of 40 runs, a tie in size
−0.05% | at 60 s, interval −0.10 to 0.00 | simulated | #sensitivity | - 15 of 40 runs: slightly worse
5.22% | at 5 s, when riders herd onto the fastest route | simulated | #sensitivity | + 40 of 40 runs
8.55% | at 120 trips per window, an overloaded junction | simulated | /docs/route-lab/ | + a stress test, not a forecast
:::

::chart baselines-by-scenario | In every scenario the herd baseline makes coordination look four to fifty times better than the softmax baseline does.

:::steps Why the first number was too good
The claim | "9.1% fewer vehicle-minutes". It reproduces: 9.09% over 40 runs, better in all 40. | simulated
The comparison | A herd: every rider in a group takes the same fastest route, so it jams by construction. | simulated
The fair baseline | Riders who choose by a softmax on travel time (temperature 30 s, assumed). The saving falls to 0.18%. | assumed
Where the gain came from | Not herding, not the allocator: splitting by capacity alone used 6,302 vehicle-minutes against 6,267 for softmax riders, slightly worse. | simulated
:::

## The sensitivity sweep {#sensitivity}

The softmax baseline has one assumed constant, the **temperature**: how many seconds of extra travel time make a rider about 2.7 times less likely to pick a route. Nobody has measured it on real riders {tag:assumed}, so the saving is shown across six values.

::chart sensitivity-delay | The saving collapses from 9.09% to about zero once the baseline stops herding.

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
Six points only | The table has six rows and does not support a trend between them. | assumed
:::

::chart sensitivity-ci | Intervals cover seed-to-seed variation only, not the scenario, the softmax form or the demand.

::chart sensitivity-lines | Only the delay scenario falls to zero; usual traffic and the clear-road scare stay positive at every temperature.

::chart sensitivity-spark | The same delay line as a sparkline.

Heavy load changes the size too: at 90 and 120 trips per window, far over capacity, the saving against softmax riders is 6.96% and 8.55%. A stress test, not a forecast. {tag:simulated}

## Detection {#detection}

:::metrics | Sudden drop in the share choosing a route, 0.40 to 0.24, binomial simulation
0% | missed by the CUSUM detector at 20 choices per window | simulated | /docs/detector/ | + 200 trials per case
34.5% | missed by the old threshold rule at 20 choices | simulated | /docs/detector/ | - 75.5% at 40 choices
7 | median windows from drop to alarm, CUSUM (old rule: 8) | simulated | /docs/detector/#results | + one window faster
10.6 | false-alarm onsets per 40,000 windows, CUSUM (old rule: 13.9) | simulated | /docs/detector/#threshold | = within block-to-block noise
:::

::chart detector-miss | The old rule cannot alert at all below 20 choices per window and misses more, not fewer, at 40.

## Forecasting, real Los Angeles sensors {#forecasting}

:::metrics | METR-LA, 207 sensors, one 13-day validation block, one training run
2.53 mph | ST-Mamba error at +15 min (3.23 at +60) | measured | /docs/model-ladder/ | + best single model at every horizon
0.135 mph | ST-Mamba's lead over the MLP, interval 0.063 to 0.202 | measured | /docs/model-ladder/#ladder | + about 4.6%
0.990 | ROC area of the risk head for "below 35 mph in 15 min" | measured | /docs/model-ladder/#alerts | + best calibrated too
0.837 | gate score from time of day alone (all 13 features: 0.839) | measured | /docs/model-ladder/#chooser | = the chooser is a clock
−0.012 mph | gain of a fixed 80/20 blend over ST-Mamba alone | measured | /docs/model-ladder/#ladder | = interval touches zero
:::

::chart mae-ci | Unpaired intervals overlap because every model shares the same 13 days; paired differences are much tighter.

## Indian data {#data}

:::metrics | Saved archive, five cities, 22 December 2026 at 00:23 IST
21 to 25 | usable hourly pairs per city | measured | /docs/how-we-collect-city-data/#pairs | - of 72 needed
72 | pairs per city before adaptive models may run | measured | /docs/how-we-collect-city-data/#pipeline | = a gate in the code
0 | pairs between 00:00 and 06:00 India time, any city | measured | /docs/how-we-collect-city-data/#day-parts | = first night frames at 00:18
:::

::chart data-pairs | Every city is about a third of the way to the gate.

## Many apps at once {#herding}

:::metrics | Two-road toy, 100 trips, 40 seeds
201.78% | extra network seconds when 8 blind apps each optimise alone | simulated | /docs/herding/ | - size is toy-specific: do not quote
0.19% | extra when they share a record of who was sent where | simulated | /docs/herding/ | + an ideal ledger
:::

:::callout claim
- No number on this page comes from a real rider, a real app or a real city's coordination.
- The intervals cover run-to-run variation, not the assumptions behind each simulation or the 13-day limit of the forecasting data.
- A number without its comparison is not a result: read each card with its label.
:::
