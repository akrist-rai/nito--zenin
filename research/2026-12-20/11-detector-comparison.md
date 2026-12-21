# Detector comparison: ShareCusum vs ShareMonitor

Reproduce: `python -m experiments.detector_compare` (about 4 s; the per-detector pooled onsets are printed to stderr). Both detectors see identical simulated counts. Threshold sweeps: `python -m experiments.detector_compare --sweep 7 8 9 [--warmup N] [--reference p]`.

## Setup

- Reference cohort: Binomial(n, p) choices per window; n in (15, 20, 40); shifts 0.40->0.24 and 0.40->0.18.
- Change trials: 200 per cell (seeds 1000-1199), 40 windows at 0.40, then the new share; miss = no alert within 40 windows after the change; delay = windows from the change (1 = first changed window) to the first alert, median over detected trials.
- False alarms: stationary runs at p = 0.40, alert onsets per 1,000 windows, at the same n, **pooled over 14 blocks** of 20 seeds x 2,000 windows (block bases 0, 100, 200, 300, 1000, 1020, ..., 1180). One block alone is too noisy to compare detectors: the same detector's block counts range 2-23 (ShareCusum, n=20) and 5-20 (ShareMonitor, n=20). The false-alarm column is shown next to delay and miss for both detectors.
- ShareCusum: threshold 8.0 nats, drop 0.6 (p1 = 0.6 p0), warmup 20 windows (p0 learned from them). ShareMonitor: defaults, unchanged.

## Result

| n | shift | detector | median delay (windows) | miss rate | false alarms / 1,000 windows |
|---:|---|---|---:|---:|---:|
| 15 | 0.40->0.24 | ShareMonitor | never detects | 100.0% | 0.00 |
| 15 | 0.40->0.24 | ShareCusum | 8 | 0.0% | 0.36 |
| 15 | 0.40->0.18 | ShareMonitor | never detects | 100.0% | 0.00 |
| 15 | 0.40->0.18 | ShareCusum | 5 | 0.0% | 0.36 |
| 20 | 0.40->0.24 | ShareMonitor | 8 | 34.5% | 0.35 |
| 20 | 0.40->0.24 | ShareCusum | 7 | 0.0% | 0.26 |
| 20 | 0.40->0.18 | ShareMonitor | 4 | 1.0% | 0.35 |
| 20 | 0.40->0.18 | ShareCusum | 4 | 0.0% | 0.26 |
| 40 | 0.40->0.24 | ShareMonitor | 5 | 75.5% | 0.01 |
| 40 | 0.40->0.24 | ShareCusum | 4 | 0.0% | 0.19 |
| 40 | 0.40->0.18 | ShareMonitor | 4 | 14.5% | 0.01 |
| 40 | 0.40->0.18 | ShareCusum | 2 | 0.0% | 0.19 |

Pooled stationary onsets per 20 x 2,000-window block (40,000 windows) and the implied ARL0 (mean windows between onsets):

| n | detector | mean onsets / block | min-max | ARL0 (windows) | meets ARL0 >= 2,000 |
|---:|---|---:|---|---:|---|
| 15 | ShareMonitor | 0.0 | 0-0 | no alerts possible (< 20 choices) | n/a |
| 15 | ShareCusum | 14.2 | 5-25 | 2,814 | yes |
| 20 | ShareMonitor | 13.9 | 5-20 | 2,872 | yes |
| 20 | ShareCusum | 10.6 | 2-23 | 3,784 | yes |
| 40 | ShareMonitor | 0.3 | 0-1 | 140,000 | yes |
| 40 | ShareCusum | 7.6 | 2-14 | 5,234 | yes |

At the pinned threshold 8.0 the expected ShareCusum onsets per block are 10.6 at n=20 and 14.2 at n=15, both under the 20-onset budget in expectation (individual blocks reach 23 and 25, so a single 20-seed block can still exceed it by chance; the pinned test block 0-19 gives 9 at n=20). At n=20 ShareCusum alarms slightly less often than ShareMonitor (10.6 vs 13.9 onsets per block), so its miss/delay advantage there is not bought with more alarms. I do not call the detectors "matched": the difference is within block-to-block noise, and the two false-alarm rates are only comparable in order of magnitude.

