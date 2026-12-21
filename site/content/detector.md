---
title: Catching sudden route avoidance: the detector comparison
date: Dec 21, 2026
group: The idea and the evidence
order: 12
status: {tag:simulated}
decisions: D10, D11, D33
---

::tldr How quickly can a coordinator tell that riders have suddenly stopped choosing a route, and how often does it cry wolf? In a binomial simulation a sequential (CUSUM) detector caught every drop, while our older threshold rule missed a third of them at 20 choices per window, with no more false alarms. It is {tag:simulated}, compared only with our own older rule, and not yet in the Route lab or in production.

:::metrics
0% | of drops missed by ShareCusum, every window size | simulated | #results | + 200 trials per case
34.5% | missed by ShareMonitor at 20 choices; 75.5% at 40 | simulated | #results | - by construction of the rule
7 | median windows to the alarm at 20 choices (old rule: 8) | simulated | #results | + one window faster
10.6 | false-alarm onsets per 40,000 windows (old rule: 13.9) | simulated | #threshold | = within noise
8 | the threshold, set by false-alarm rate | simulated | #threshold | - 7 failed out of sample
:::

## The short version

:::compare Old rule against new detector, 20 choices per window {tag:simulated}
### ShareMonitor (old rule)
- missed **34.5%** of moderate drops at 20 choices, 75.5% at 40
- median **8** windows to the alarm
- **13.9** false-alarm onsets per block
- silent below 20 choices per window
+++
### ShareCusum (new detector)
- missed **0%** in 200 trials per case
- median **7** windows to the alarm
- **10.6** false-alarm onsets per block
- works at any number of choices
:::

:::compare What the comparison covers
### Covers
- a step drop in an otherwise steady share choosing route B
- riders who choose independently (a binomial model)
- our own older rule as the only baseline
+++
### Does not cover
- real riders, whose shares drift through the day
- which route to avoid, or how much to steer
- any published change-point method beyond CUSUM itself
:::

## What is being detected

:::steps Signal to alarm
Count | each short window, how many of a group of riders chose route B | simulated
Score | is that count more like the usual share, or a share 40% lower? | simulated
Alarm | when the running score crosses the threshold, warn before slow-speed reports arrive | simulated
Budget | the threshold is fixed by the false-alarm rate first, then speed is compared | simulated
:::

## The two detectors

::figure detector-schematic | Schematic, not data. Top: the share choosing route B hovers near its usual level, then drops and stays lower. Bottom: a running score stays near zero, climbs after the drop and crosses a threshold, raising the alarm a few windows later. | Schematic, not data.

**ShareMonitor** (the rule in the Route lab today) calls a window "low" if the share is below 45% of its running expected value, and raises a warning after two low windows in a row. It needs at least 20 choices in a window. A drop to 0.24 from 0.40 is above its "low" line (0.18) by design, so it only notices when random noise pushes a window further down. That makes its miss rate a property of the rule, not bad luck.

**ShareCusum** is a cumulative-sum (CUSUM) test. Each window adds a score that is positive when the count of B-choices looks more like a share 40% below the reference (0.24 instead of 0.40) and negative otherwise, and it raises a warning when the running total crosses a threshold. It works for any number of choices per window. It learns the reference share from the first 20 windows.

## The setup, and what it is not

All of it is {tag:simulated}.

:::steps The simulation, step by step
Riders choose | Each window, n riders pick B independently with probability 0.40 (n = 15, 20 or 40).
The share steps down | After 40 windows it drops to 0.24 or 0.18 and stays there.
Detectors watch | Both see identical counts; a miss is no alarm within 40 windows.
False alarms | Counted on runs with no change, pooled over 14 blocks of 40,000 windows.
:::

- Each window has n riders choosing B with probability p. The reference p is 0.40. After 40 windows the share steps to 0.24 or to 0.18. Three sizes were run: n = 15, 20, 40.
- 200 trials per case. A **miss** means no alert within 40 windows after the change. The **delay** is the number of windows from the change to the first alert, as a median over the trials that did alert.
- **False alarms** come from runs with no change at all, counted as alert onsets, pooled over 14 blocks of 20 runs of 2,000 windows each (40,000 windows per block). One block alone is too noisy: the same detector's counts per block ranged from 2 to 23.
- The unit is windows. In the Route lab a window is 30 seconds. Whether that is the right length for a real service is a separate design choice.

What it is not: no real choice data, no daily pattern, no slow drift in the share, no correlation between riders, and a step change that is the easiest kind to find. Other detectors (for example exponentially weighted averages or Bayesian change-point methods) were not compared.

## Results {#results}

