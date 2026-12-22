---
title: Forecaster and model ladder
date: Dec 21, 2026
group: How it is built
order: 7
status: {tag:measured}
decisions: D26, D34, D35, D54
---

::tldr ST-Mamba is a 24,793-parameter spatio-temporal model: it reads the last hour of 207 Los Angeles sensors, mixes information along the road graph with attention, runs a selective state-space scan over time, and forecasts 12 five-minute horizons with a mean and a spread. On one 13-day real validation block it is the best speed forecaster; a small MLP with a risk head gives the best and best-calibrated slow-speed alert; every model is poor at the onset of a jam; and a learned chooser between models is mostly a clock. All {tag:measured}, none of it on Indian data.

:::metrics
2.53 mph | ST-Mamba error at +15 min; 2.86 at +30, 3.23 at +60 | measured | #curves | + lowest at every horizon
0.980 | ST-Mamba ROC area at +30 min, all targets (risk head 0.983) | measured | #curves | = 0.926 at jam onset
0.0012 | risk head calibration error at +60 min (ST-Mamba 0.0115) | measured | #alerts | + about ten times better
1.5% | the most a perfect chooser between MLP and ST-Mamba could gain | measured | #chooser | = 3.1% among six models
:::

## Inside ST-Mamba {#internals}

:::walkthrough st-mamba | ST-Mamba internals with tensor shapes, from the input tensor through the graph prior, two spatio-temporal blocks, the head and the 12 horizons. | Shapes at the training defaults of `train.py` (d_model 32, 2 layers, 207 nodes), read from the code with a forward hook.
1. **Input** `x [B, 12, 207, 5]`: 12 five-minute steps of 207 sensors, 5 features each (standardised speed, an observed mask, sine and cosine of time of day, day of week).
2. **Lift**: a linear layer maps 5 features to 32 and adds a learned embedding per sensor (`node_emb`, 6,624 parameters).
3. **Graph prior**: 70% the road adjacency, 30% a graph learned from the current state, turned into a log-bias added to the attention scores.
4. **`GraphAttention`**, 4 heads, mixes the 207 sensors at every time step along the biased graph, with a residual connection.
5. **`MambaBlock`** scans the 12 steps of each sensor with a selective state-space recurrence (state size 4, causal convolution 3). Steps 4 and 5 repeat in a second block.
6. **Head**: the last step is normalised and a linear layer outputs a mean (added to the last observed speed) and a log-scale, for each horizon.
7. **Outputs**: 12 horizons of 5 minutes (+15 min is step 3, +60 is step 12). The `stmamba_risk` variant adds a 12-output head for the probability of speed below 35 mph.
:::

:::math The selective scan in `MambaBlock` (per sensor, per channel)
h_t = \exp(\Delta_t A)\, h_{t-1} + \Delta_t B_t\, x_t ;; state update; Δ, B and C depend on the input (selective)
y_t = C_t \cdot h_t + D\, x_t ;; output, causal: step t sees only steps up to t
\hat{v}_{t+k} = v_t + \mu_k, \quad \log b_k \in [-4, 3] ;; mean is a residual on the last speed; spread b of a Laplace forecast
:::

::chart params-by-part | Two thirds of the parameters are in the two blocks; the per-sensor embedding is a quarter.

:::matrix Training setup (report 14, `train.py`)
| Item | Value | Status |
|---|---|---|
| Data | METR-LA, 207 sensors, Los Angeles, March to June 2012, 5-minute speeds | measured |
| Split | chronological 70 / 10 / 20; 3,404 validation windows over 13 days | measured |
| Loss | Laplace negative log-likelihood on observed targets (`--loss auto`) | measured |
| Optimiser | learning rate 0.002, batch 32, up to 15 epochs, patience 6, seed 42 | measured: defaults |
| Runs | one training run per model; epoch chosen on the validation block | measured |
| Export | ONNX, batch fixed at 1, 586,971 bytes for ST-Mamba | measured: report 03 |
| Sealed test block | never opened | not-built |
:::