At n = 15 ShareMonitor returns None for every window (fewer than 20 choices), so it never alerts, has no false alarms and misses 100%.

### Why ShareMonitor misses so many 0.40->0.24 drops, and why n=40 is not at comparable false alarms

ShareMonitor's low condition is `share < 0.45 x expected` (< 0.18 for p0 = 0.40), and it needs two consecutive lows. A drop to 0.24 is above that line by design, so detection depends on binomial noise pushing a window below 0.18, plus `expected` drifting down while the monitor is neither alerting nor low (which lowers the line further). The miss rate is therefore a structural property of the rule, and it grows with n: at n = 40 windows scatter less (sd 0.077 vs 0.11 at n = 20), a 0.24 share almost never falls below 0.18, so misses rise to 75.5% and false alarms fall to 0.01 per 1,000 windows. The n = 40 rows are for that reason not at comparable false-alarm levels (ShareMonitor 0.01 vs ShareCusum 0.19); ShareMonitor's lower alarm rate there comes from the same mechanism that causes its misses, not from a tuned operating point. The audit's ~81% misses for ShareMonitor differ from the 34.5% here (n = 20) because horizon and warm-up definitions differ; compare within this table only.

## How the threshold was calibrated

Sweep `python -m experiments.detector_compare --sweep 7 8 9` (n = 20 and n = 15, warmup 20; pinned = seeds 0-19, pooled = 14 blocks):

| n | threshold | pinned onsets | pooled onsets / block | ARL0 | median delay | misses / 200 |
|---:|---:|---:|---:|---:|---:|---:|
| 20 | 7 | 18 | 20.7 | 1,931 | 6 | 0 |
| 20 | **8 (pinned default)** | 9 | 10.6 | 3,784 | 7 | 0 |
| 20 | 9 | 3 | 6.1 | 6,512 | 8 | 0 |
| 15 | 7 | 24 | 29.1 | 1,376 | 8 | 0 |
| 15 | **8 (pinned default)** | 11 | 14.2 | 2,814 | 8 | 0 |
| 15 | 9 | 7 | 8.4 | 4,746 | 10 | 1 |

(ShareMonitor at n=20: pinned 17, pooled 13.9 per block, blocks [17, 14, 20, 20, 10, 14, 16, 11, 14, 15, 11, 18, 5, 10].)

Findings:

1. Threshold 7 passed the 20-onset limit on the pinned seeds only (18) but its pooled mean is 20.7 onsets per block at n = 20 (ARL0 about 1,930, below the 2,000 target) and 29.1 at n = 15 (ARL0 about 1,380). The first pin on one block was optimistic. Threshold 8 is the smallest integer threshold that meets ARL0 >= 2,000 in expectation at both n = 20 (3,784) and n = 15 (2,814). The price is one window of delay at n = 20 (median 7, not 6); the delay <= 6 figure from the audit was at a false-alarm level not held to this target.
2. With the original `warmup=6` the targets cannot be met together: at threshold 8, warmup 6 gives 38.9 onsets per block (ARL0 about 1,030) and 2.5% misses; threshold 10 gives 19.4 onsets (ARL0 about 2,070), median delay 8 and 2.5% misses. A p0 learned from 6 x 20 = 120 choices has sd about 0.045, so a run that learned p0 = 0.32 sees 0.24 as only a 25% drop. The default `warmup` is therefore 20.
3. With a known reference p0 = 0.40 and threshold 8, pooled onsets are 2.2 per block (ARL0 about 18,000), delay 6, 0 misses. Pass `reference=` when a long-run share is available.
4. The threshold was not tuned per n. At n = 15 the ARL0 target is met (2,814) but with the least margin; at n = 15 the median delay is 8 windows (0.24) and 5 windows (0.18).
