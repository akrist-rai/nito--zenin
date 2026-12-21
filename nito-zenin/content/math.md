---
title: Math and notation
date: Dec 21, 2026
group: Reference
order: 19
status: {tag:measured} {tag:simulated}
decisions: D53
---

::tldr Every formula the guide uses, in one place, with the function that implements it: link time and marginal cost (`controllers/coordination.py`), shares, floor, damping and the herding index (`controllers/splitting.py`), softmax riders (`controllers/baselines.py`), the saving (`controllers/replay.py`), the CUSUM statistic (`controllers/patterns.py`), and the forecast metrics MAE, AUROC, average precision, ECE and Brier skill (`experiments/metrics.py`). Worked numbers are computed by that code.

:::metrics
0.4798 | share of route B under softmax at 30 s (times 90, 80, 110 s) | simulated | #softmax |
8.45 | CUSUM score on the window that crosses 8 in the worked sequence | simulated | #cusum |
66.86% | toy saving of the allocator against all 100 trips on the fast road | simulated | #coordination | - a toy, not a city
:::

## Notation {#notation}

| Symbol | Meaning | Unit |
|---|---|---|
| \( \ell \), \( p \), \( r \) | a link, a path, a route | |
| \( s_\ell \), \( c_\ell \) | free-flow time and capacity of a link | s, trips |
| \( b_\ell \), \( x_\ell \) | background trips and trips added in this batch | trips |
| \( t_\ell(x) \), \( m_\ell(x) \) | link time and marginal cost with \( x \) added | s |
| \( s_r \), \( \varepsilon \), \( \lambda \) | share of route \( r \), floor, damping | |
| \( \theta \) | softmax temperature of riders | s |
| \( c_t \), \( n_t \) | riders choosing a route, riders in window \( t \) | |
| \( p_0 \), \( p_1 \), \( h \) | usual share, feared share, CUSUM threshold | share, share, nats |
| \( y_i \), \( \hat{y}_i \), \( q_i \) | outcome, forecast, predicted probability | mph, mph, 0 to 1 |

## Coordination {#coordination}

:::math Allocator and savings
t_\ell(x) = s_\ell \left( 1 + 0.35 \left( \frac{b_\ell + r_\ell + x}{c_\ell} \right)^2 \right) ;; fast road full: 600 (1 + 0.35) = 810 s
m_\ell(x) = (b_\ell + x + 1)\, t_\ell(x+1) - (b_\ell + x)\, t_\ell(x) ;; 600.2 s for the first trip, 1209.2 s for the 30th
\mathrm{saving} = \frac{100}{K} \sum_{k=1}^{K} \frac{M_k^{base} - M_k^{coord}}{M_k^{base}} ;; mean over K seeds of the percent fewer vehicle-minutes
:::

## Splitting {#splitting}

:::math Shares, floor, damping, herding
s_r = \frac{n_r}{\sum_q n_q}, \quad \tilde{s}_r = \varepsilon + (1 - n\varepsilon)\, s_r ;; 0.33 becomes 0.3368 with ε = 0.02 and two routes
s_r^{(t)} = (1 - \lambda)\, s_r^{(t-1)} + \lambda\, \tilde{s}_r ;; halfway from 0.5: 0.4184
H = \frac{\mathrm{sd}(a_t)}{\sqrt{\bar{a}(1 - \bar{a}) / n}} ;; 10.0 when the group swings, 0.96 with per-rider draws
:::

## Softmax riders {#softmax}

:::math The fair baseline (`logit_counts`)
\Pr(r) = \frac{\exp(-T_r / \theta)}{\sum_q \exp(-T_q / \theta)} ;; counts are then rounded by largest remainder so they add up exactly
:::

:::matrix 24 riders, routes A, B, C at 90, 80 and 110 s
| Temperature | A | B | C | Reading |
|---|---|---|---|---|
| 5 s | 3 | 21 | 0 | almost a herd on B |
| 30 s | 8 | 12 | 4 | the assumed value |
| 300 s | 8 | 8 | 8 | riders barely react |
:::

## Detection {#cusum}

:::math Binomial CUSUM (`ShareCusum`)
\ell_t = c_t \ln \frac{p_1}{p_0} + (n_t - c_t) \ln \frac{1 - p_1}{1 - p_0}, \quad p_1 = 0.6\, p_0
S_t = \max(0,\; S_{t-1} + \ell_t), \quad \text{alarm when } S_t \ge h ;; h = 8; with p0 = 0.40, n = 20, the sequence 4, 3, 5, 2 reaches 8.45
:::

## Forecast metrics {#metrics}

:::math As implemented in `experiments/metrics.py`
\mathrm{MAE} = \frac{1}{N} \sum_{i=1}^{N} |y_i - \hat{y}_i| ;; over observed targets only
\mathrm{AUROC} = \Pr(q_+ > q_-) ;; a random event ranked above a random non-event
\mathrm{AP} = \sum_k (R_k - R_{k-1})\, P_k ;; tied scores form one threshold
\mathrm{ECE} = \sum_{g=1}^{15} \frac{|B_g|}{N} \left| \bar{q}_g - \bar{y}_g \right| ;; 15 equal-count bins
\mathrm{BSS} = 1 - \frac{\frac{1}{N} \sum_i (q_i - y_i)^2}{\frac{1}{N} \sum_i (\bar{y} - y_i)^2} ;; 0 for the base rate, 1 for perfect
:::

Intervals on the forecasting pages are day-block bootstraps: 13 validation days resampled 2,000 times, paired when two models are compared. {tag:measured}

:::callout claim
- These are the formulas the code uses, not a claim that they are the best choices; the [why page](/docs/why-we-built-it/) says why each was chosen.
:::
