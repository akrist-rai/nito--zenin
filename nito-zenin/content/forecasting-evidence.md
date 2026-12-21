---
title: Forecasting evidence on real traffic
date: Dec 21, 2026
group: The idea and the evidence
order: 14
status: {tag:measured}
decisions: D26, D34
---

::tldr What was measured when the project's forecasting models were scored on real Los Angeles sensor data: ST-Mamba is the best single model, the risk head gives the best alert, a model "chooser" is mostly a clock, and blending beats switching only by a hair. Real data, {tag:measured}, but not India, one 13-day window and one training run. The same numbers as charts are on the [model ladder](/docs/model-ladder/); this page keeps the original plots.

:::metrics
2.816 mph | ST-Mamba validation error, all 12 horizons | measured | #which-model-forecasts-speed-best | + persistence 3.84
0.135 mph | ST-Mamba's paired lead over the MLP | measured | #which-model-forecasts-speed-best | + about 4.6%
0.837 | chooser score from time of day alone (all 13 features: 0.839) | measured | #does-a-model-chooser-help | = a clock
+0.75 | mph worse recovery at +30 min with the learned corrector | measured | #correcting-the-forecast | - a regression
:::

## The short version, and the limits first

:::steps Limits, before any number
13 calendar days | one validation window, so intervals are optimistic | measured
One training run | per model; epoch chosen on this same block | measured
Sealed test block | never opened | not-built
Not India | Los Angeles, 2012, freeway sensors | measured
:::

{tag:measured} These results come from real road sensors: METR-LA, 207 sensors in Los Angeles, March to June 2012. They are **not** Indian data and **not** bus speeds. Read every number with these limits:

- One validation window of **13 calendar days**. All confidence intervals come from only 13 day-blocks, so they are optimistic: treat each as a lower bound on the real uncertainty.
- **One training run (seed)** for each of the project's models.
- The models' training epoch was chosen on the same block that is scored, which favours them a little over the plain baselines, which never saw it.
- The **sealed test block was never opened**. Nothing here is a test-set result.
- Stackers and correctors were trained on validation data, so their gains are upper bounds (see "Correcting the forecast").

What the data say, in one line each:

1. **ST-Mamba is the best single model**, by a modest margin over a small neural network.
2. **A dedicated "risk head" gives the best alert** that speed will fall below 35 mph, and the best-calibrated probability.
3. **A model that chooses which forecaster to use is mostly a clock**, and cannot gain more than about 1.5 to 3%.
4. **Blending two models beats switching between them**, but a fixed blend does as well as learned weights.
5. **A learned correction on top** helps a little overall and makes recovery worse at 30 minutes.

## Which model forecasts speed best

Mean absolute error in mph (lower is better), validation block, 95% interval from 13 day-blocks in brackets:

| Model | +15 min | +30 min | +60 min | All 12 horizons |
|---|---|---|---|---|
| Persistence ("speed stays as it is now") | 3.21 [2.79, 3.63] | 3.81 [3.13, 4.40] | 4.79 [3.90, 5.71] | 3.84 |
| Weekly historical average | 4.37 | 4.37 | 4.36 | 4.37 |
| Ridge regression on recent readings | 3.22 | 3.66 | 4.04 | 3.58 |
| Boosted trees on recent readings | 2.74 | 3.11 | 3.52 | not fitted |
| Directed MLP (small neural network) | 2.59 | 2.96 | 3.51 | 2.95 |
| MLP with a risk head | 2.59 | 2.94 | 3.48 | 2.94 |
| **ST-Mamba** | **2.53** [2.21, 2.87] | **2.86** [2.41, 3.24] | **3.23** [2.76, 3.66] | **2.816** [2.43, 3.16] |

The project's README quotes 3.850 mph for persistence; this evaluation defines persistence slightly differently and gets 3.84. The intervals overlap because the days are shared by all models. Comparing models on the same windows (a paired comparison) is much tighter: ST-Mamba is better than the MLP by 0.135 mph, about 4.6%, with an interval of 0.07 to 0.20. The lead is small at 15 to 30 minutes and grows at 60. A plain boosted-tree model is a strong control: it is within 0.2 mph of the MLP at 15 to 30 minutes.

