---
title: Train on Kaggle
description: Run small baselines first, preserve experiment state, and export a candidate for review.
group: Build
order: 13
---

## Start with a reproducible pilot

Open the [Kaggle research notebook](https://github.com/akrist-rai/nito--zenin/blob/main/notebooks/kaggle_research.ipynb). It walks through repository setup, trusted data attachment, preprocessing, training, validation and export. Use the GPU allocation available to your account; this project does not require paid compute.

The notebook has been syntax-checked locally. A full Kaggle execution and real-data results remain pending.

## Prepare data

Attach the trusted METR-LA source files and set their paths in the notebook. Record the source, permissions, checksum and calendar convention. The adjacency file is a Python pickle and should come only from a trusted release. The loader preserves source sensor order, directed relationships and timestamps.

For a plumbing check, select the synthetic option. Treat those results as synthetic throughout the report.

## Choose the experiment before the test

Begin with a linear model to measure run time and memory. Compare `linear`, `identity_mlp`, `gru` and `stmamba` with the same chronological split and a declared compute budget. Include persistence and train-only historical averages in the eventual study.

The identity-aware MLP is inspired by STID; it is not an exact reproduction. The point-only models use masked MAE, while the uncertainty heads use Laplace NLL. A matched-loss ablation is required before attributing differences entirely to architecture.

Use validation data for selection. Open the test evaluation only after the recipe is frozen. The dedicated uncertainty study uses a separate calibration partition; it is a different protocol from the point-forecast comparison.

## Save and resume

Save the complete run folder as Kaggle output before a session ends. Keep `last.pt`, `best.pt`, `config.json`, `log.csv`, the environment manifest and source revision together.

```bash
python train.py --data /kaggle/working/traffic.npz   --model linear --name linear-seed1   --runs-dir /kaggle/working/runs --seed 1 --epochs 20
```

To continue, use the same settings and add `--resume /kaggle/working/runs/linear-seed1/last.pt`. The epoch count is the total cap. Resume restores optimizer, scheduler, stopping state and random state; `--init` is a separate weights-only operation.

## Evaluate and export

The notebook uses `experiments.evaluate_run` to record observed-target metrics in raw mph. It then exports a candidate artifact and checks numerical agreement between PyTorch and ONNX Runtime. Exporting a checkpoint does not approve it for publication.

Run the CUDA parity test on Kaggle. Record the actual hardware, time and memory budget. Promote a model only after the experiment protocol and model-card gates pass.
