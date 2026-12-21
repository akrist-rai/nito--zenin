---
title: Train on Kaggle
description: Run a benchmark, save progress and resume compatible checkpoints.
group: Guides
order: 20
---

For Indian bus feeds, mapped controls, petrol scenarios and the private CPU watcher, see the [India system design](/docs/india-system/). This page covers the separate fixed-network experiments.

Use `notebooks/kaggle_research.ipynb`. It defaults to `stmamba_risk`. The original METR-LA run reached 2.816 mph validation MAE and stopped after 47 epochs. Its best weights came from epoch 17. The bundled public API model remains synthetic.

**Starting from the first training cycle** — Attach the new source ZIP and the previous private output. Set `PREPARED_DATA` to the full mounted path of its `traffic.npz` file. Leave `RESUME_OUTPUT` empty and keep `EVALUATE_TEST=False`. This reuses exactly the same observations and starts new weights. Skip the raw data steps below when using this option. Save the original source and checkpoints separately.

## Hourly expert comparison

Set `RUN_HOURLY_REPLAY=True` in the research notebook to include the separate chronological hourly comparison on METR-LA. The output is `hourly-replay.json`. This does not attach US weights to Indian cities. The private India notebook collects one observation, while the archive host fits and checks its own policy when sufficient hourly history is available.

## 1. Upload the prepared code

The ready-to-upload file is `output/kaggle/nito-kaggle-source.zip`. After changing Python code, rebuild it from the repository root:

```bash
python3 scripts/package_kaggle.py
```

In Kaggle, create a **private Dataset** named something like `nito-source`, upload that ZIP, and create a version. Kaggle may unpack it; the notebook accepts both the extracted folder and the ZIP. This bundle includes your current local Python files, the notebook, and source checksums. No GitHub push is required.

## 2. Attach real data

