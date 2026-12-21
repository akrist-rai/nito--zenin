# Combiner ladder V4 / V5 on the METR-LA validation block

Code: `experiments/stack_ladder.py` (`evaluate_ladder`, `paired`), tests in `tests/test_stack_ladder.py`.
Real-data run: **done**, once per configuration, seed 0, nothing re-run or re-chosen after seeing numbers.

## What was run
* Data: the harness caches from `research/2026-12-20/eval/README.md` (bank rebuilt earlier this session; the repo checkpoints
  `stmamba-seed1` and `directed_mlp-seed1` dumped by `dump_repo_models.py`, ~1.5 min). **Validation block only**
  (METR-LA rows 23,990-27,416; 3,404 windows, 13 days). The sealed test block (row 27,417 onward) was not read.
  Raw zeros were turned into NaN before scoring (7.0% of target elements are missing).
* Experts and horizons (both configurations were run once; the pair run was added alongside the four-expert run):
  1. the brief's four experts (directed MLP, ST-Mamba, ridge, HistGB-L1) at +15/+30/+60 min, because the HistGB bank only
     produces those three horizons;
  2. the MLP/ST-Mamba pair at all 12 horizons, added only so the numbers sit next to report 14's 80/20 blend and learned soft weights.
* `stack`: weights per horizon on a 0.05 simplex grid minimising mean absolute error, fitted on the other folds' days
  (4 contiguous day blocks, 3-4 days each, no purge). `const_blend`: one weight vector for all horizons chosen on all 13 days,
  so it is in-sample and optimistic. Intervals: 95% day-block bootstrap (2,000 resamples), differences are rung minus reference
  so negative = better. All 3,404 windows are scored (report 14 dropped the first 12, hence its ST-Mamba MAE of 2.807 vs 2.816 here).

## Results (MAE in mph; difference to always-ST-Mamba with 95% interval)
Pair, 12 horizons (comparable to report 14):

| rung | MAE | vs ST-Mamba |
|---|---|---|
| MLP | 2.952 | +0.135 [+0.063, +0.202] |
| ST-Mamba | 2.816 | 0 |
| equal (V4) | 2.827 | +0.011 [-0.020, +0.040] |
| stack (V5) | 2.805 | -0.012 [-0.021, +0.000] |
| const blend (in-sample) | 2.804 | -0.012 [-0.022, -0.000] (weight 0.2 MLP / 0.8 ST-Mamba) |

Four experts, +15/+30/+60 min:

| rung | MAE | vs ST-Mamba |
|---|---|---|
| MLP | 3.019 | +0.145 [+0.069, +0.213] |
| ST-Mamba | 2.873 | 0 |
| ridge | 3.639 | +0.766 [+0.621, +1.001] |
| HistGB-L1 | 3.121 | +0.248 [+0.167, +0.330] |
| equal (V4) | 3.007 | +0.134 [+0.071, +0.224] |
| stack (V5) | 2.857 | -0.017 [-0.032, +0.006] |
| const blend (in-sample) | 2.856 | -0.018 [-0.032, +0.001] (MLP 0.10, ST-Mamba 0.75, ridge 0, HistGB 0.15) |

## Reading
* **`equal` does not beat always-ST-Mamba.** With the pair it is +0.011 (interval spans 0); with four experts, where two are
  clearly weaker, it is +0.134 and the interval excludes 0 on the wrong side. An unweighted mean is only useful when the
  experts are comparable.
* **`stack` agrees with the fixed blend and with report 14.** Stack minus ST-Mamba is -0.012 (pair) and -0.017 (four experts);
  report 14's 80/20 blend and learned soft weights were -0.012 and -0.013. Stack minus the in-sample constant blend is
  +0.0003 [-0.002, +0.003] and +0.001 [-0.004, +0.006]: indistinguishable, even though the constant blend had the advantage of
  being fitted on all days. Neither interval against ST-Mamba is clearly away from 0 (pair: upper end 0.000; four experts: +0.006).
* The stack puts ridge at weight 0 in every fold and 9-18% on HistGB; MLP weight falls with horizon (0.39 at +5 min to 0.09 at
  +60 min in the pair run), i.e. the horizon-wise weights follow the same pattern as the single 80/20 weight.
* So the combiner question stays where report 14 left it: a ~0.01-0.02 mph gain from blending, that a fixed weight already gets.

## Caveats
One 13-day validation block, one seed, one bootstrap seed, so the intervals are optimistic (they ignore weather, season and
training-seed variation). The checkpoints' epoch was chosen on this same validation block, so ST-Mamba and the MLP are
favoured relative to a fresh block. Each fold's stack weights are fitted on 9-10 days. The four-expert run uses only
three horizons. Nothing here is a statement about the sealed test block.

## Reproduce
The harness this relies on (`dump_repo_models.py`, `build_bank.py`, `bank_io`, and the eval README) is **not tracked in this repository**; the snippet cannot be run from a clean checkout alone.

`dump_repo_models.py` as in the eval README (run from this worktree with the main checkout's `.venv` python, `--runs`
pointing at its `output/kaggle/validation-2026-12-17`), bank caches from `build_bank.py`, then (scratch caches, `python -I`):
```python
import sys; sys.path[:0] = ["<worktree>", "<eval dir>"]
import numpy as np
from bank_io import Bank
from experiments.stack_ladder import evaluate_ladder, paired
B = Bank(f"{CACHE}/bank_metrla_val.npz", f"{CACHE}/metrla_val_repo_preds.npz")
truth = np.where(B.Y > 0, B.Y, np.nan)               # zeros are 'missing'
for names, hs in ((["mlp", "stmamba"], range(1, 13)), (["mlp", "stmamba", "ridge", "hgb"], [3, 6, 12])):
    h = [x - 1 for x in hs]
    r = evaluate_ladder({n: B.points[n][:, h] for n in names}, truth[:, h], B.day_idx, seed=0)
    for k in r["rungs"]: print(k, r["rungs"][k]["mae"], paired(r, k, "stmamba", seed=0))
```
