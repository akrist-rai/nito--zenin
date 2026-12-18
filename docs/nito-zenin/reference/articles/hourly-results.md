---
title: Forecast evaluation
description: How the selector handles ordinary traffic and outliers across three training seeds.
group: Forecasting
order: 2
---

## What changed

The old router picked one expert for an entire five-minute network request. The new experiment makes a separate decision for each directed link for the next hour. A quiet street may use a simple calendar estimate while a connected corridor uses a graph model or spatial Mamba. These are different prediction tasks. The two studies' error values cannot be compared directly.

## Measurements and protocol

The benchmark uses METR-LA speeds at 207 sites. It ends before five-minute row 27,408, inside the original training and validation span. The original test period remains unused. Speeds are converted to km/h. Each hourly median requires at least six of twelve five-minute observations. The first 672 hours provide the only calendar reference. The graph is the supplied directed adjacency. The day-of-week feature uses the source wall clock.

There are 1,611 eligible hourly transitions. We split whole times into separate blocks for expert fitting, selector fitting and validation and drop a transition at each boundary. Lag history resets at each split. The final block contains 61,583 link-hour targets and 6,473 outliers, of which 3,587 are unusually slow. Outliers deviate from the reference by at least 3 km/h and at least 25% in either direction. A large deviation may reflect a poor calendar baseline or service pattern. It does not establish an incident.

## Error in km/h

Lower mean absolute error is better. These results use seed 42. The spatial Mamba row falls back to the profile on incomplete histories.

| Candidate | Overall | Ordinary | Outliers | Slow outliers |
|---|---:|---:|---:|---:|
| Typical hour | 7.681 | 3.324 | 44.775 | 43.527 |
| Repeat latest speed | 5.542 | 4.344 | 15.743 | 22.641 |
| Local MLP | 4.401 | 2.673 | 19.114 | 27.241 |
| Graph + MLP | 4.344 | 2.664 | 18.647 | 25.684 |
| Residual trees | 4.811 | 3.006 | 20.175 | 26.660 |
| Spatial Mamba | 4.502 | 2.762 | 19.315 | 26.179 |
| Fixed slowdown rule | 4.340 | 2.694 | 18.354 | 25.926 |
| Equal-weight mean | 4.771 | 2.782 | 21.700 | 27.131 |
| Unweighted selector | 4.224 | 2.613 | 17.942 | 25.160 |
| Fourfold outlier weight | 4.306 | 2.893 | 16.339 | 22.482 |
| Internally selected weight | 4.511 | 3.198 | 15.696 | 21.530 |

The unweighted selector has the best average here but missed the outlier requirement. Even the strongest standalone neural expert made larger errors on unusual hours than repeating the latest measurement. Choosing Mamba for all anomalies would discard that evidence.

## How the gate is chosen

The first two trials motivated an inner chronological split of the router block, with a one-transition gap. We compared outlier weights 1, 4, 12 and 32 using only that earlier period. Choose the lowest average error under the simpler reference's outlier ceiling. If none qualify, retain the best outlier candidate for the subsequent test. Refit on the selector block, then check both objectives on the later validation block. A deployment candidate must lower average error by over 2% versus the better simple baseline and match or improve its outlier error with at least 50 outliers. Otherwise use the simpler model. The selected expert and validation policy accompany the output.

| Seed | Weight | MAE | Outlier MAE | Slow outlier MAE | Mamba selections |
|---|---:|---:|---:|---:|---:|
| 42 | 12 | 4.511 | 15.696 | 21.530 | 9,139 |
| 43 | 12 | 4.465 | 15.573 | 21.480 | 21,375 |
| 44 | 12 | 4.488 | 15.676 | 21.496 | 11,794 |

The mean of the three overall errors is 4.49 km/h. Outlier MAE is only about 0.09 km/h better than persistence. The share of links using spatial Mamba ranges from 14.8% to 34.7%. Counts measure use and do not establish end-to-end latency. All three runs passed the validation criteria. These are repeated experiments on one time period, with shared roads and correlated observations. We refined the approach after seeing that period. An untouched future period is necessary for an unbiased comparison.

## Reproduce

Run the following from the repository root with the prepared METR-LA archive and Python dependencies installed. Each command outputs a JSON report with the data hash, time blocks, model errors, inner weight sweep and assignment counts. Omit the weight argument for automatic selection.

```bash
python -m experiments.hourly_replay traffic.npz --outlier-weight 1
python -m experiments.hourly_replay traffic.npz --outlier-weight 4
for seed in 42 43 44; do
  python -m experiments.hourly_replay traffic.npz --seed "$seed"
done
```

## How this affects India

Indian city snapshots have rolling bus-speed medians and directed stop pairs. They cannot use these Los Angeles weights. The collector stores the hourly evidence locally, starts with the available profile, and activates the learned path only with sufficient local history and validation evidence. The current Indian results support descriptive analysis and corridor comparison. No Indian future accuracy has been measured yet.