::chart mae-horizon | The table above as lines (four of the seven models).

::image /figures/metrla_c_mae_rmse_horizon.png | Line chart of forecast error against how far ahead the forecast looks, for persistence, historical average, ridge, boosted trees, the MLP and ST-Mamba. ST-Mamba has the lowest error at every horizon. | Forecast error by horizon on the real METR-LA validation block. Source: report 14.

### Where it wins and where it does not

Most changes are small. When the real change in speed over the horizon is under 5 mph (80% of all targets), persistence (1.56 mph at +30 min), the MLP (1.52) and ST-Mamba (1.62) are about equally good. ST-Mamba's advantage is made when speed changes a lot. Where it matters most, **every model fails at the start of a jam**: the error is 24 to 30 mph in the case where speed falls from 50 or more to below 35. The historical average does best there, though that comparison is defined by the outcome and flatters cautious predictors.

::chart regimes | Four regimes from the original bar chart, each on its own scale. pers. = persistence, wkly = weekly average.

::image /figures/metrla_c_regimes.png | Bar chart of forecast error at plus 30 minutes in regimes: free flow, mid speed, congested, onset, recovery, and small, medium and large changes. | Forecast error by traffic regime at +30 minutes. Onset and recovery are defined by the outcome, so they describe errors and do not show a deployable test.

## Which model gives the best alert

The alert is: will speed fall below 35 mph? The event is common (8.8% of readings), so this is an easy task: every learned model scores 0.96 or more on the area under the ROC curve (1 is perfect, 0.5 a coin flip).

| Model | +15 min | +30 min | +60 min |
|---|---|---|---|
| Persistence | 0.972 | 0.946 | 0.898 |
| Boosted-tree classifier on recent readings | 0.985 | 0.975 | 0.962 |
| Directed MLP | 0.988 | 0.979 | 0.966 |
| **MLP risk head** | **0.990** | **0.983** | **0.974** |
| ST-Mamba | 0.988 | 0.980 | 0.969 |

The risk head is at least as good as ST-Mamba at ranking, and **the best calibrated**: when it says 1%, the event happens about 1% of the time. ST-Mamba's probabilities under-state rare events by two to three times in the 0.5 to 2% range. The risk head also runs about 70 times faster. A tree classifier on recent readings is already close, so it stays as a control.

The hard case is the **onset** of a jam, speed falling from 50 or more to below 35. The ROC area is 0.95 for the risk head and 0.93 for ST-Mamba, but onsets are rare (0.7 to 2.3% of cases) and cluster in a handful of rush-hour episodes. Average precision is only 0.2 to 0.5 for any model: most alarms at useful recall are false.

::chart roc-slow | The ROC table as lines.

::image /figures/metrla_a_roc_pr_all.png | Three ROC curves and three precision-recall curves for the slow-speed alert at 15, 30 and 60 minutes ahead, for each model. The learned models are close together and well above persistence and historical average. | ROC and precision-recall curves for the slow-speed alert, all sensor readings. Differences among the top learned models are small and their intervals overlap.

::image /figures/metrla_a_roc_pr_onset.png | ROC and precision-recall curves for the jam-onset alert, which is harder: precision falls quickly as recall rises for every model. | The same curves for jam onset only (speed at 50 mph or more now). Precision is low for every model.

::chart calibration-ece | The reliability plot below, summarised as one error number per model.

::image /figures/metrla_b_reliability.png | Reliability plots on logarithmic axes at three horizons. The MLP risk head follows the diagonal, while ST-Mamba and the MLP lie above it at low probabilities. | Calibration of the alert probability. The closer to the diagonal, the more the stated probability can be trusted. The risk head sits on the diagonal.

## Does a model "chooser" help

The idea was a learned selector, such as XGBoost, that decides when to use the expensive model. It was tested on the question: for each window, can anything predict that ST-Mamba will beat the MLP by more than 0.1 mph?

