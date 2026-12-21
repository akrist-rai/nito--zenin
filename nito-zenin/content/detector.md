---
title: The detector
date: Dec 21, 2026
group: How it is built
order: 6
status: {tag:simulated}
decisions: D10, D11, D20, D33
---

::tldr How quickly can a coordinator tell that riders have suddenly stopped choosing a route, and how often does it cry wolf? `controllers/patterns.ShareCusum` adds up, window by window, the evidence that the share choosing a route has fallen to 60% of its usual level, and raises an alarm when the running score passes 8. In a binomial simulation it caught every drop, while our older threshold rule missed a third of them at 20 choices per window, with no more false alarms. {tag:simulated}, compared only with our own older rule, and not yet in the Route lab.

:::metrics
0% | of drops missed at 20 choices per window (old rule: 34.5%) | simulated | #results | + 200 trials
7 | median windows from drop to alarm (old rule: 8) | simulated | #results | + one window faster
10.6 | false-alarm onsets per 40,000 windows (old rule: 13.9) | simulated | #threshold | = within noise
8 | nats of evidence to raise the alarm; 20 warm-up windows | simulated | #threshold |
:::

## One drop, followed through the detector {#trace}

:::walkthrough detector-cusum | A simulated trace: the share choosing route B per window on top, the CUSUM score below, with the warm-up, the drop, the threshold and the alarm. | One trial from `ShareCusum` on simulated choices (seed 1000, 20 riders per window). Not real riders.
1. **Warm-up.** For the first 20 windows the detector only learns the usual share `p0`; here it learned 0.443. No alarm is possible yet.
2. **Evidence.** After window 40 the true share falls from 0.40 to 0.24. Each window with fewer B choices than usual adds positive evidence; a normal window subtracts a little. {tag:simulated}
3. **The score** `S[t] = max(0, S[t-1] + evidence[t])` cannot go below zero, so old good news does not cancel new bad news.
4. **The threshold** is 8 nats, set by false-alarm rate (see below), not by speed.
5. **The alarm** fires at window 43, three windows after the drop, and stays on until the score falls back to zero.
:::

::chart cusum-trace | The same trial as a numeric chart: score per window, threshold 8, the drop at 40, the alarm at 43.

## The statistic {#math}

:::math Binomial CUSUM (`controllers/patterns.py`, `ShareCusum.observe`)
p_1 = 0.6\, p_0 ;; the share we fear: 60% of the usual, so 0.40 becomes 0.24
\ell_t = c_t \ln \frac{p_1}{p_0} + (n_t - c_t) \ln \frac{1 - p_1}{1 - p_0} ;; log-likelihood ratio of window t: c_t of n_t riders chose the route
S_t = \max(0,\; S_{t-1} + \ell_t), \quad \text{alarm when } S_t \ge h = 8 ;; resets to off when the score returns to zero
\hat{p}_0 = \frac{\sum_{t \le 20} c_t}{\sum_{t \le 20} n_t} ;; learned in the 20 warm-up windows
:::

:::matrix Worked example, p0 = 0.40, 20 riders per window (computed by the code)
| Riders choosing the route | Evidence this window | Reading |
|---|---|---|
| 8 of 20 (the usual 0.40) | −1.25 | normal: the score falls |
| 5 of 20 | +0.992 | a little suspicious |
| 2 of 20 | +3.233 | strong evidence of a drop |
| Sequence 4, 3, 5, 2, 3, 4 | score 1.739, 4.225, 5.217, **8.45**, 10.936, 12.675 | the alarm fires on the fourth window |
:::

:::annotated The detector's core step, from controllers/patterns.py | python
p1 = self.drop * p0 ;; the share we fear: 60% of the usual, so 0.40 becomes 0.24
evidence = chosen * math.log(p1 / p0) + (total - chosen) * math.log( ;; evidence this window, positive when B was chosen less than usual
    (1 - p1) / (1 - p0) ;; (second half of the same expression)
) ;; a small window carries proportionally less evidence
self.score = max(0.0, self.score + evidence) ;; the running tally, never below zero
if self.score >= self.threshold: ;; the threshold is 8
    self.alert = True ;; ring the alarm
:::

Cost: one logarithm pair per window per route, O(1); report 03 measured the older monitor at 0.65 µs per event and a vectorised CUSUM over 200,000 links at 9.9 ms per window. {tag:measured}