Obtain **`metr-la.h5`** from the dataset link in the [original DCRNN repository](https://github.com/liyaguang/DCRNN#data-preparation). Get **`adj_mx.pkl`** from its [sensor graph directory](https://github.com/liyaguang/DCRNN/blob/master/data/sensor_graph/adj_mx.pkl). Record the source and check its data-use terms. Load adjacency pickles only from a trusted source.

Create a separate private Kaggle Dataset containing those two files, or attach a documented existing Dataset with the original files. Do not substitute `train.npz`, `val.npz`, or `test.npz` from a pre-windowed release. Distances are not required for forecasting.

## 3. Import the notebook

Create a Kaggle Notebook and use **File → Import Notebook** (or the import/upload control) to upload `notebooks/kaggle_research.ipynb`. Add both the source Dataset and the METR-LA Dataset through **Add Input**. Copy the actual mounted file paths from the input panel; dataset slugs and nested folders vary.

## 4. Configure the runtime

Choose an available **GPU accelerator** and enable **Internet** for dependency installation. Check the quota and session limit displayed in your account. The trainer uses one CUDA GPU; selecting a two-GPU instance does not automatically parallelize training. The notebook preserves Kaggle's preinstalled PyTorch.

## 5. Edit the first code cell

| Setting | First real-data pilot |
| --- | --- |
| `H5` | Actual `/kaggle/input/.../metr-la.h5` path |
| `ADJ` | Actual `/kaggle/input/.../adj_mx.pkl` path |
| `SYNTHETIC` | `False` |
| `MODEL` | `'stmamba_risk'` for the new head or `'stmamba'` for its control |
| `LOSS`, `SENSOR_DROPOUT` | `'auto'`, `0.0` for the initial comparison |
| `STRESS_OUTAGE` | `True` for a second evaluation hiding the same 10% of sensors |
| `PREPARED_DATA` | Prior `traffic.npz` file for new runs, empty for raw data or exact resume |
| `SEED` | `1` |
| `EPOCHS` | `60` total, patience `8`. Use `1` for a timing check |
| `BATCH`, `D_MODEL`, `LAYERS` | `16`, `32`, `2` |
| `MAX_TRAIN_SECONDS` | `3 * 60 * 60`, only if comfortably below your available session time |
| `REQUIRE_GPU` | `True` |
| `RESUME_OUTPUT` | `''` for the first run |
| `EVALUATE_TEST` | `False` |
| `EXPORT_CANDIDATE` | `False` initially |

Keep `SOURCE_DIR=''` for automatic discovery of one attached bundle. If several bundles are attached, set it to the exact folder containing `experiments/legacy/train.py` and `source-manifest.json`. Set `SOURCE_ZIP` only if necessary. Keep `TIMEZONE` consistent with the dataset metadata; naive timestamps are treated as source wall time.

For a quick synthetic check, set `SYNTHETIC=True`; real-data files are then unnecessary. CPU checks additionally need `REQUIRE_GPU=False`.

## 6. Start the version you can leave running

1. Click **Save Version**.
2. Select **Save & Run All**, which starts a fresh run from the first cell.
3. Confirm the GPU setting for that version if Kaggle shows advanced options.
4. Start the save/run and wait until that version is queued or running in Kaggle's activity/status view.
5. You can now **close the tab or shut down your laptop**. Kaggle executes the saved version on its servers.

Ordinary interactive **Run All** and **Quick Save** are different actions. [Kaggle's notebook documentation](https://www.kaggle.com/docs/notebooks) describes the fresh-session execution and output snapshot; [Kaggle's background-training discussion](https://www.kaggle.com/general/232625) confirms closing the browser after Save & Run All. GPU availability, quota, and execution limits still apply; a background job is not unlimited.

![Kaggle lifecycle: upload, saved background run, completed output, then resume](/learning/diagrams/kaggle.svg)

## 7. Return and download the result

Open your notebook's saved versions/activity view, inspect the status and logs, then open **Output** when the version has completed. Download **`nito-training-output.zip`**. Also retain the original source ZIP.

```text
nito-output/
  traffic.npz                  exact prepared dataset for resume
  data-provenance.json          source paths and data checksums
  source-manifest.json          exact Python source identity
  environment.txt              installed package versions
  run-summary.json             split, data kind, export status
  runs/stmamba_risk-seed1/
    best.pt                    best validation weights
    last.pt                    full resumable training state
    config.json                architecture, data hash, scaler, seed
    log.csv                    epoch / loss / validation MAE
    progress.json              epochs, best weight hash, stopping state and cost
    val-outage-0.1-42-metrics.json  fixed outage experiment
    console.log                runtime and training diagnostics
    val-metrics.json            neural forecast metrics
    val-references.json         persistence + historical average
  artifacts/stmamba_risk-seed1/      only when export was requested
```

A file written inside a running session is not yet a durable saved output. Do not assume a platform timeout, forced cancellation, or failed run preserves the latest checkpoint. Prefer shorter successful versions and download their output.

## 8. Resume for more epochs

1. Extract `nito-training-output.zip` locally. Upload the complete `nito-output` folder as a private Kaggle Dataset, or attach the completed notebook version as input if available.
2. Attach that saved output and the **same source bundle** to a fresh notebook version.
3. Clear `PREPARED_DATA`. Set `RESUME_OUTPUT` to the folder containing `traffic.npz` and `runs/`, or a matching flat output with the new progress record. Use the original source and notebook for older checkpoints.
4. Keep the same model, seed, batch, width, layers, learning rate, loss, sensor dropout, patience, data kind and split. The notebook copies the saved files into writable storage and restores `last.pt`.
5. Set `EPOCHS=5` after a one-epoch pilot. This means **five epochs total**, so four remain. Later use `20` or the declared experiment cap.
6. Set a suitable time budget and use **Save Version → Save & Run All** again.

The time budget is checked between complete epochs. It predicts whether another epoch fits using previous epoch duration with a margin. The first epoch always runs, and runtimes can vary: leave time for setup, evaluation and output saving. Early-stopped runs stay stopped on resume.

## 9. Run comparisons and freeze the recipe

Run one model and seed per saved version. Pair `stmamba` with `stmamba_risk`, then compare `directed_mlp` with `directed_risk`. Use seeds 1, 2 and 3 and repeat with `local_mlp` for a graph-free comparison. Include `linear`, `identity_mlp` and `gru` as controls. For a matched point-loss experiment set `LOSS='mae'` on models without a risk head. Use `SENSOR_DROPOUT=0.05` as a separate robustness experiment.

After downloading, run `python -m experiments.compare path/to/run1 path/to/run2` with each folder containing config.json and val-metrics.json. The comparison uses the common seeds and reports paired changes relative to the first recipe. `below_35_mph.from_50_plus` measures probabilities for forecasts made when current speed is at least 50 mph. Lower Brier scores are better. Check false alarms alongside recall. These thresholds are exploratory and do not identify incidents.
 Compare validation metrics with persistence and historical average. Keep comparable budgets and report actual completed epochs. A pilot is not a full benchmark.

After choosing the recipe using validation, run its frozen checkpoint with `EVALUATE_TEST=True` and an already-completed epoch cap so it does not train further. Set `EXPORT_CANDIDATE=True` to create an ONNX candidate with a manifest, model card and numerical parity results. Check `export_status` in `run-summary.json`; an export failure is recorded while preserving training outputs. Inspect the logged CUDA parity test as well. Export does not deploy or prove real-world quality.

Use the separate `CALIBRATION_SPLIT=True` protocol for uncertainty calibration research. The default exported intervals remain nominal. Follow `research/2026-12-14/experiment-plan.md` for the full evaluation and release criteria.

## If something fails

| Symptom | Action |
| --- | --- |
| No source bundle found | Attach the code Dataset; set `SOURCE_DIR` or `SOURCE_ZIP` to its exact path. |
| Input file missing | Copy mounted paths from Kaggle's input panel into `H5` and `ADJ`. |
| CUDA unavailable | Enable an available GPU and check your quota. |
| CUDA out of memory | Start a new run with smaller `BATCH` (for example `8`); do not change it during an exact resume. |
| Resume config/data/source mismatch | Restore the original full output and exact source ZIP; do not delete the check. |
| Run already reached early stopping | Evaluate the existing best model; a new experiment requires a new run. |
| Export failed | Check logs and `export_status`; the saved training run can be exported separately. |
| Time limit reached | Resume from a successfully saved output, lower the next total cap, and reserve more margin. |
| Scores look unrealistically good | Check `data_kind`, units, time split, missing mask and reference scores before reporting. |

## Continue visually

Open [the system atlas](/docs/system-atlas/) or [video topics](/docs/video-topics/). The standalone `index.html` contains all three guides and rendered diagrams for offline viewing.