## The ladder and its protocol {#ladder}

::figure ladder-design | The model-selection ladder: persistence and weekly average, ridge and HistGB, the directed MLP with a risk head, ST-Mamba, an equal average, a learned stack, and an oracle bound; protocol on the right; a rung is adopted only if its 95% interval against the rung below excludes zero. | Up the ladder means more complex. A rung stays only if it pays, measured on paired day-block intervals.

::chart combiner-ladder | Pair run, 12 horizons. Negative is better than always using ST-Mamba. No rung above ST-Mamba has passed.

:::steps The rungs that were run (V4 and V5) and the ones only proposed
Single best model | ST-Mamba, 2.816 mph on the 12-horizon pair run | measured
Equal average (V4) | +0.011 mph: no gain when one model is clearly better | measured
Fixed stack (V5) | −0.012 mph, the same as a fixed 80/20 blend | measured
Learned soft weights | report 14's version matched the fixed blend | not-built
Residual and risk layer | proposed as a served layer | not-built
:::

## The curves {#curves}

::chart mae-horizon-band | Error grows with horizon for every model; ST-Mamba is lowest throughout. Bands overlap because all models share the same 13 days, so paired differences are the real test.

::chart mae-ci | Paired, ST-Mamba beats the MLP by 0.135 mph, interval 0.063 to 0.202.

::chart roc-all | "Speed below 35 mph in 30 minutes", all sensor readings. The false-positive axis is logarithmic, so the low-alarm region an operator would use is visible.

::chart pr-all | The same alert as precision against recall. The dashed line is the event rate, the precision of guessing.

::chart roc-onset | Only readings at 50 mph or more now: the onset of a jam. Every curve drops.

::chart pr-onset | At onset, precision falls fast as recall rises for every model; the best average precision is 0.400.

::chart auc-dumbbell | The same models, all targets against onset only: everyone loses ranking power at onset.

::chart mae-horizon | Four models by horizon, as a line chart with the values.

::chart regimes | Where the error lives at +30 min: every model is equal in small changes; the edge is in large changes, and everyone fails at onset.

## Alerts and calibration {#alerts}

::chart reliability | Predicted probability against observed frequency, log-log. On the diagonal is trustworthy; ST-Mamba's rare-event probabilities sit above it (it under-states them).

::chart calibration-ece | One calibration number per model at +60 min. The risk head is about ten times better than ST-Mamba.

::chart roc-slow | ROC area by horizon for the slow-speed alert: differences between learned models are a few thousandths.

::chart onset-ap | Onsets are rare (0.7% to 2.3% of cases) and cluster in a few rush hours; overall ROC area hides that.

## Does a chooser help? {#chooser}

::chart gate-features | Each point is one candidate signal for "ST-Mamba will beat the MLP on this window". Time of day alone does as well as all 13 features: the gate is a clock.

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

## Which model for which job {#verdict}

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

:::steps What else was tried
A residual corrector | About 1.4% better at 15 to 30 minutes, but it makes recovery worse at +30 minutes (+0.75 mph, interval 0.47 to 1.09). Fit on the weeks it is scored on: an upper bound. | measured
A second dataset | PEMS-BAY, 325 sensors, 19 days, classical models only: the same pattern repeats. Still two US datasets, not India. | measured
The earlier router gain | A gain on 373 windows did not reproduce on the whole block. Unresolved. | unproven
:::

:::callout warning | Limits that apply to every number here
- One validation window of 13 calendar days, so every interval is optimistic.
- One training run per model; the training epoch was chosen on this same block.
- The sealed test block has not been opened.
- Los Angeles freeway sensors from 2012, not Indian buses; the licence of the sensor data has not been confirmed.
:::

:::callout claim
- We do not claim these models work on Indian roads. No Indian data has been used to train or test them.
- We do not claim a learned chooser helps. The measurement says it does not, beyond saving compute.
- We do not claim any jam-onset alert is reliable. Average precision is at most about one half.
:::
