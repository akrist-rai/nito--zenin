---
title: Model ladder: which model for which job
date: Dec 21, 2026
group: The idea and the evidence
order: 13
status: {tag:measured}
decisions: D26, D34, D35
---

::tldr On real Los Angeles road sensors (METR-LA, one 13-day validation block, one training run), ST-Mamba is the best speed forecaster, a small MLP with a risk head gives the best and best-calibrated slow-speed alert, every model fails at the onset of a jam, a learned "chooser" between models is mostly a clock, and blending two models gains about a hundredth of a mile per hour that a fixed 80/20 weight already gets. All {tag:measured}; none of it is Indian data.

:::metrics
2.53 mph | ST-Mamba error at +15 min; 2.86 at +30, 3.23 at +60 | measured | #forecast | + lowest at every horizon
0.974 | risk head ROC area at +60 min (ST-Mamba 0.969) | measured | #alerts | + best ranker of slow speed
0.0012 | risk head calibration error at +60 min (ST-Mamba 0.0115) | measured | #alerts | + about ten times better
0.501 | best average precision for jam onset at +60 min | measured | #onset | - most onset alarms are false
1.5% | the most a perfect chooser between MLP and ST-Mamba could gain | measured | #chooser | = 3.1% among six models
:::

## The verdict as a matrix {#verdict}

:::matrix Which model wins which job, METR-LA validation block
| Job | Winner | Runner-up | Do not use for it |
|---|---|---|---|
| Speed at +15 to +60 min | measured: ST-Mamba | MLP (+0.135 mph), boosted trees close at 15 to 30 min | weekly average, ridge |
| "Below 35 mph soon" alert | measured: MLP risk head | ST-Mamba, tree classifier | persistence at +60 min |
| Calibrated alert probability | measured: MLP risk head | tree classifier | ST-Mamba's Laplace tail (under-states rare events) |
| Jam onset (50+ to below 35 mph) | measured: nobody is good | ST-Mamba and risk head, precision 0.47 to 0.50 | any overall ROC number |
| Choosing between models | measured: always ST-Mamba | a fixed 80/20 blend | an XGBoost gate (a clock) |
| Splitting riders between routes | simulated: the allocator | | any per-request classifier |
:::

## Forecast error by horizon {#forecast}

::chart mae-horizon | The lead of ST-Mamba is small at 15 to 30 minutes and grows at 60.

::chart mae-ci | Unpaired 95% intervals from 13 day-blocks. Paired, ST-Mamba beats the MLP by 0.135 mph, interval 0.063 to 0.202.

::chart regimes | The big model does not miss the minor changes: every model gets them about equally right. Its edge is in large changes, and everyone fails at onset (pers. = persistence, wkly = weekly average).

## Alerts {#alerts}

::chart roc-slow | The event is common (8.8% of readings), so every learned model ranks it well; differences are a few thousandths.

::chart calibration-ece | When the risk head says 1%, it happens about 1% of the time. ST-Mamba's probabilities under-state rare events by two to three times.

## Jam onset {#onset}

::chart onset-ap | Onsets are rare (0.7% to 2.3% of cases) and cluster in a few rush hours; overall ROC area hides that.

## Does a chooser help? {#chooser}

:::compare
### The idea: XGBoost picks the model {tag:measured}
For each window, predict whether ST-Mamba will beat the MLP and switch to it only then.

- Time of day and weekend alone score **0.837**; all 13 features **0.839**.
- Sending half the windows to ST-Mamba costs **+0.015 mph** against always using it.
- A perfect chooser would gain **1.5%** (two models) to **3.1%** (six).
+++
### What works instead {tag:measured}
Never switch a model off: blend.

- A fixed 80/20 blend: **−0.012 mph**.
- Learned weights: **−0.013 mph**, no better than the fixed blend.
- The chooser's value is saving compute, not accuracy.
:::

## The combiner ladder {#ladder}

A rung is adopted only if it beats the rung below by more than twice the seed spread with an interval that excludes zero, on two datasets. No rung has passed.

::chart combiner-ladder | Pair run, 12 horizons. Negative is better than always using ST-Mamba.

:::steps The ladder, rung by rung (V4 and V5 were run; the rest are proposed)
Single best model | ST-Mamba, 2.816 mph on the 12-horizon pair run | measured
Equal average (V4) | +0.011 mph: no gain when one model is clearly better | measured
Fixed stack (V5) | −0.012 mph, the same as a fixed blend | measured
Learned soft weights | proposed; report 14's version matched the fixed blend | not-built
Residual and risk head | proposed as a served layer | not-built
:::

With four experts (MLP, ST-Mamba, ridge, boosted trees) at three horizons, the equal average is clearly worse (+0.134 mph) and the stack again ties the fixed blend (2.857 against 2.856 mph).

:::callout warning | Limits that apply to every number here
- One validation window of 13 days, so every interval is optimistic.
- One training run per model; the training epoch was chosen on this same block.
- The sealed test block has not been opened.
- Los Angeles sensors from 2012, not Indian buses.
:::

The plots from the original evaluation are on [forecasting evidence](/docs/forecasting-evidence/).

:::callout claim
- We do not claim these models work on Indian roads. No Indian data has been used to train or test them.
- We do not claim a learned chooser helps. The measurement says it does not, beyond saving compute.
- We do not claim any jam-onset alert is reliable. Average precision is at most about one half.
:::
