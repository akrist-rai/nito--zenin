# Does longer training help spatial Mamba?

**Result from nine validation runs.** Yes for this hourly model on this time period. Raising only its budget from 6 to 18 epochs reduced unusual-hour error in each of three matched seeds. How the selector values those hours also matters. With the same outlier weight of 12, routed error fell on both ordinary and unusual hours for each seed.

## What was measured

This follows the [pre-implementation design](forecast-and-product-plan.md) and [hourly replay protocol](hourly-results.md). The fixed-weight comparison was added after inspecting the automatic runs. The first 672 hours establish profiles, then 1,611 transitions supply chronological expert, gate and validation blocks. The final block contains 61,583 link-hour labels including 6,473 unusual speeds, with 3,587 slowdowns. The prepared METR-LA archive ends for this experiment at row 27,408 exclusive. No held-out test rows were used. See the [complete reports](budget-replay.json) for the input hash, scores, class support, time boundaries, weight search and counts.

Each cell is mean absolute speed error in km/h averaged over seeds 42, 43 and 44. Lower is better. The non-temporal neural experts always trained for six epochs.

| Candidate | Overall | Ordinary | Unusual | Slow | Fast |
|---|---:|---:|---:|---:|---:|
| Repeat the latest speed | 5.542 | 4.344 | 15.743 | 22.641 | 7.169 |
| Spatial Mamba, 6 epochs | 4.483 | 2.807 | 18.749 | 25.141 | 10.806 |
| Spatial Mamba, 18 epochs | 4.390 | 2.780 | 18.092 | 24.373 | 10.285 |
| Selector, 6 epochs, automatic weight 12 | 4.489 | 3.178 | 15.653 | 21.505 | 8.379 |
| Selector, 18 epochs, automatic weight 4 | 4.227 | 2.851 | 15.940 | 22.091 | 8.295 |
| Selector, 18 epochs, fixed weight 12 | 4.400 | 3.104 | 15.438 | 21.359 | 8.079 |

The middle block's automatic sweep preferred weight 4 after the temporal expert improved. This configuration would fail the unusual-hour guard on all three later blocks and fall back to persistence. The table reports the candidate before fallback. Repeating the earlier weight of 12 holds the rare-event objective fixed. It passed all three times, dispatching spatial Mamba on 19,687, 22,688 and 28,153 validation links. The new archive default therefore uses 18 temporal epochs and weight 12 as a challenger. The replay keeps automatic tuning available.

The remaining speedup error is important. Even the selected configuration trails persistence when traffic is unusually fast. Further training might help, but the experiment does not isolate every cause of error. The 18-epoch threshold is a tested budget, not a proven optimum. The three seeds share one period. Future validation is essential, especially after a post hoc comparison. These measurements do not assess the separate five-minute ST-Mamba model or establish performance in India.

## Forecasting the direction of change

The independent three-way tree classifier scored 0.0807 multiclass Brier loss against 0.1939 for constant training frequencies. Slowdown average precision was 0.637 at 5.82% prevalence and speedup average precision was 0.937 at 4.69% prevalence. This classifier uses the same inputs regardless of temporal budget. Repetition gives no independent confirmation. The release check requires at least 50 training and 30 validation examples in each class and lower Brier loss overall and in both tails. This cannot guarantee calibration in every city.

## Replay

Set TRAFFIC_NPZ to the prepared local archive. The following commands recreate the three runs for one seed. Repeat with 43 and 44. Retain all reports and compare like-for-like rows.

```bash
export OMP_NUM_THREADS=2 OPENBLAS_NUM_THREADS=2 MKL_NUM_THREADS=2
python -m experiments.hourly_replay "$TRAFFIC_NPZ" --seed 42 --mamba-epochs 6
python -m experiments.hourly_replay "$TRAFFIC_NPZ" --seed 42 --mamba-epochs 18
python -m experiments.hourly_replay "$TRAFFIC_NPZ" --seed 42 --mamba-epochs 18 --outlier-weight 12
```
