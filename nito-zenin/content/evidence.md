---
title: Evidence: every claim, its status and its scope
date: Dec 22, 2026
group: Evidence
order: 14
status: {tag:measured} {tag:simulated} {tag:unproven} {tag:not-built}
decisions: D03, D09, D35, D36
---

::tldr A claims ledger: one row per thing the project says or hopes, with its status, the number and its scope, and the source. Coordination rows are {tag:simulated}, forecasting rows are {tag:measured} on Los Angeles data, the learning claim is {tag:unproven}, inputs we chose are {tag:assumed}, and every integration is {tag:not-built}.

:::metrics
2.816 mph | ST-Mamba validation error on real Los Angeles sensors | measured | #forecasting-and-data | + beats persistence (3.84)
9.09% | against a herd; 0.18% against softmax riders at 30 s | simulated | #coordination | = essentially tied from 30 s on
34.5% | of drops missed by the old rule; the new detector missed 0% | simulated | #learning-from-behaviour | + simulation only
0 | apps, pilots or holdouts | not-built | #integration-and-privacy |
:::

## The claims at a glance {#glance}

::chart sensitivity-delay | The single most important row of the ledger as a picture: the saving depends on the baseline and on an assumed temperature.

:::matrix How the status words map to evidence, strongest first
| Status | Means | Example |
|---|---|---|
| measured | a number taken from real data | ST-Mamba error on METR-LA |
| simulated | from a simulation we wrote: how a method behaves, not how a city behaves | the 9.09% |
| assumed | an input we chose | the 30 s temperature |
| unproven | claimed, with no valid test yet | learning signal timing |
| not-built | does not exist | any app integration |
:::

:::matrix Reading conventions
| Term | Meaning |
|---|---|
| Tags | {tag:measured} {tag:simulated} {tag:assumed} {tag:unproven} {tag:not-built} |
| Seeds 100 to 139 | 40 paired simulated runs |
| Simulated figures | the Route lab network (five routes, one junction), 36 trips per 30 s window unless stated |
| Report N, note N | files in the repository's `research/2026-12-20/` folder |
:::

## Coordination

