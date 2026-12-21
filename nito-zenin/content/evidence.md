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

In prose, the same five labels: {tag:measured}, {tag:simulated}, {tag:assumed}, {tag:unproven}, {tag:not-built}. "Seeds 100 to 139" means 40 paired simulated runs. All simulated figures use the Route lab's network (five routes, one shared junction), 36 opted-in trips per 30 second window unless stated. Report numbers refer to files in the repository's `research/2026-12-20/` folder.

## Coordination

:::matrix Coordination: claim, status, number and scope, source
| Claim | Status | Number and scope | Where it comes from |
|---|---|---|---|
| Coordination cuts total travel time against riders who all take the fastest route | simulated | 9.09% fewer vehicle-minutes on average, better in 40 of 40 runs. Delay scenario, seeds 100 to 139. | `controllers/replay.py`; decision [D09](/docs/decision-log/#D09) |
| It still does against riders who choose by a softmax on travel time | simulated {tag:assumed} | At an assumed 30 s temperature: 0.18% in the delay scenario (better in 35 of 40 runs), 0.84% with no delay, 1.38% when riders avoid a clear road (40 of 40 each). The 0.18% sits in a flat region where the two are essentially tied: -0.05% at 60 s, 0.06% at 120 s, 0.16% at 300 s. Large (2.8% to 5.2%) only for very ETA-sensitive riders (10 s, 5 s). Full table: [what we found](/docs/scoreboard/). | `controllers/replay.py`; [D09](/docs/decision-log/#D09), [D36](/docs/decision-log/#D36); research note 22 |
| The saving over softmax riders depends on how sensitive riders are to travel time | simulated {tag:assumed} | Delay scenario, 40 seeds: +5.22%, +2.76%, +0.18%, -0.05%, +0.06%, +0.16% at 5, 10, 30, 60, 120, 300 s. Usual traffic 0.84% to 3.44% and clear-road shift 1.32% to 2.49%, positive at every temperature. No real-rider calibration of the temperature exists. | `python -m experiments.logit_sensitivity`; note 22; [D36](/docs/decision-log/#D36) |
| The saving grows when the junction is overloaded | simulated | Against softmax riders: 0.5%, 0.3%, 0.2%, 1.0%, 7.0%, 8.6% at 12, 24, 36, 60, 90, 120 trips per window. Delay scenario, seeds 100 to 139. | Re-run on the base commit for this site: `python -m controllers.replay --demand N --seeds 40 --start-seed 100` |
| Splitting by capacity gives most of the 9.09% | simulated | True against the fastest-route herd (8.42 of 9.09 points). False against softmax riders: splitting alone used 6,302 vehicle-minutes against 6,267. | Report 02; [D09](/docs/decision-log/#D09) |
| Several uncoordinated apps herd | simulated | The direction holds in two toys; the size does not carry over. Re-run in a two-road toy (note 21, 40 seeds): 2, 4 and 8 independent providers cost +1.44%, +45.01% and +201.78% more network seconds than one central allocator. An earlier toy gave +11% (8 apps; 6,747 against 6,065 vehicle-minutes). Note 21 says not to quote any of the percentages as a general figure. | Notes 09 and 21; [essay](/docs/allocator/#classifier) |
| A shared record of expected load removes most of that herding | simulated {tag:not-built} | Toy only: +0.19% at 8 providers in note 21 (earlier toy: 6,092, +0.4%). Best case: every provider sees every earlier choice instantly and all riders follow. The protocol is a proposal. | Notes 09 and 21 |
| A per-request classifier cannot split traffic | simulated | Toy: identical requests get identical advice, so the split is all-or-nothing. The same model scored 0.986 on ROC area offline and 0.004 after riders followed it (80% adoption). | Report 13 |
| A real city would see any of this | unproven | No field evidence. The literature is mixed: shared routing advice can lower average time and also push traffic onto neighbouring streets, and high adoption can reduce efficiency. | Reports 01 and 13 |
:::

## Learning from behaviour

:::matrix Learning from behaviour: claim, status, number and scope, source
| Claim | Status | Number and scope | Where it comes from |
|---|---|---|---|
| The model learns signal timing implicitly | unproven | The code fits a repeating pattern to labelled (arrival, wait) pairs on synthetic data. True cycle 85 s sits inside the 40 to 150 s search range. It failed on 87 s and on cycles above 150 s (3 of 3 runs each). | Reports 02, 06 |
| Signal timing can be learned from the Indian feed | not-built | The feed has one speed per link per hour. A signal cycle lasts 1 to 3 minutes, so it is not visible. | Reports 01, 09 |
| A real-junction test of any of this | not-built | Planned order: simulator with known plans, then a stopwatch on one junction. | Report 09 |
| A sequential (CUSUM) detector catches route avoidance better than the old threshold rule | simulated | Binomial simulation, riders independent, step change in share, 200 trials per case, threshold 8 set by false-alarm rate. 20 choices per window, 0.40 to 0.24: median delay 7 against 8 windows, missed 0% against 34.5%, false alarms 10.6 against 13.9 onsets per 40,000 windows. 40 choices: old rule misses 75.5%. 15 choices: old rule never alerts. A threshold of 7 failed out of sample. | [Detector page](/docs/detector/); `11-detector-comparison.md`; [D11](/docs/decision-log/#D11) |
| The detector works on real riders | unproven | No real choice data. The detector is merged into the code (`controllers/patterns.py`) but the Route lab still uses the old rule. | [Detector page](/docs/detector/) |
:::

## Forecasting and data

:::matrix Forecasting and data: claim, status, number and scope, source
| Claim | Status | Number and scope | Where it comes from |
|---|---|---|---|
| A deep forecaster beats "last reading carries on" | measured | METR-LA (Los Angeles, 207 sensors, 2012), validation block of 13 days, one training run: ST-Mamba 2.816 mph error against 3.850 for persistence, and 0.135 mph (4.6%) better than a small neural network on the same windows. Confidence intervals come from 13 day-blocks and are optimistic. The test block is sealed. | [Forecasting evidence](/docs/model-ladder/); repository `README.md`; report 14 |
| A model selector ("XGBoost chooses which model") improves forecasts a lot | measured | No. Perfect-oracle ceiling is about 1.5% (two models) to 3% (six models, per window and horizon). The learned gate scores 0.837 on time of day and weekend alone, 0.839 on all 13 features, and never beat always using ST-Mamba (+0.015 mph at half the windows). Replicated on PEMS-BAY for classical models (under 1%). Same caveats as above. | [Forecasting evidence](/docs/model-ladder/); report 14 |
| Learned soft combination of forecasters beats a fixed blend | measured | No. Soft weights −0.013 mph against always-ST-Mamba, a fixed 80/20 blend −0.012, both with intervals near zero. About 0.4% overall. | Report 14 |
| A learned residual correction improves the forecast | measured | Mixed. About 1.4% better overall at 15 to 30 minutes, not significant at 60, and recovery 0.75 mph worse at +30 minutes. Trained on validation weeks, so an upper bound. | Report 14 |
| Slow-speed alerts are reliable | measured | ROC area 0.97 to 0.99 for the risk head, the best of the models tested and the best calibrated, same METR-LA validation block. Jam onset: 0.93 to 0.95 but precision is low because onsets are rare (average precision 0.2 to 0.5). | [Forecasting evidence](/docs/model-ladder/); report 14 |
| Indian bus-speed forecasts are better than the provider's typical day | unproven | Adaptive models are locked. Five cities have 21 to 25 usable hourly pairs each against 72 needed (snapshot of 22 December, 00:23 IST). A small shrinkage model beat the typical profile in 11 to 15 of 12 to 16 windows, but the windows span about half the day and none from 01:00 to 10:00. | Report 07; [data status](/docs/how-we-collect-city-data/) |
| The public forecast service uses real-trained weights | not-built | It serves a model trained on synthetic data. | `README.md`; report 02 |
| The Indian archive covers the whole day | measured | No. Night hours (00:00 to 06:00 IST) have zero usable pairs in all five cities. | [Data status](/docs/how-we-collect-city-data/) |
| Planner routes reflect real bus speeds | measured | Real observed bus speeds, rolling median over the preceding hour, for covered stop pairs only. Not general traffic or car routes. | The planner; [comparing routes](/docs/route-lab/) |
| The planner's 36-trip group test shows real capacity | assumed | Every link is given an invented budget of 24 extra trips. | `nito-zenin/web/coordination.py` |
:::

## The proposed flagship design

:::matrix The proposed flagship design: claim, status, number and scope, source
| Claim | Status | Number and scope | Where it comes from |
|---|---|---|---|
| "XGBoost decides which route each rider takes" works | unproven | Replaced in the design: identical requests get identical advice, so it herds. Toy simulation, ROC area 0.986 offline fell to 0.004 after riders followed it. The allocator splits instead. | Reports 13, 18 |
| The flagship stack (expert bank, soft combiner, risk head, ETA correction, allocator, shared ledger, safety layer) | not-built | Proposed design. A combiner is adopted only if it beats the previous step by more than twice the seed spread with an interval excluding zero on both datasets. Only the allocator exists. | [Proposed architecture](/docs/program-map/); report 18 |
| Vehicle class and road slope improve forecasts | unproven | No forecasting evidence found. The Indian feed has bus speed only. | Report 18 |
| Seeded per-rider assignment, damping, share floor and a herding index | not-built | Written and tested in `controllers/splitting.py`. Not used by the allocator endpoint. No result from them yet. | Plan 19 |
:::

## Integration and privacy

:::matrix Integration and privacy: claim, status, number and scope, source
| Claim | Status | Number and scope | Where it comes from |
|---|---|---|---|
| Live integration with ride-hailing or navigation apps | not-built | None exists. | Repository `README.md` |
| Riders opt in and only aggregate counts are used | assumed | Design intent. The current code takes counts per route and stores no rider identifiers, but there is no pilot and no audit. India's DPDP Act points are not legal advice. | `nito-zenin/web/coordination.py`; [privacy](/docs/privacy/) |
| Randomised holdout to measure cause and effect | not-built | Proposed. Needed because advice changes the outcomes it predicts. | Reports 06, 13 |
:::

:::callout pointer | Reproduce it
Run the replay yourself: `python -m controllers.replay --start-seed 100 --seeds 40`. It prints the means and the win counts for both baselines in each scenario. Add `--demand 90` for heavier load.
:::

## When this table changes

Rows move from {tag:unproven} to {tag:measured} or {tag:simulated} only when a test with a stated protocol has been run. The next ones to move: a run on the sealed test block (forecasting rows), a real-rider or calibrated-simulator test (detector and coordination rows), and the splitting experiments in plan 19. Every change is recorded in the [decision log](/docs/decision-log/).