## Results {#results}

::chart detector-miss | The old rule cannot alert at all below 20 choices per window and misses more, not fewer, at 40.

::chart cusum-delay-ecdf | Of 200 simulated drops, the share caught within k windows. CUSUM catches every one; the old rule catches 65.5% and the rest never.

::chart detector-delay | Median delay where both detect.

| Choices per window | Drop | Detector | Median delay | Missed | False alarms per 1,000 windows |
|---|---|---|---|---|---|
| 15 | 0.40 to 0.24 | ShareMonitor | never alerts | 100% | 0.00 |
| 15 | 0.40 to 0.24 | ShareCusum | 8 | 0% | 0.36 |
| 20 | 0.40 to 0.24 | ShareMonitor | 8 | 34.5% | 0.35 |
| 20 | 0.40 to 0.24 | ShareCusum | 7 | 0% | 0.26 |
| 20 | 0.40 to 0.18 | ShareMonitor | 4 | 1.0% | 0.35 |
| 20 | 0.40 to 0.18 | ShareCusum | 4 | 0% | 0.26 |
| 40 | 0.40 to 0.24 | ShareMonitor | 5 | 75.5% | 0.01 |
| 40 | 0.40 to 0.24 | ShareCusum | 4 | 0% | 0.19 |
| 40 | 0.40 to 0.18 | ShareMonitor | 4 | 14.5% | 0.01 |
| 40 | 0.40 to 0.18 | ShareCusum | 2 | 0% | 0.19 |

:::steps Read the table with these cautions
40 choices: not matched | The old rule alarms rarely at 40 choices (0.01) for the same reason it misses: a share of 0.24 seldom falls below its low line. | simulated
20 choices: close | ShareMonitor 13.9 and ShareCusum 10.6 onsets per 40,000-window block; the gap is within block-to-block noise. | simulated
15 choices: silent | The old rule never alerts by construction, so its zero false alarms is not a good property. | simulated
:::

## Setting the threshold by false-alarm rate {#threshold}

::chart cusum-sweep | Each point is one threshold: a lower one alarms sooner and more often. 8 is the smallest integer under the budget of one false alarm per 2,000 windows.

::chart detector-threshold | Pooled over 14 blocks. The dashed line is the budget of one false alarm per 2,000 windows.

| Choices per window | Threshold | Onsets per block, pooled | Windows between false alarms | Median delay | Missed of 200 |
|---|---|---|---|---|---|
| 20 | 7 | 20.7 | 1,931 | 6 | 0 |
| 20 | **8 (used)** | 10.6 | 3,784 | 7 | 0 |
| 20 | 9 | 6.1 | 6,512 | 8 | 0 |
| 15 | 8 (used) | 14.2 | 2,814 | 8 | 0 |

:::callout warning | A mistake that was caught
An earlier threshold of 7 looked right on one block of simulated runs (18 onsets). It failed out of sample: pooled over 14 blocks it gave 20.7, a false alarm about every 1,930 windows, under the 2,000 target. It had been tuned on the block it was judged on. Threshold 8 costs one extra window of delay ([D11](/docs/decision-log/#D11)). The 20-window warm-up replaced 6 because a reference learned from 6 windows is too noisy ([D10](/docs/decision-log/#D10)).
:::

## Where this stands {#status}

:::matrix What the detector comparison covers
| Question | Status | Answer |
|---|---|---|
| Is it merged and tested? | measured | `controllers/patterns.py`, `experiments/detector_compare.py`, `tests/test_share_cusum.py` |
| Does the Route lab use it? | not-built | the replay and the allocator endpoint still use ShareMonitor, so the lab does not show the new detector |
| Does it work on real riders? | unproven | there are no real rider choices; this is a binomial simulation |
| Can it tell a problem from a change of mind? | unproven | no: a faster detector also acts on a false alarm faster |
| Is it compared with other change detectors? | not-built | only with our own older rule; other methods were considered in report 11 |
:::

Reproduce: `python -m experiments.detector_compare` (about four seconds), and `--sweep 5 6 7 8 9 10` for the threshold sweep. See the [claims ledger](/docs/evidence/) and the [reproduce page](/docs/reproduce/#detector).

:::callout claim
- Every detector number here is from a binomial simulation with a known drop, not from real riders or real traffic.
- The comparison is with our own older rule only.
:::
