---
title: Reproduce
date: Dec 21, 2026
group: Evidence
order: 15
status: {tag:measured} {tag:simulated}
decisions: D47, D54
---

::tldr Every simulated number on this site comes from a command you can run on a laptop CPU in seconds to minutes, with fixed seeds; the forecasting numbers need the METR-LA data and a GPU or a hosted notebook to retrain, or the saved evaluation caches to re-score. This page lists the commands, the seeds, the pinned library versions and what each command should print, and says which parts cannot be reproduced from the repository alone.

:::metrics
40 | seeds (100 to 139) behind every coordination average | simulated | #coordination |
4 | seconds to rerun the detector comparison | simulated | #detector |
2,000 | bootstrap resamples behind each interval | simulated | #coordination |
0 | GPUs needed for anything except retraining the forecasters | measured | #forecasting |
:::

:::steps From a clean checkout
Python 3.12 | `python -m pip install -r requirements-dev.txt` (the API, India and test dependencies). | measured
Python tests | `python -m pytest`: includes `tests/test_site_numbers.py`, which re-runs the replay and checks the numbers this site quotes. | measured
The guide | In `nito-zenin/`: `bun install --frozen-lockfile`, then `bun test`, `bun run check` and `bun run build` (Bun 1.3 and Node 22.17 or later). | measured
Generated charts | `python nito-zenin/tools/export_technical_data.py sim` rewrites the detector, allocator, worked-example and API data. | simulated
:::

## Coordination {#coordination}

:::matrix Commands for the coordination numbers
| Result | Command | Seeds | Expect |
|---|---|---|---|
| 9.09% and 0.18%, delay scenario | `python -m controllers.replay --start-seed 100 --seeds 40` | 100 to 139 | 9.09% against the herd, 0.18% against softmax riders, 35 of 40 better |
| Heavy load | the same with `--demand 90` or `--demand 120` | 100 to 139 | 6.96% and 8.55% against softmax riders |
| Temperature sweep | `python -m experiments.logit_sensitivity` | 100 to 139, 2,000 bootstrap draws | 5.22%, 2.76%, 0.18%, −0.05%, 0.06%, 0.16% |
| Seed 7 totals | `GET /api/coordination/replay?seed=7` | 7 | 6,918, 6,263 and 6,258 vehicle-minutes |
| Herding toy | `python -m experiments.herding_providers` | 40 seeds | 33 of 100 trips on the fast road under one allocator |
:::

## Detector {#detector}

:::matrix Commands for the detector numbers
| Result | Command | Expect |
|---|---|---|
| Misses, delay, false alarms | `python -m experiments.detector_compare` | ShareCusum misses 0%, ShareMonitor 34.5% at 20 choices |
| Threshold sweep | `python -m experiments.detector_compare --sweep 5 6 7 8 9 10` | 20.7, 10.6 and 6.1 onsets per block at 7, 8 and 9 |
| The trace on the detector page | `python nito-zenin/tools/export_technical_data.py sim` | alarm at window 43 for seed 1000 |
:::

## Forecasting {#forecasting}

:::matrix What the forecasting numbers need
| Step | Command | Needs | Status |
|---|---|---|---|
| Train ST-Mamba | `python train.py --model stmamba --data <METR-LA npz> --seed 42` | METR-LA and a GPU, or a hosted notebook | measured: one run per model |
| Multi-seed check | `bash run_seeds.sh` | CPU, hours; equal-budget short runs | simulated |
| Re-score the curves | `python nito-zenin/tools/export_technical_data.py eval --cache <dir>` | the saved prediction caches of report 14 | measured |
| The evaluation harness | report 14's `eval/` scripts | they live with the research notes, not in the repository | not-built: not committed |
:::

## Pinned versions {#versions}

:::matrix Versions from the requirement files and the lockfile
| Package | Version | Where |
|---|---|---|
| Python | 3.12 | `Dockerfile`, CI |
| fastapi / uvicorn / pydantic | 0.168.0 / 0.56.0 / 2.14.4 | `requirements-api.txt` |
| numpy / onnxruntime | 2.5.5 / 1.32.0 | `requirements-api.txt` |
| xgboost | 3.1 or later, below 4 | `requirements-india.txt` |
| torch | 2.2 or later (training only) | `requirements-india.txt` |
| koa / svelte / @sveltejs/kit / vite | 3.3.1 / 5.63.0 / 3.5.3 / 8.4.5 | `package.json`, `bun.lock` |
| bun / node | 1.3.9 / 22.17 or later | `.github/workflows/docs.yml`, `package.json` |
:::

:::callout warning | What cannot be reproduced from the repository alone
- The Indian archive: the feed keeps no history and its terms grant no redistribution, so only counts are published.
- The METR-LA results need the data and the report 14 caches; the sealed test block has never been opened.
- Inference timings depend on the machine; report 03 used one shared laptop CPU.
:::

:::callout claim
- Reproducing a number reproduces a simulation or a measurement on Los Angeles data. It does not show an effect on a real city.
:::
