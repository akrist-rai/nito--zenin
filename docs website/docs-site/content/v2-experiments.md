---
title: v2 phase 1
description: Embeddings, conformal calibration and multi-seed runs, with a negative result on the embeddings.
group: Evidence
order: 7
---

## What was added

Phase 1 of the roadmap added three things: a `stmamba_emb` model with STAEformer-style embeddings (time of day, day of week and a free time×node table), a conformal wrapper for the Laplace head, and a three-seed comparison at an equal training budget.

All runs are on the synthetic world, on CPU, with 6 epochs of 100 batches each. Absolute errors are therefore higher than on the Results page.

## Embeddings did not help here

Test MAE in mph, mean ± std over 3 seeds.

| Model | Params | 15 min | 30 min | 60 min |
|---|---|---|---|---|
| `stmamba` (v1) | 20,089 | 1.432 ± 0.012 | 1.523 ± 0.046 | 1.725 ± 0.065 |
| `stmamba_emb` | 52,569 | 1.696 ± 0.127 | 1.825 ± 0.152 | 2.064 ± 0.189 |

The embedding model was worse on all three seeds at every horizon, by 0.26 to 0.34 mph in paired comparisons. Likely causes are 2.6 times the parameters under a tiny training budget, and a synthetic world already explained by the time features. This is not evidence against the idea on real data. Under the roadmap's phase 1 gate, v2 has not yet beaten v1.

## Conformal calibration

The wrapper scales the Laplace interval by a per-horizon multiplier fitted on the validation split (split conformal), or updated online (adaptive conformal inference, or ACI).

| Setting | Raw Laplace | Split conformal | ACI |
|---|---|---|---|
| Clean test split | 0.805 | 0.798 | 0.800 |
| After a 15% speed shift, 2nd half | 0.011 | 0.011 | 0.784 |

Numbers are coverage of an 80% interval for the full model. On clean data the Laplace head is already calibrated, so split conformal adds nothing. After a shift, raw and split intervals collapse. ACI holds coverage, but its intervals become about 20 mph wide on average, against about 4.5 mph before.

:::warning
The shift is a perturbation injected into the test labels, not real drift. ACI here updates with a 12-step label delay.
:::

## Reproduce

```bash
bash run_seeds.sh
python multiseed_eval.py
python conformal_eval.py --run stmamba --shift 0.85
```
