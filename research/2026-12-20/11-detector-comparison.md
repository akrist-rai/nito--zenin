# Detector comparison: ShareCusum vs ShareMonitor

Reproduce: `python -m experiments.detector_compare` (about 1 s). Both detectors see identical simulated counts.

## Setup

- Reference cohort: Binomial(n, p) choices per window; n in (15, 20, 40); shifts 0.40->0.24 and 0.40->0.18.
- Change trials: 200 per cell (seeds 1000-1199), 40 windows at 0.40, then the new share; miss = no alert within 40 windows after the change; delay = windows from the change (1 = first changed window) to the first alert, median over detected trials.
- False alarms: 20 seeds (0-19) x 2,000 windows at p = 0.40, alert onsets per 1,000 windows, at the same n. Shown next to delay and miss for both detectors.
- ShareCusum: threshold 7.0 nats, drop 0.6 (p1 = 0.6 p0), warmup 20 windows (p0 learned from them). ShareMonitor: defaults, unchanged.

## Result

| n | shift | detector | median delay (windows) | miss rate | false alarms / 1,000 windows |
|---:|---|---|---:|---:|---:|
| 15 | 0.40->0.24 | ShareMonitor | never detects | 100.0% | 0.00 |
| 15 | 0.40->0.24 | ShareCusum | 8 | 0.0% | 0.60 |
| 15 | 0.40->0.18 | ShareMonitor | never detects | 100.0% | 0.00 |
| 15 | 0.40->0.18 | ShareCusum | 5 | 0.0% | 0.60 |
| 20 | 0.40->0.24 | ShareMonitor | 8 | 34.5% | 0.42 |
| 20 | 0.40->0.24 | ShareCusum | 6 | 0.0% | 0.45 |
| 20 | 0.40->0.18 | ShareMonitor | 4 | 1.0% | 0.42 |
| 20 | 0.40->0.18 | ShareCusum | 4 | 0.0% | 0.45 |
| 40 | 0.40->0.24 | ShareMonitor | 5 | 75.5% | 0.03 |
| 40 | 0.40->0.24 | ShareCusum | 3 | 0.0% | 0.45 |
| 40 | 0.40->0.18 | ShareMonitor | 4 | 14.5% | 0.03 |
| 40 | 0.40->0.18 | ShareCusum | 2 | 0.0% | 0.45 |

ShareMonitor returns None for every window with fewer than 20 choices, so at n = 15 it never alerts (0 false alarms, 100% misses). ShareCusum's false-alarm rate (0.45 per 1,000 at n = 20, which is 18 onsets in 40,000 windows) sits next to ShareMonitor's 0.42 (17 onsets), so the n = 20 comparison is at matched false-alarm level. At n = 40 ShareMonitor is more conservative (0.03) and the rows are not at matched false alarms; its 75.5% miss rate there is partly bought with that.

## How the threshold was calibrated

`python -m experiments.detector_compare --sweep 6 7 8 9 10` at n = 20 (onsets on pinned seeds 0-19, then three unseen blocks of 20 seeds, base 100/200/300):

| warmup / reference | threshold | onsets (seeds 0-19) | unseen blocks | median delay | misses /200 |
|---|---:|---:|---|---:|---:|
| 20, learned | 6 | 42 | 56, 64, 41 | 5 | 0 |
| 20, learned | **7 (pinned)** | **18** | 30, 40, 20 | 6 | 0 |
| 20, learned | 8 | 9 | 16, 23, 8 | 7 | 0 |
| 20, learned | 10 | 1 | 6, 12, 3 | 9 | 0 |
| 6, learned (brief default) | 7 | 97 | 92, 32, 102 | 6 | 3 |
| 6, learned (brief default) | 10 | 22 | 44, 4, 32 | 8 | 5 |
| known p0 = 0.40 | **7** | 9 | 5, 10, 8 | 6 | 0 |
| known p0 = 0.40 | 8 | 5 | 1, 5, 2 | 6 | 0 |

Findings:

1. The smallest threshold that meets the 20-onset limit on the pinned seeds while also meeting delay <= 6 and 0 misses is 7.0 (with warmup 20). 6 gives 42 onsets; 8 gives delay 7.
2. With the brief's `warmup=6` the targets cannot be met together: 20 onsets needs threshold about 10, giving delay 8 and 2.5% misses, because a p0 learned from 6 x 20 = 120 choices has a standard deviation of about 0.045, so a run that learned p0 = 0.32 sees 0.24 as only a 25% drop. Learning from 20 windows removes the misses and a known reference removes it entirely. The default `warmup` is therefore 20, not 6.
3. The ARL0 >= 2,000 claim holds on the pinned seeds (18 onsets) but not robustly with a learned p0: the unseen blocks give 20-40 onsets (ARL0 about 1,000-2,000). With a known reference, threshold 7 gives 5-10 onsets on all four blocks. Pass `reference=` when a long-run share is available.
4. The n = 15 and n = 40 false-alarm figures are measured at the same threshold; they were not tuned per n.
5. The audit quoted ~81% misses for ShareMonitor at 0.40->0.24; this harness measures 34.5% at n = 20 with a 40-window horizon. The definitions differ (horizon, warm-up length), so compare detectors within this table only.