:::matrix Coordination: claim, status, number and scope, source
| Claim | Status | Number and scope | Where it comes from |
|---|---|---|---|
| Coordination cuts total travel time against riders who all take the fastest route | simulated | 9.09% fewer vehicle-minutes on average, better in 40 of 40 runs. Delay scenario, seeds 100 to 139. | `controllers/replay.py`; decision [D09](/docs/decision-log/#D09) |
| It still does against riders who choose by a softmax on travel time | simulated {tag:assumed} | 0.18% at an assumed 30 s (35 of 40 runs); 0.84% usual traffic, 1.38% clear-road scare (40 of 40). Essentially tied from 30 s to 300 s (-0.05% at 60 s); 2.8% to 5.2% only at 10 s and 5 s. [Sweep](/docs/scoreboard/) | `controllers/replay.py`; [D09](/docs/decision-log/#D09), [D36](/docs/decision-log/#D36); note 22 |
| The saving over softmax riders depends on how sensitive riders are to travel time | simulated {tag:assumed} | Delay scenario: +5.22%, +2.76%, +0.18%, -0.05%, +0.06%, +0.16% at 5, 10, 30, 60, 120, 300 s. Other scenarios positive throughout. No real-rider calibration. | `python -m experiments.logit_sensitivity`; note 22; [D36](/docs/decision-log/#D36) |
| The saving grows when the junction is overloaded | simulated | Against softmax riders: 0.5%, 0.3%, 0.2%, 1.0%, 7.0%, 8.6% at 12 to 120 trips per window: a stress test. | `python -m controllers.replay --demand N --seeds 40 --start-seed 100` |
| Splitting by capacity gives most of the 9.09% | simulated | True against the herd (8.42 of 9.09 points); false against softmax riders (6,302 vs 6,267 vehicle-minutes). | Report 02; [D09](/docs/decision-log/#D09) |
| Several uncoordinated apps herd | simulated | Two-road toy, 40 seeds: 2, 4, 8 providers cost +1.44%, +45.01%, +201.78% network seconds; an earlier toy gave +11%. Direction only, not a general figure. | Notes 09, 21; [allocator](/docs/allocator/#classifier) |
| A shared record of expected load removes most of that herding | simulated {tag:not-built} | Toy, best case (instant sharing, all riders follow): +0.19% at 8 providers. A proposal. | Notes 09, 21 |
| A per-request classifier cannot split traffic | simulated | Identical requests get identical advice. ROC area 0.986 offline, 0.004 once 80% follow it. | Report 13 |
| A real city would see any of this | unproven | No field evidence; the literature is mixed. | Reports 01, 13 |
:::

## Learning from behaviour

:::matrix Learning from behaviour: claim, status, number and scope, source
| Claim | Status | Number and scope | Where it comes from |
|---|---|---|---|
| The model learns signal timing implicitly | unproven | Fits labelled (arrival, wait) pairs on synthetic data; the true 85 s cycle sits inside its 40 to 150 s search range. Failed at 87 s and above 150 s (3 of 3). | Reports 02, 06 |
| Signal timing can be learned from the Indian feed | not-built | One speed per link per hour; a 1 to 3 minute cycle is invisible. | Reports 01, 09 |
| A real-junction test of any of this | not-built | Planned: simulator with known plans, then one junction. | Report 09 |
| A sequential (CUSUM) detector catches route avoidance better than the old threshold rule | simulated | 20 choices, 0.40 to 0.24: delay 7 vs 8 windows, missed 0% vs 34.5%, false alarms 10.6 vs 13.9 per 40,000 windows. Old rule misses 75.5% at 40 choices, never alerts at 15. Threshold 8 by false-alarm rate; 7 failed out of sample. | [Detector](/docs/detector/); note 11; [D11](/docs/decision-log/#D11) |
| The detector works on real riders | unproven | No real choice data; the Route lab still runs the old rule. | [Detector](/docs/detector/) |
:::

## Forecasting and data

:::matrix Forecasting and data: claim, status, number and scope, source
| Claim | Status | Number and scope | Where it comes from |
|---|---|---|---|
| A deep forecaster beats "last reading carries on" | measured | METR-LA, 13-day validation block, one run: ST-Mamba 2.816 vs 3.850 mph; 0.135 mph better than the MLP. Intervals optimistic; test block sealed. | [Model ladder](/docs/model-ladder/); report 14 |
| A model selector ("XGBoost chooses which model") improves forecasts a lot | measured | No. Oracle ceiling 1.5% (two models) to 3% (six). Gate 0.837 on time of day alone, 0.839 on all 13 features; never beat always-ST-Mamba. Same on PEMS-BAY. | [Model ladder](/docs/model-ladder/#chooser); report 14 |
| Learned soft combination of forecasters beats a fixed blend | measured | No: -0.013 (soft) vs -0.012 mph (fixed 80/20), intervals near zero. | Report 14 |
| A learned residual correction improves the forecast | measured | Mixed: about 1.4% better at 15 to 30 min; recovery 0.75 mph worse at +30. Upper bound. | Report 14 |
| Slow-speed alerts are reliable | measured | Risk head ROC area 0.97 to 0.99, best calibrated. Jam onset 0.93 to 0.95, average precision only 0.2 to 0.5. | [Model ladder](/docs/model-ladder/#curves); report 14 |
| Indian bus-speed forecasts are better than the provider's typical day | unproven | Locked: 21 to 25 of 72 pairs per city (22 December, 00:23 IST). A shrinkage model won 11 to 15 of 12 to 16 windows, none from 01:00 to 10:00. | Report 07; [data](/docs/how-we-collect-city-data/) |
| The public forecast service uses real-trained weights | not-built | It serves a synthetic-data model. | `README.md`; report 02 |
| The Indian archive covers the whole day | measured | No: zero night pairs (00:00 to 06:00 IST) in all five cities; first night frames on 22 December. | [Data](/docs/how-we-collect-city-data/#day-parts) |
| Planner routes reflect real bus speeds | measured | Observed bus speeds, rolling hour median, covered stop pairs only; not car traffic. | [Planner](/docs/route-lab/) |
| The planner's 36-trip group test shows real capacity | assumed | Invented budget of 24 extra trips per link. | `nito-zenin/web/coordination.py` |
:::

## The proposed flagship design

:::matrix The proposed flagship design: claim, status, number and scope, source
| Claim | Status | Number and scope | Where it comes from |
|---|---|---|---|
| "XGBoost decides which route each rider takes" works | unproven | Replaced: it herds (0.986 offline, 0.004 once followed). The allocator splits instead. | Reports 13, 18 |
| The flagship stack (expert bank, soft combiner, risk head, ETA correction, allocator, shared ledger, safety layer) | not-built | Proposed; a combiner is adopted only if it beats the step below by more than twice the seed spread on both datasets. Only the allocator exists. | [Program map](/docs/program-map/#proposed); report 18 |
| Vehicle class and road slope improve forecasts | unproven | No evidence; the Indian feed has bus speed only. | Report 18 |
| Seeded per-rider assignment, damping, share floor and a herding index | not-built | Tested in `controllers/splitting.py`; not used by the endpoint; no result yet. | Plan 19 |
:::

## Integration and privacy

:::matrix Integration and privacy: claim, status, number and scope, source
| Claim | Status | Number and scope | Where it comes from |
|---|---|---|---|
| Live integration with ride-hailing or navigation apps | not-built | None exists. | Repository `README.md` |
| Riders opt in and only aggregate counts are used | assumed | Design intent; the code stores no rider identifiers, but there is no pilot or audit. Not legal advice. | `nito-zenin/web/coordination.py`; [privacy](/docs/privacy/) |
| Randomised holdout to measure cause and effect | not-built | Proposed: advice changes the outcomes it predicts. | Reports 06, 13 |
:::

:::callout pointer | Reproduce it
`python -m controllers.replay --start-seed 100 --seeds 40` prints means and win counts for both baselines; add `--demand 90` for heavy load.
:::

## When this table changes

:::steps A row moves from {tag:unproven} only after a test with a stated protocol
Sealed test block | moves the forecasting rows | not-built
Real riders or a calibrated simulator | moves the detector and coordination rows | not-built
Splitting experiments, plan 19 | move the splitting rows | not-built
:::

Every change goes in the [engineering journal](/docs/decision-log/).