::chart detector-miss | Misses per window size.

::chart detector-delay | Median delay where both detect.

Median delay in windows (smaller is faster), miss rate, and false alarms per 1,000 windows with no change:

| Choices per window | Drop | Detector | Median delay | Missed | False alarms per 1,000 windows |
|---|---|---|---|---|---|
| 15 | 0.40 to 0.24 | ShareMonitor | never alerts | 100% | 0.00 |
| 15 | 0.40 to 0.24 | ShareCusum | 8 | 0% | 0.36 |
| 15 | 0.40 to 0.18 | ShareMonitor | never alerts | 100% | 0.00 |
| 15 | 0.40 to 0.18 | ShareCusum | 5 | 0% | 0.36 |
| 20 | 0.40 to 0.24 | ShareMonitor | 8 | 34.5% | 0.35 |
| 20 | 0.40 to 0.24 | ShareCusum | 7 | 0% | 0.26 |
| 20 | 0.40 to 0.18 | ShareMonitor | 4 | 1.0% | 0.35 |
| 20 | 0.40 to 0.18 | ShareCusum | 4 | 0% | 0.26 |
| 40 | 0.40 to 0.24 | ShareMonitor | 5 | 75.5% | 0.01 |
| 40 | 0.40 to 0.24 | ShareCusum | 4 | 0% | 0.19 |
| 40 | 0.40 to 0.18 | ShareMonitor | 4 | 14.5% | 0.01 |
| 40 | 0.40 to 0.18 | ShareCusum | 2 | 0% | 0.19 |

Read the table with these cautions.

- **The 40-choice rows are not at matched false-alarm levels.** ShareMonitor alarms rarely at 40 choices (0.01) because of the same property that makes it miss most drops: a share of 0.24 almost never falls below its low line when windows are less noisy. Its low alarm rate there is a side effect, not a tuned setting.
- **At 20 choices per window the false-alarm rates are close** (ShareMonitor 13.9 and ShareCusum 10.6 onsets per 40,000-window block on average), and the gap is within block-to-block noise. We do not call them matched. What we can say is that the new detector's lower miss rate and shorter delay were not bought with more alarms.
- **At 15 choices** the old rule is silent by construction, so its zero false alarms is not a good property.

## How the threshold was set, and a mistake that was caught {#threshold}

::chart detector-threshold | Pooled over 14 blocks. The dashed line is the budget of one false alarm per 2,000 windows.

The detector's threshold decides the trade-off. It was set by **false-alarm rate, not by speed**: the smallest integer threshold whose false alarms met a target of one onset per 2,000 windows on average.

| Choices per window | Threshold | Onsets per block, pooled | Windows between false alarms | Median delay | Missed of 200 |
|---|---|---|---|---|---|
| 20 | 7 | 20.7 | 1,931 | 6 | 0 |
| 20 | **8 (used)** | 10.6 | 3,784 | 7 | 0 |
| 20 | 9 | 6.1 | 6,512 | 8 | 0 |
| 15 | 7 | 29.1 | 1,376 | 8 | 0 |
| 15 | **8 (used)** | 14.2 | 2,814 | 8 | 0 |
| 15 | 9 | 8.4 | 4,746 | 10 | 1 |

An earlier threshold of 7 looked right on one block of simulated runs, where it gave 18 false-alarm onsets. **It failed out of sample:** pooled over 14 blocks it gave 20.7, which is a false alarm about every 1,930 windows, under the target of 2,000. It had been tuned on the same block it was judged on. Threshold 8 is the smallest integer that meets the target at both sizes, and costs one extra window of delay at 20 choices (7, not 6). See [decision D11](/docs/decision-log/#D11).

Two other findings from the sweep. The reference share is learned from the first 20 windows: with only 6 windows it is too noisy, and the false-alarm target cannot be met without a much slower detector. If a long-run reference share is known in advance, giving it to the detector cuts the false alarms to about 2.2 per block with no misses.

## Where this stands

- ShareCusum and the comparison are merged into the code (`controllers/patterns.py`, `experiments/detector_compare.py`) and tested. The Route lab's replay and the allocator endpoint **still use ShareMonitor**, so the lab does not show the new detector.
- The results are for a binomial simulation. They do not show how a detector behaves on real rider data, where there is no such data yet. {tag:unproven}
- The detector cannot tell a real problem from a change of mind. In the lab's clear-road scenario, acting on a warning cost a little total travel time. A detector that reacts faster can also act on a false alarm faster.

Reproduce: `python -m experiments.detector_compare` on that branch (about four seconds). See the [evidence table](/docs/evidence/) and [what we found](/docs/findings/#detector).