- **It is mostly a clock.** A selector using only the time of day and whether it is a weekend scores 0.837 (area under ROC for the question above). Using all 13 features gives 0.839. A richer selector will not find much more in 13 days.
- **It never beat "always use ST-Mamba" on accuracy.** Sending half the windows to ST-Mamba costs 0.015 mph more than sending all of them, interval 0.003 to 0.036. Its value is saving compute, not accuracy.
- **There is a ceiling.** A perfect per-window selector between the MLP and ST-Mamba would gain 1.5% (2.766 against 2.807 mph). Among six models, choosing per window and horizon, 3.1%. Bigger numbers, such as 17% when choosing per sensor, are selection on noise and are not real headroom.

::image /figures/metrla_mlp_vs_stmamba_d2_cost_lift.png | Left: forecast error as more windows are sent to ST-Mamba, for random choice, several selectors and a perfect oracle. Right: how much of the achievable gain each selector captures. Selectors beat random but not always sending everything to ST-Mamba. | Cost curve and lift of the selector. Even the oracle's gain is small (2.77 against 2.81 mph).

### Blending beats switching, but not by learning

::chart combiner-ladder | Note 23 re-ran the ladder on the same block: the learned stack ties the fixed blend.

| Alternative, against always using ST-Mamba | Error change (mph) |
|---|---|
| Hard selector, half the windows | +0.015 (worse) [0.002, 0.034] |
| Fixed blend, 80% ST-Mamba and 20% MLP | −0.012 [−0.022, −0.001] |
| Learned soft weights (XGBoost) | −0.013 [−0.026, −0.0002] |
| Perfect per-window blend (an oracle) | −0.056 |

A blend of two correlated forecasts averages out some noise, so it beats a switch. But the learned weights are no better than a fixed 80/20 blend, so the whole gain from learning the weights is about 0.4%, with an interval that touches zero.

::image /figures/metrla_mlp_vs_stmamba_d3_soft_vs_hard.png | Bar chart of error change against always using ST-Mamba for always-cheap, hard gate, oracle pick, constant blend, learned soft blends and an oracle blend. | Soft weights against hard routing, with 95% intervals from day-blocks. The learned blend is no better than a constant one.

### Correcting the forecast

A residual corrector, trained on validation data, adjusts ST-Mamba's forecast. The change in error is small and not consistent: about 1.4% better overall at 15 to 30 minutes, not significant at 60, and it **makes recovery worse at +30 minutes** (+0.75 mph, interval 0.47 to 1.09) while helping at 15 and 60. It was trained on about 9 days per fold, so with 13 days it cannot be called a robust improvement. Because it was fit on the same weeks it is scored on, its gains are also upper bounds.

## A second dataset

The classical models (not ST-Mamba, for which no checkpoint exists on that data) were run on PEMS-BAY: 325 sensors, San Francisco Bay Area, 2017, 19 days. The findings repeat: boosted trees beat ridge beat persistence at short horizons; a request-level selector between classical models is worth under 1%; a gate loses to always using the best model; soft stacking is within 0.5% of zero; and the residual corrector helps overall but hurts recovery at +30 minutes. The pattern is not a one-city accident, but it is still two US datasets from different years, and not India.

## What was not done

- The sealed test block was not opened. A single frozen test run is needed before any of this is relied on.
- ST-Mamba has one seed on METR-LA and none on PEMS-BAY.
- Nothing here evaluates route choice or any Indian data: a speed table has no routes taken, and the Indian archive is [still thin](/docs/data-status/).
- The earlier router result, a gain on 373 windows, did not reproduce on the whole block. Treat it as unresolved.
- The licence of the underlying sensor data has not been confirmed.

*Source: report 14 (real-data evaluation harness) and report 18 (flagship design), in the repository's `research/2026-12-20/` folder. Figures are copied from it.* See also [understanding forecasts](/docs/forecasts/) and the [proposed architecture](/docs/architecture/).
