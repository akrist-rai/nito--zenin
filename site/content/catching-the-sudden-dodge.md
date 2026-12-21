---
title: Catching the sudden dodge
date: Dec 21, 2026
group: Essays
order: 8
kind: essay
written: 2026-12-21
status: {tag:simulated}
decisions: D10, D11, D20, D33
---

::tldr If riders suddenly stop choosing a route, something may be wrong there, and a coordinator should notice quickly without crying wolf. In a simulation, a sequential "running tally" detector (CUSUM) noticed every such drop, while the older threshold rule missed a third of the moderate ones at 20 choices per window and three quarters at 40. It has not met real riders.

:::metrics
0% | of drops missed by the new detector, 20 choices per window | simulated | #found | + 200 trials per case
34.5% | missed by the old rule at 20 choices; 75.5% at 40 | simulated | #found | - a property of the rule
7 | median windows to the alarm (old rule: 8) | simulated | #found | + one window faster
10.6 | false-alarm onsets per block (old rule: 13.9) | simulated | #mistake | = close, not matched
:::

## What we are trying to notice

Imagine a coordinator that sees, in each half-minute window, how many of a group of independent riders chose route B. Normally about 40% do. Then, suddenly, far fewer do. Maybe there was a crash or a closure, and drivers already on the road are avoiding B. If the coordinator notices within a few windows it can steer others away before slow-speed reports arrive (in the replay those lag by four windows). That is the **sudden dodge**.

Two things pull against each other. A detector should be **quick** (the delay) and **reliable** (the miss rate). It should also **not cry wolf**: an alarm that fires without a reason will be ignored. A fair comparison fixes how often a detector may cry wolf first, and only then compares speed.

## Two ways to watch {#two}

:::compare
### The old rule (ShareMonitor)
Low window = share below 45% of its running expected value. Two low windows in a row: warning. Needs at least 20 choices per window.
+++
### The new rule (ShareCusum)
A running tally of evidence that the share fell to 60% of usual. Never below zero. Alarm when it reaches 8. Works at any window size.
:::

**The old rule (ShareMonitor)** calls a window "low" if the share on B is below 45% of its running expected value, and raises a warning after two low windows in a row. It needs at least 20 choices in a window. A fall from 0.40 to 0.24 is still above its "low" line of 0.18, so it can only notice when random noise happens to push a window further down. Its misses are a property of the rule.

**The new rule (ShareCusum)** keeps a running tally. *An analogy, not a model:* a tap that drips a little. One drip means nothing, but if every window adds a bit more water than normal the bucket fills and the tally crosses a line. Concretely, each window adds a score that is positive when the number choosing B looks more like a share 40% below the usual than like the usual share, and negative otherwise. The tally is never allowed below zero, and the alarm rings when it reaches a threshold. The real core of it:

:::annotated The detector's core step, from controllers/patterns.py | python
p1 = self.drop * p0 ;; the share we fear: 60% of the usual, so 0.40 becomes 0.24
evidence = chosen * math.log(p1 / p0) + (total - chosen) * math.log( ;; evidence this window, positive when B was chosen less than usual
    (1 - p1) / (1 - p0) ;; (second half of the same expression)
) ;; a small window carries proportionally less evidence
self.score = max(0.0, self.score + evidence) ;; the running tally, never below zero
if self.score >= self.threshold: ;; the threshold is 8
    self.alert = True ;; ring the alarm
:::

::figure detector-schematic | Schematic, not data. Top: the share of riders choosing route B hovers near its usual level, then drops suddenly and stays lower. Bottom: a running score stays near zero, then climbs after the drop and crosses a threshold line, which raises the alarm a few windows after the drop. | Schematic, not data. It shows the idea of the tally, not any real or simulated run.

## What the simulation found {#found}

::chart detector-miss | The old rule's misses grow with window size; the new detector misses none.

Everything below is {tag:simulated}: each window has n riders who choose B independently with probability p (0.40 usually), and after 40 windows p steps to 0.24 or 0.18. There are 200 trials per case. A **miss** means no alarm within 40 windows after the change. **Delay** is the median number of windows from the change to the first alarm, over trials that alarmed.

| Choices per window | Drop | Detector | Median delay | Missed |
|---|---|---|---|---|
| 15 | 0.40 to 0.24 | Old rule | never alerts | 100% |
| 15 | 0.40 to 0.24 | New rule | 8 | 0% |
| 20 | 0.40 to 0.24 | Old rule | 8 | 34.5% |
| 20 | 0.40 to 0.24 | New rule | 7 | 0% |
| 40 | 0.40 to 0.24 | Old rule | 5 | 75.5% |
| 40 | 0.40 to 0.24 | New rule | 4 | 0% |

The old rule needs at least 20 choices in a window, so below that it is silent by construction. At 40 choices it misses more, not fewer, because less noise means a share of 0.24 rarely dips below its line.

On false alarms at 20 choices per window, pooled over 14 blocks of 20 runs of 2,000 windows each, the new rule fired 10.6 false-alarm onsets per block against 13.9 for the old rule. Those are close enough that we do not call them matched. What we can say is that the new rule's lower miss rate and shorter delay were not bought with more false alarms. The full table, with the 0.18 drops, is on the [detector comparison page](/docs/detector/).

## The mistake that was caught {#mistake}

::chart detector-threshold | Threshold 7 looked fine on one block and failed on fourteen; 8 stays under the budget.

The new rule's threshold was set by **false-alarm rate, not by speed**: the smallest whole number that gave about one false-alarm onset per 2,000 windows. An earlier threshold of 7 looked right on one block of runs, where it gave 18 onsets. **It failed out of sample.** Pooled over 14 blocks it gave 20.7, a false alarm about every 1,931 windows, under the target of 2,000, because it had been tuned on the same block it was judged on. Threshold 8 gave 10.6 onsets per block (a false alarm about every 3,784 windows) and cost one extra window of delay at 20 choices (7, not 6). The reference share is learned from the first 20 windows, not 6, because with 6 the learned share is too noisy. These choices are logged as [D10](/docs/decision-log/#D10) and [D11](/docs/decision-log/#D11).

## Where this stands

The detector and the comparison are in the repository (`controllers/patterns.py` and `experiments/detector_compare.py`, run with `python -m experiments.detector_compare`). The Route lab's replay still uses the old rule, so the lab does not show the new detector. It has never met real riders, because no real choice data exists. {tag:unproven}

:::callout claim
- We do not claim the detector works on real riders. Real shares drift through the day and riders are not independent; the simulation has a single sudden step and independent riders, which is the easiest case.
- We do not claim it tells a real problem from a change of mind. In the lab's clear-road scenario, acting on a warning cost a little total travel time.
- We do not claim it is the best possible detector. Other methods (for example exponentially weighted averages or Bayesian change-point methods) were not compared.
- The false-alarm rates at 20 choices per window are close, not matched.
- The picture above is a schematic. It is not a result.
:::
