# Nito Zenin / Coordinated routing

**Can a navigation service reduce total time on the road by offering a small share of riders a different route, without creating a new bottleneck?**

Suppose two groups see the same shortcut. Each app predicts a fast trip, but the groups reach the same junction and queue together. Meanwhile riders on another corridor suddenly avoid route B. Is B blocked, or did preferences change? A useful routing system has to account for the traffic its own advice creates, respond to uncertain evidence and limit what it asks of an individual rider.

Nito Zenin is a prototype for opt-in routing across ride-hailing and navigation services. Ola, Uber, Rapido and Google Maps illustrate the intended use. There are no live platform integrations or rider instructions. Success means lower network-wide travel time, including people outside the service, with explicit checks on bottlenecks and detours.

## Try the Route lab

From the repository root, use Python 3.12 in a virtual environment, [Bun](https://bun.sh) 1.3 and Node 22.17 or later.

```bash
python -m pip install -r requirements-india.txt -r requirements-api.txt
(cd nito-zenin && bun install && bun run build)
python -m scripts.preview_sites --site-root nito-zenin
```

Open [Route lab](http://127.0.0.1:8787/lab/). It runs without city files. Compare a simulated delay with avoidance of a clear road. Move the slider through minute 7, then raise demand and watch what happens at junction J.

- **Learn recurring delays.** Estimate wait at arrival from past timestamps and observed waits without receiving a light schedule. A timing pattern alone cannot identify a signal's state or cause.
- **Detect changes.** Monitor the share of independent riders taking route B. A sustained fall triggers temporary caution while delay reports catch up.
- **Coordinate departures.** Reprice each candidate after each assignment, including delays imposed on others. Share capacity across trip groups, check detours and count any unavoidable overload.

Across 40 paired synthetic delay scenarios (seeds 100–139), coordination used **9.09% fewer vehicle-minutes** than a herd-by-construction baseline that sends every rider in a group to the same fastest route (better in 40 of 40 seeds). Against a softmax baseline, where uncoordinated riders choose routes by ETA with an assumed 30 s temperature that is not calibrated, the saving is only **0.18%** (better in 35 of 40 seeds); in the no-delay and route-shift scenarios it is 0.84% and 1.38%. Across assumed softmax temperatures of 5-300 s the delay-scenario saving ranges from +5.2% to -0.05% and changes sign at 60 s ([research/2026-12-20/22-logit-sensitivity.md](research/2026-12-20/22-logit-sensitivity.md)); the temperature has no real-data calibration, so no specific saving over ETA-choosing riders is claimed. Most of the gain over the fastest-only baseline comes from simply spreading riders rather than herding them onto one route: in the delay scenario, capacity-aware splitting alone recovers about 93% of the coordinated gain over fastest and the softmax baseline about 98% at 30 s, so coordination adds little beyond that. Reacting to avoidance of a clear road slightly increased time versus ignoring the warning. These are simulated outcomes on one small network. Citywide benefits remain unverified.

[Problem statement, method, evidence and local API](docs/learning/coordination.md) · [Run the map](docs/learning/trip-planner.md)

## Supporting data and forecasting work

The Indian map uses sampled bus corridors for a separate group-routing scenario with assumed capacity. The Los Angeles experiments benchmark speed forecasts. Neither dataset supplies the rapid route choices or signal observations used in the Route lab.

## Planner and guide

The [combined app](nito-zenin/README.md) (Koa server, Svelte pages, Bun; the Python service stays Python) serves the [trip planner](http://127.0.0.1:8787/planner/), [Route lab](http://127.0.0.1:8787/lab/) and [illustrated guide](http://127.0.0.1:8787/) on one port. Use the commands above to run them together. The planner reads saved bus observations, supports signal search, compares three route objectives and exports GeoJSON. GitHub Pages serves the separate [documentation site](deployment-documentation/app/README.md); the planner and lab need a Python host to do anything beyond their offline state.

The first-generation guide (`docs/nito-zenin/`) and planner (root `web/`) were retired. They stay retrievable from the git tag `legacy-sites-2026-12-20`. Use `python -m scripts.preview_sites --site-root nito-zenin` for the combined build.

Read the [design record](research/2026-12-17/forecast-and-product-plan.md) and the [training budget experiment](research/2026-12-17/training-budget.md). The hourly challenger trains spatial Mamba for 18 epochs with a 12-fold outlier weight in the selector. Separate event estimates require an improvement over historical frequencies on later local observations. Until then the map shows probabilities as unavailable.

Earlier work includes the [adaptive forecast design](research/2026-12-17/adaptive-architecture.md) and [three-seed evaluation](research/2026-12-17/hourly-results.md). The hourly selector compares local and graph MLPs, residual trees, sparse spatial Mamba, persistence and a calendar profile. The Indian archive needs at least 72 eligible transitions and a validation win before activation.

## Indian city analysis

[System design and operating guide](docs/learning/india-system.md) · [Five-city results and research](research/2026-12-17/india.md) · [Private Kaggle CPU job](https://www.kaggle.com/code/akristrai12/nito-india-traffic)

The CPU workflow measures bus delay, distinguishes unusual and recurring slowdowns, joins mapped signals and raised traffic calming, ranks places for field review and compares time, distance and petrol scenarios. Each dashboard gives its source time. The public forecast API still uses synthetic weights.

```bash
python -m pip install -r requirements-india.txt
python -m scripts.india_overpass bengaluru  # Optional cached map
python -m india.pipeline --city bengaluru
```

Open `output/india/bengaluru/index.html`. The watcher defaults to importing a private India CPU job. Use `--mode local` to collect directly or `--launch` to run one private Kaggle version. The original checkpoint chain requires `--mode legacy`.

## Automatic model selection

The optional [XGBoost router](research/2026-12-17/request-routing.md) picks the directed risk MLP or ST-Mamba for each forecast request using the last hour of readings. On 373 later validation windows where either model could run, it used ST-Mamba 82 times and achieved 2.027 mph MAE. The decision and selected model appear in the API response under `routing`. These numbers cover only a subset of validation. A [matched replay](research/2026-12-17/india.md) also tests an expanded gate and a simple onset rule that used ST-Mamba 33 times at 2.032 mph MAE.

## METR-LA validation and the next training cycle

The first 207-sensor ST-Mamba run reached **2.816 mph validation MAE**, versus 3.850 for persistence and 4.316 for historical average. Its best weights came from epoch 17 of 47. Keep that checkpoint as the reference. The held-out test split is reserved for frozen models. [Read the validation audit, pilot comparisons and research rationale](research/2026-12-17/validation.md).

1. Upload the new source bundle and import the updated notebook. For an existing prepared dataset, set `PREPARED_DATA` to the attached `traffic.npz` file and leave `RESUME_OUTPUT` empty. This starts a **new** experiment on identical data.
2. Run `stmamba_risk` and `stmamba` under the same budget, seeds 1, 2 and 3. Use `directed_risk`, `directed_mlp` and `local_mlp` to measure the CPU cost and accuracy of a simpler alternative. Keep `EVALUATE_TEST=False`. The extra head estimates the probability that speed will be below 35 mph at each horizon.
3. Compare saved runs with `python -m experiments.compare path/to/run1 path/to/run2`. Inspect slow-traffic errors, Brier scores, alert precision and recall, interval scores and outage results alongside aggregate MAE. Full resume requires the same source bundle and a matching run. The watcher stops when patience or the epoch cap is reached.

**Start here:** [Kaggle training steps](docs/learning/kaggle-training.md) · [Labeled system atlas](docs/learning/system-design.md) · [Video topics](docs/learning/video-topics.md). Open [the offline visual guide](docs/learning/index.html) in a browser for enlarged diagrams and a searchable video checklist. The current documentation site lives in `nito-zenin`.

Build the upload containing your current local code with `python3 scripts/package_kaggle.py`, then import `notebooks/kaggle_research.ipynb` into Kaggle. Use **Save Version → Save & Run All** for a background run you can leave after closing the tab; retain the completed output for resume. Follow the guide for inputs, GPU settings and time-budget limits.

- [Product documentation](https://akrist-rai.github.io/nito--zenin/)
- [System design](research/2026-12-14/system-design.md), [research synthesis](research/2026-12-14/synthesis.md), [82-paper catalog](research/2026-12-14/bibliography.md)
- [Experiment protocol](research/2026-12-14/experiment-plan.md) and [Kaggle notebook](notebooks/kaggle_research.ipynb)
- [API reference](nito-zenin/reference/articles/api.md)

**Public API status** — the bundled model is trained on synthetic data. METR-LA results here are validation only. This forecast endpoint has no live traffic feed or dispatch functionality. The local Route lab runs separately. The public API is live at https://nito-zenin-api.onrender.com; its interactive reference is at https://nito-zenin-api.onrender.com/docs. The Free host may sleep between requests.

## Run the API

```bash
python3.12 -m venv .venv-api
source .venv-api/bin/activate
python -m pip install -r requirements-api.txt
python -m uvicorn service.app:app --host 127.0.0.1 --port 8000 --workers 1 --no-access-log
```

Open `http://127.0.0.1:8000/docs`. Fetch `/v1/examples/synthetic-stmamba-v1`, then POST that JSON to `/v1/forecast`. The API is fixed to the manifest's sensor network and returns nominal, uncalibrated intervals. Serving uses ONNX Runtime and does not need PyTorch.

Deploy with [Render's Free blueprint](https://render.com/deploy?repo=https://github.com/akrist-rai/nito--zenin). Review the Free plan before creating the service. No paid database or disk is needed. Free services sleep; this is an educational demo, not an availability guarantee.

## Research workflow

Read the design and protocol before running models. Start with persistence, train-only historical average, temporal linear, an STID-inspired MLP and GRU; treat Mamba as a challenger. Use the new Kaggle notebook rather than the earlier exploratory notebook for new runs. Save full run directories between Kaggle sessions. `python -m experiments.legacy.train --resume <run>/last.pt` restores optimizer, scheduler, early-stop and random state; `--epochs` is the total cap. CUDA/CPU use the same weights; optional automatic `mamba-ssm` substitution has been removed.

The scoping review verifies 82 paper records, with selected full-text sections for pivotal sources. It is not an exhaustive systematic review or replication of all papers. Procedural attribution is recorded in the synthesis.

## Historical experiments

The material below documents the earlier synthetic study. Current design choices and release gates are defined above; synthetic scores cannot establish real-world forecasting or routing performance.

# 🚦 Nito Zenin

**Spatio-temporal traffic forecasting (GAT × Mamba) + closed-loop route control.**

Phase 1 forecasts road speeds 5–60 min ahead with a graph-attention / selective-state-space model and calibrated
uncertainty. Phase 2 uses those forecasts to route vehicles and measures, in a closed-loop simulator, whether the
control actually reduces travel times.

> ⚠️ **All numbers below are on a synthetic METR-LA-like world** (`dataset/synthetic.py`), because the real METR-LA
> files could not be downloaded when this was finished. The code runs unchanged on real METR-LA
> (see [Real METR-LA](#real-metr-la)). Do **not** quote these numbers as METR-LA results.

---

## Results

### Phase 1 — forecasting (held-out test split, 60 sensors, mph)

| Model | MAE 15 min | MAE 30 min | MAE 60 min | RMSE 60 min | MAPE 60 min | params |
|---|---|---|---|---|---|---|
| Historical Average | 2.00 | 2.00 | 1.99 | 2.65 | 4.6 % | – |
| Persistence (last value) | 2.15 | 3.07 | 4.95 | 7.12 | 12.5 % | – |
| GRU (per sensor, no graph) | 1.47 | 1.62 | 1.87 | 2.53 | 4.2 % | 51 k |
| ST-Mamba, no GAT (temporal only) | 1.40 | 1.48 | 1.57 | 2.14 | 3.5 % | 12 k |
| ST-Mamba, static graph only | 1.35 | 1.41 | 1.52 | 2.06 | 3.4 % | 20 k |
| **ST-Mamba (full: static + adaptive graph)** | **1.34** | **1.40** | **1.49** | **2.02** | **3.2 %** | 20 k |

* Each component earns its place: **Mamba over time** beats the GRU with 4× fewer parameters, **graph attention** adds
  ~0.1 mph at 60 min, and the **adaptive graph** adds a further ~0.04 mph. The gaps widen with the horizon.
* **Uncertainty is calibrated:** the central 80 % Laplace interval covers **80.5 %** of test readings.
* Caveat: single seed, small differences between the ST-Mamba variants (≈0.03–0.04 mph at 60 min) are suggestive, not
  proven. The gap to GRU / Historical Average is large.

![error vs horizon](results/mae_vs_horizon.png)

### Phase 2 — closed-loop routing (3 simulated weekdays, 14 origin–destination pairs)

Load level = peak utilisation of the hottest road under static shortest-path routing. Numbers are mean travel time
(minutes) and change vs. static shortest routing; `switch` = how often an OD pair's main route changes between steps.

| Policy | load 1.0 | load 1.8 | load 3.0 | load 5.0 | route switching (load 3) | peak util (load 5) |
|---|---|---|---|---|---|---|
| shortest (static) | 26.9 | 33.4 | 48.8 | 84.5 | 0 | 4.63 |
| reactive (all-or-nothing) | **−3.1 %** | **−11.0 %** | **−21.6 %** | −29.7 % | 0.58 | 4.82 |
| reactive + split | −1.9 % | −10.1 % | −21.3 % | −29.1 % | 0.45 | 5.34 |
| predictive (forecast + split) | −1.2 % | −9.0 % | −19.8 % | −28.6 % | **0.27** | 4.61 |
| predictive + risk (forecast − β·σ) | −1.4 % | −9.4 % | −20.7 % | −29.7 % | 0.29 | **4.51** |
| oracle forecast (upper bound) | −2.0 % | −10.1 % | −21.5 % | −29.5 % | 0.45 | 4.82 |

What this does and does not show — stated plainly:

* ✅ **Closed-loop control works:** every adaptive policy cuts travel time versus static routing, by 1–3 % at light load
  and up to ~30 % at heavy load (see `results/closed_loop_load*.png`).
* ✅ **Forecast-based routing is much more stable** (2× fewer route flips than reactive routing) and the
  **uncertainty-aware variant has the lowest peak bottleneck load** at heavy load.
* ❌ **Forecasting did *not* reduce mean travel time beyond what simple reactive routing achieves** — and neither does a
  *perfect* forecast (oracle). In this simulator most of the gain comes from reacting to load, not from predicting the
  background traffic. The hypothesis "better forecasts ⇒ faster trips" is not supported here, and I did not tune the
  simulator to make it so. A harsher test (faster-changing background traffic, longer trips, real METR-LA) is the
  obvious next experiment.

![closed loop](results/closed_loop_load3.0.png)

---

## How it works

```
speeds [B,T,N,F] ─► linear + node embedding
   └─► L × [ GAT over sensors (each timestep) ─► Mamba over time (each sensor) ]   (pre-norm, residual)
         └─► last state ─► head ─► mean & log-scale for all 12 horizons   (Laplace NLL, residual on last speed)
```

* **Graph attention** with a log-prior bias = `0.7·(road adjacency) + 0.3·(state-conditioned adaptive graph)`.
* **Mamba**: real selective-scan implementation in pure PyTorch (`model/mamba_block.py`); uses the same pure-PyTorch parameters on CPU and CUDA.
* **Loss**: masked Laplace NLL (its median is MAE-optimal, and the scale gives uncertainty with no MC-dropout needed).
* **Missing data**: readings equal to 0 are masked in the loss and metrics on **raw** speed; inputs carry a mask channel;
  normalisation statistics come from observed training readings only.
* **Controller** (`controllers/`): the routing network finds the best and an alternative route per OD pair; a logistic
  rule splits flow; a **stability guard** limits how fast the split may change; vehicles load each road when they
  *arrive* there (trips take time), and realised travel times are computed afterwards on the realised speeds.

## Project structure

```
dataset/        synthetic.py (world generator) · metr_la.py (real-data loader) · traffic_dataset.py
model/          mamba_block.py · st_mamba.py · baselines.py (GRU, Historical Average)
controllers/    traffic_router.py · policies.py · traffic_simulator.py · closed_loop_eval.py
utils/          metrics.py · early_stopping.py · logger.py · seed.py
tests/          unit tests (causality of Mamba, no window leakage, metric masking, router, simulator)
results/        forecast_metrics.{csv,md} · closed_loop.csv · plots
runs/           trained checkpoints (best.pt) + training logs
docs/notes/     original design notes
experiments/legacy/   the first-generation scripts: generate_data · train · evaluate · multiseed_eval · conformal_eval · run_seeds.sh
```

## Reproduce

```bash
pip install -r requirements.txt
python -m experiments.legacy.generate_data --nodes 60 --days 42                      # synthetic world (seconds)
python -m experiments.legacy.train --model stmamba --runs-dir runs/reproduction --epochs 10                        # ~30 min on 2 CPU cores, minutes on a GPU
python -m experiments.legacy.train --model stmamba_static --runs-dir runs/reproduction   # ablation: no adaptive graph
python -m experiments.legacy.train --model stmamba_nograph --runs-dir runs/reproduction  # ablation: no GAT
python -m experiments.legacy.train --model gru --runs-dir runs/reproduction              # baseline
python -m experiments.legacy.evaluate --runs runs/reproduction                        # -> results/forecast_metrics.*
python -m controllers.closed_loop_eval --run runs/reproduction/stmamba --days 3                    # -> results/closed_loop*.{csv,png}
python -m pytest tests
```

The reported runs used 10 epochs for every ST-Mamba variant (the full model was resumed from epoch 6 after a
machine restart; the GRU used 16 epochs and had plateaued), seed 42, CPU only.

## Real METR-LA

**GPU route:** use [the current Kaggle guide](docs/learning/kaggle-training.md) and
`notebooks/kaggle_research.ipynb`. Upload the generated local source bundle, attach trusted METR-LA files,
then start **Save Version → Save & Run All**. The older [`archive/notebooks/nito_zenin_real_metr_la.ipynb`](archive/notebooks/nito_zenin_real_metr_la.ipynb) is retained as
exploratory history. The sensor graph is not validated for routing.

**Manual route:**

Download `metr-la.h5`, `adj_mx.pkl`, `distances_la_2012.csv` (DCRNN release / LargeST), then:

```bash
pip install tables
python -m dataset.metr_la --h5 metr-la.h5 --adj adj_mx.pkl --dist distances_la_2012.csv   # -> data/metr_la.npz
python -m experiments.legacy.train --data data/metr_la.npz --model stmamba_risk --name metr-risk-s1 --seed 1 --epochs 60 --patience 8 --batch 16
python -m experiments.evaluate_run --run runs/metr-risk-s1 --data data/metr_la.npz --split val
python -m experiments.evaluate_run --run runs/metr-risk-s1 --data data/metr_la.npz --split val --outage-fraction 0.1
python -m experiments.evaluate_references --data data/metr_la.npz --output runs/metr-risk-s1/val-references.json
```

Keep prepared data and checkpoints private. `experiments/legacy/evaluate.py` and `experiments/legacy/multiseed_eval.py` reproduce historical synthetic reports. Use the experiment modules above for new work. The routing benchmark is separate and synthetic. Recent corrections to arrival times, OD sampling and the simulation tail change historical routing numbers.

## What changed from the original version

The original code could not run end to end. Main fixes: import paths did not match the folders; the temporal Mamba
saw 12 *copies of one vector* (so it modelled nothing) and the CPU fallback did no sequence mixing; the head produced one
value instead of 12 horizons; z-scored data was masked with `y != 0`; the closed-loop script mixed numpy and torch
shapes. Removed: the multi-scale temporal fusion (it collapsed time before the ST blocks and was never ablated).
Replaced: MC-dropout uncertainty → a Laplace head (calibrated, single forward pass); duplicated routers merged into one.

## Limitations

* Synthetic data; single seed; small network (60 sensors) chosen so everything trains on CPU.
* The closed-loop world is quasi-static: demand is fixed per OD, no driver heterogeneity or signals, and the forecaster
  is trained on unloaded traffic but applied to loaded speeds (mild distribution shift).
* The forecasting benefit for control is not demonstrated (see above).

## v2, phase 1 (embeddings, conformal, multi-seed)

Added `stmamba_emb` (time-of-day, day-of-week and a free time×node embedding, STAEformer-style),
`utils/conformal.py` + `experiments/legacy/conformal_eval.py` (split conformal and online ACI on the Laplace head),
`experiments/legacy/run_seeds.sh` + `experiments/legacy/multiseed_eval.py` (3 seeds, equal budget). Synthetic data only, CPU budget of
6 epochs × 100 batches, so absolute MAE is higher than the long runs above.

Test MAE in mph (mean ± std over 3 seeds, `results/multiseed.md`):

| model | params | 15 min | 30 min | 60 min |
|---|---|---|---|---|
| stmamba (v1) | 20,089 | 1.432 ± 0.012 | 1.523 ± 0.046 | 1.725 ± 0.065 |
| stmamba_emb | 52,569 | 1.696 ± 0.127 | 1.825 ± 0.152 | 2.064 ± 0.189 |

- **The embeddings did not help here**: worse on all three seeds at every horizon (+0.26 to +0.34 mph paired).
  Likely causes: 2.6× the parameters under a tiny training budget, and the synthetic world is
  already explained by the time features. This is not evidence against the idea on real data.
- **Conformal**: the Laplace head is already calibrated on clean synthetic data (coverage 0.805 at 80%),
  so split conformal adds nothing there. After a synthetic 15% speed shift in the second half of the test
  split, raw and split-conformal intervals fall to about 0.01–0.04 coverage; online ACI holds ~0.79
  but with wide intervals (about 20 mph). The shift is a perturbation I injected, not real drift, and
  ACI here updates with a 12-step label delay.

## v2, phase 3 (early): do drivers who ignore advice change the answer?

Added `--compliance` to the closed-loop script (the rest of the drivers take the static shortest route) and a
`marginal_split` policy that prices each road by the delay one extra vehicle causes others (BPR marginal cost).
It reads the simulator's queue state, which a real system would have to estimate. Synthetic world, one seed, 3 days.

Mean travel time in minutes (static shortest: 48.8 at load 3, 84.5 at load 5):

| Policy | load 3, all follow | load 3, 40% follow | load 5, all follow | load 5, 40% follow |
|---|---|---|---|---|
| reactive | 38.2 | 38.7 | 59.4 | 60.1 |
| predictive | 39.1 | 40.6 | 60.4 | 63.6 |
| oracle forecast | 38.3 | 39.4 | 59.6 | 60.8 |
| marginal_split | 39.0 | 38.9 | 61.8 | 60.4 |

- Marginal-cost routing did **not** beat simple reactive routing on mean travel time at any compliance level tested
  (0.4, 0.7, 1.0); it is close, and has lower peak utilisation when most drivers ignore advice (load 5, 40%: 3.76 vs 4.01).
- Forecast-based routing gets **relatively worse** as fewer drivers follow it (load 5, 40%: 63.6 vs 60.1 for reactive).
- So the herd-effect explanation for "forecasts did not help" is not confirmed here either. The simulator is still simple.
- At 40% compliance the route-switch column is meaningless (the primary route is the ignoring drivers' route), so it is omitted.
