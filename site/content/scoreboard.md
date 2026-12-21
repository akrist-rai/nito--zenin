---
title: Scoreboard
date: Dec 21, 2026
group: Start here
order: 2
status: {tag:measured} {tag:simulated} {tag:assumed}
decisions: D36, D37, D11, D47, D50
---

::tldr Every headline number on one page, each with its status, its interval where one exists, and a link to where it comes from. Coordination: big against a herd, a tie against softmax riders at most assumed temperatures. Detection: better than our old rule in simulation. Forecasting: ST-Mamba best on real Los Angeles sensors. Indian data: real but thin. Nothing here comes from a real rider.

## Coordination {#coordination}

:::metrics | Saving of the coordinator, delay scenario, 40 seeds, 36 trips per window
9.09% | against everyone on the fastest route | simulated | /docs/findings/#baseline | + better in 40 of 40 runs
0.18% | against softmax riders at 30 s, interval 0.13 to 0.23 | simulated | #sensitivity | = 35 of 40 runs, a tie in size
−0.05% | at 60 s, interval −0.10 to 0.00 | simulated | #sensitivity | - 15 of 40 runs: slightly worse
5.22% | at 5 s, when riders herd onto the fastest route | simulated | #sensitivity | + 40 of 40 runs
8.55% | at 120 trips per window, an overloaded junction | simulated | /docs/route-lab/ | + a stress test, not a forecast
:::

::chart baselines-by-scenario | In every scenario the herd baseline makes coordination look four to fifty times better than the softmax baseline does.

## The sensitivity chart {#sensitivity}

The softmax baseline has one assumed constant, the **temperature**: how many seconds of extra travel time make a rider about 2.7 times less likely to pick a route. Nobody has measured it on real riders. {tag:assumed} So the saving is shown across six values.

::chart sensitivity-ci | Intervals cover seed-to-seed variation only, not the scenario, the softmax form or the demand.

::chart sensitivity-lines | Only the delay scenario falls to zero; usual traffic and the clear-road scare stay positive at every temperature.

::chart sensitivity-spark | The same delay line as a sparkline.

## Detection {#detection}

:::metrics | Sudden drop in the share choosing a route, 0.40 to 0.24, binomial simulation
0% | missed by the CUSUM detector at 20 choices per window | simulated | /docs/detector/ | + 200 trials per case
34.5% | missed by the old threshold rule at 20 choices | simulated | /docs/detector/ | - 75.5% at 40 choices
7 | median windows from drop to alarm, CUSUM (old rule: 8) | simulated | /docs/detector/ | + one window faster
10.6 | false-alarm onsets per 40,000 windows, CUSUM (old rule: 13.9) | simulated | /docs/detector/ | = within block-to-block noise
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

:::metrics | Saved archive, five cities, 21 December 2026 at 14:40 IST
16 to 20 | usable hourly pairs per city | measured | /docs/data-status/ | - of 72 needed
72 | pairs per city before adaptive models may run | measured | /docs/data-status/ | = a gate in the code
0 | pairs between 00:00 and 06:00 India time, any city | measured | /docs/data-status/#day-parts | - night never seen
:::

::chart data-pairs | Every city is about a quarter of the way to the gate.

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
