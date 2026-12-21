---
title: METR-LA validation
description: Earlier validation results on the fixed road network.
group: Forecasting
order: 5
---

**Keep ST-Mamba as the speed reference. Train its slow-speed head next.** The first run converged. Repeating its resume cycle cannot recover another improvement after early stopping. The practical opportunity is to warn about a large slowdown before it arrives, including when a sensor is offline.

## What the first cycle established

The [original Kaggle result](https://github.com/akrist-rai/nito--zenin/blob/main/research/2026-12-17/original-kaggle-val.json) and [CPU replay](https://github.com/akrist-rai/nito--zenin/blob/main/research/2026-12-17/stmamba-val-metrics.json) agree to 0.000001 mph. The prepared data and best checkpoint matched the recorded SHA-256 hashes. Data came from a Kaggle mirror of METR-LA, with DCRNN recorded as upstream. The checks establish identity with that run. Upstream equivalence, licensing and the timezone of naive source timestamps still need independent confirmation before release.

- 34,272 five-minute frames and 207 sensors. Validation covers 2012-05-23 07:10 through 2012-06-04 04:40 in the source clock. The chronological partitions use rows [0, 23990), [23990, 27417) and [27417, 34272). Each window stays within a partition.
- 12 input frames predict 12 horizons. Zeros indicate missingness. The scaler uses observed training values. The 3,404 validation windows contain 7,863,740 observed forecast targets including overlapping forecasts. They are dependent observations. No test metrics were used.
- Seed 1, Tesla T4, batch 16, width 32, two layers, AdamW starting at 0.002. Best result at epoch 17, index 16 in the [log](https://github.com/akrist-rai/nito--zenin/blob/main/research/2026-12-17/stmamba-log.csv). Training stopped after epoch 47. The next 30 epochs used roughly one GPU-hour without improving validation MAE. Patience 8 would have ended this particular trace at epoch 25.
- [Persistence and weekly historical average](https://github.com/akrist-rai/nito--zenin/blob/main/research/2026-12-17/val-references.json) reached 3.850 and 4.316 mph MAE. ST-Mamba reduced error by 26.9% relative to persistence on this split. There is no basis yet for a cross-city claim.

## Three checkpoints on identical validation windows

All MAE values are mph, lower is better. Outage hides both speed and mask throughout the input for 21 fixed sensors selected with seed 42. Labels and the other features stay intact. This is an offline intervention. The API has a separate acceptance rule.

| Model | All | 15 min | 30 min | 60 min | Below 35 | Naturally silent sensor | Outage | CPU p50 / p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [ST-Mamba](https://github.com/akrist-rai/nito--zenin/blob/main/research/2026-12-17/stmamba-val-metrics.json) | 2.816 | 2.534 | 2.857 | 3.228 | 8.101 | 5.881 | 3.070 | 32.08 / 54.50 |
| [Directed MLP](https://github.com/akrist-rai/nito--zenin/blob/main/research/2026-12-17/directed_mlp-val-metrics.json) | 2.952 | 2.585 | 2.960 | 3.511 | 8.858 | 5.070 | 3.217 | 0.43 / 0.47 |
| [Directed MLP with risk head](https://github.com/akrist-rai/nito--zenin/blob/main/research/2026-12-17/directed_risk-val-metrics.json) | 2.937 | 2.586 | 2.940 | 3.483 | 8.811 | 5.346 | 3.227 | 0.45 / 0.46 |

Both MLP pilots ran 12 complete CPU epochs on seed 1, batch 64, width 32, two layers, learning rate 0.002, no artificial dropout of sensors. Both achieved their best validation MAE on the last epoch. The budgets differ from the T4 run. [Run recipes and paired changes](https://github.com/akrist-rai/nito--zenin/blob/main/research/2026-12-17/paired.json) describe exploratory comparisons only. The risk variant costs 4.3% in MAE relative to ST-Mamba, outside the earlier proposed 2% tolerance. No deployment change follows.

Timing used ONNX Runtime 1.32.0 on an Intel i5-12500H with one intra-op thread, batch one, ten warmups and 100 fixed-input forward passes. It excludes request parsing, feature preparation and network time. The risk MLP ran about 71 times as fast at the median in this measurement, despite 131,814 parameters versus 24,793. It computes the weighted incoming and outgoing histories once, with separate learned edge corrections and normalization over available neighbors. It still stores dense graph matrices. Its normalized residual starts at the last observed speed within the window, or the training mean if absent.

The original strict input policy would admit only 999 of 3,404 validation windows. Allowing up to 10% silent sensors, still requiring at least half of all readings, admits 3,224. Only new directed model exports use this exploratory rule and identify silent sensors in the response. The all-window scores above include rejected windows. Across 12 accepted validation requests per export, the maximum absolute point discrepancy against PyTorch was below 0.001 mph. Three requests per directed model included silent sensors. The probability discrepancy was below 0.000001. See the adjacent latency, real-parity and outage JSON files.

## Where average error hides failures

For 83,750 observed targets below 35 mph following a latest reading of at least 50 mph, ST-Mamba overestimated speed by **23.56 mph** on average. Its nominal 80% intervals covered 84.0% overall and just 43.8% for this slice. Selecting cases by their future outcome intentionally isolates difficult cases. This conditional coverage is descriptive and cannot establish calibration at issuance.

The probability task uses all 6,602,737 observed targets with current speed at least 50 mph, including cases where no slowdown followed. The event rate was 1.27%. Brier score is mean squared probability error. The alerts below use a 10% probability threshold across all horizons. These are sensor-horizon outcomes, not independent traffic incidents.

| Probability source | Brier ↓ | Recall | Precision | Misses | False alarms |
| --- | ---: | ---: | ---: | ---: | ---: |
| ST-Mamba Laplace CDF | 0.00903 | 56.3% | 40.2% | 36,631 | 70,232 |
| Directed MLP Laplace CDF | 0.01021 | 46.9% | 41.1% | 44,478 | 56,385 |
| Directed MLP binary head | 0.00906 | 66.4% | 30.7% | 28,176 | 125,195 |

Using the binary head on the MLP improved recall and Brier score over its MLP control. Relative to ST-Mamba it caught 8,455 additional slowdown targets while raising 54,963 additional false alarms. At a 50% cutoff its recall dropped to 19.6%, below ST-Mamba's 22.1%. Both the speed and alert thresholds are exploratory. Select an operating point based on the cost of missing a slowdown and the tolerance for false alerts before any operational trial. Neither probability source is calibrated for use in navigation.

## Research behind the decisions

- [Martin et al., October 2026 preprint](https://arxiv.org/abs/2608.20980) show that temporal preprocessing and baseline specification can change model rankings. Keep linear, identity-aware and graph-free controls and compare point losses separately.
- [Boutsikaris et al., August 2026](https://www.mdpi.com/2073-431x/15/8/548) find horizon-dependent effects of combining persistence with historical patterns. Keep both references and inspect all 12 horizons. A training-only seasonal anchor is a candidate if later errors remain concentrated at 60 minutes.
- [Hamad et al., November 2026 preprint](https://arxiv.org/abs/2611.26847) study architectural sensitivity to sensor loss. This motivated fixed sensor outages and separate natural-missingness diagnostics. Their results do not validate the local 10% policy.
- [DCRNN](https://arxiv.org/abs/1707.01926) motivates two graph directions and [STID](https://arxiv.org/abs/2208.05233) motivates inexpensive node and calendar identities. The local directed models use a different architecture. The binary head adds unweighted masked cross-entropy to the speed objective, with the same observed-label mask. The model still selects checkpoints by speed MAE.
- [Conformal prediction beyond exchangeability](https://arxiv.org/abs/2202.13415) and [adaptive conformal inference](https://arxiv.org/abs/2106.00170) motivate separating calibration from tuning and enforcing label arrival times. Dependence, distribution shifts and implementation choices preclude a blanket coverage guarantee here.

## Next cycles

1. Reuse the exact prepared file with the new notebook. Use fresh runs for `stmamba_risk` and `stmamba`, identical batch 16, width 32, two layers, learning rate 0.002, patience 8, maximum 60 epochs, seeds 1, 2 and 3. Alternate model order between seeds. Start with zero sensor dropout. Preserve validation and stress reports. Keeping the original single run is useful for context, but it had a different budget.
2. Compare with `directed_risk`, `directed_mlp` and `local_mlp` under matched settings. Include linear, identity MLP and GRU controls. Repeat the two leading recipes with sensor dropout 0.05. For a point-only comparison set `--loss mae` on non-risk models. The MAE option disables untrained interval outputs.
3. Use `python -m experiments.compare RUN1 RUN2 ...` to check common seeds, split bounds, data hashes and target counts. Inspect Brier scores, recall and false alarms alongside MAE. Print latency with `python -m experiments.benchmark_onnx ARTIFACT`. Compare across seeds and dates before making a claim. The validation period is short, and more seeds do not provide more dates.
4. Freeze a recipe and thresholds before testing. For a separate interval study train with `--calibration-split` and use `experiments/legacy/conformal_eval.py` only after selection. Its shift option perturbs labels only. Calibrating speed intervals does not calibrate the binary head. Replicate on PEMS-BAY before drawing broader conclusions.
5. Keep routing separate. The simulator now counts the source traversal in entry times and uses the full requested departure period. Loads still use approximate entry times and late trips may use the final speed. A directed sensor graph cannot substitute for a road network with calibrated demand, queues and trip completion accounting.
