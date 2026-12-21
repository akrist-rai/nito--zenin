---
title: Catching sudden route avoidance: the detector comparison
date: Dec 21, 2026
description: How quickly can a coordinator tell that riders have suddenly stopped choosing a route, and how often does it cry wolf? A simulated head-to-head of the old threshold rule and a binomial sequential (CUSUM) detector, with the threshold set by the false-alarm rate.
group: The idea and the evidence
order: 9
status: {tag:simulated}
decisions: D10, D11, D33
---

## The short version

{tag:simulated} In a simulation where each rider independently chooses route B with a fixed probability, a sequential detector called **ShareCusum** found a drop in the share choosing B in **every one** of the 200 trials per case. The older threshold rule, **ShareMonitor**, missed a third of the moderate drops at 20 choices per window and three quarters of them at 40, and it can never raise an alert at all with fewer than 20 choices per window. At 20 choices per window the new detector also raised fewer false alarms (10.6 against 13.9 onsets per block).

Those results hold for a simple, controlled situation: a step change in an otherwise constant choice share, with riders who choose independently. It says nothing about real riders, whose shares drift through the day. The comparison is {tag:simulated} and uses a binomial share model. Which route to avoid, and how much to do about it, are separate questions.

## What is being detected

The coordinator can see, in each short time window, how many of a group of independent riders chose route B. If the share drops sharply, something may be wrong with B (a crash, a closure) and the coordinator should steer others away before slow-speed reports arrive. Two things matter and pull against each other:

- **How fast and how reliably it notices** a real drop: the delay and the miss rate.
- **How often it alarms when nothing changed**: the false-alarm rate. An alarm that fires all the time is ignored.

A fair comparison fixes the false-alarm rate first and then compares speed. That is how the new detector's threshold was set.

## The two detectors

**ShareMonitor** (the rule in the Route lab today) calls a window "low" if the share is below 45% of its running expected value, and raises a warning after two low windows in a row. It needs at least 20 choices in a window. A drop to 0.24 from 0.40 is above its "low" line (0.18) by design, so it only notices when random noise pushes a window further down. That makes its miss rate a property of the rule, not bad luck.

**ShareCusum** is a cumulative-sum (CUSUM) test. Each window adds a score that is positive when the count of B-choices looks more like a share 40% below the reference (0.24 instead of 0.40) and negative otherwise, and it raises a warning when the running total crosses a threshold. It works for any number of choices per window. It learns the reference share from the first 20 windows.

## The setup, and what it is not

All of it is {tag:simulated}.

- Each window has n riders choosing B with probability p. The reference p is 0.40. After 40 windows the share steps to 0.24 or to 0.18. Three sizes were run: n = 15, 20, 40.
- 200 trials per case. A **miss** means no alert within 40 windows after the change. The **delay** is the number of windows from the change to the first alert, as a median over the trials that did alert.
- **False alarms** come from runs with no change at all, counted as alert onsets, pooled over 14 blocks of 20 runs of 2,000 windows each (40,000 windows per block). One block alone is too noisy: the same detector's counts per block ranged from 2 to 23.
- The unit is windows. In the Route lab a window is 30 seconds. Whether that is the right length for a real service is a separate design choice.

What it is not: no real choice data, no daily pattern, no slow drift in the share, no correlation between riders, and a step change that is the easiest kind to find. Other detectors (for example exponentially weighted averages or Bayesian change-point methods) were not compared.

## Results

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

## How the threshold was set, and a mistake that was caught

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
