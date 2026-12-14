---
title: Evaluation protocol
description: Predeclared splits, baselines, metrics and promotion criteria.
group: Research
order: 22
---

Date: 2026-12-14. This is a proposed protocol, not completed results. The initial API uses the existing synthetic checkpoint only.

## Questions and hypotheses

1. Does graph–Mamba improve speed forecasts over simpler models under a common pipeline and a bounded Kaggle budget?
2. Can a cheaper model reach a practically similar error with lower batch-one CPU latency and memory?
3. How do nominal and calibrated intervals behave across horizons, congestion, missingness, and temporal shift?
4. Separately, under what validated simulator conditions do predictions improve routing outcomes beyond reactive policies?

No hypothesis is assumed true. Paper novelty is not established by combining named modules. The literature basis and tradeoffs are in `synthesis.md`.

## Datasets and preprocessing

Start with METR-LA speed, then PEMS-BAY speed. Do not mix flow-count MAE with speed MAE or compare mph with km/h. Acquire files from the original release or a documented authorized mirror; record original URL, retrieval date, checksum, sensor order, time range, mask convention and known usage terms. Do not redistribute third-party raw files until their terms are checked.

Keep raw data immutable. Fit normalization only on observed training values. Use a mask feature, causal historical inputs, and the same feature code in training and serving. Retain directed graph weights when provided; a symmetric/binary transformation is an explicit ablation. Verify cadence/timezone separately, including timestamp gaps. Missing values must not be filled using future targets.

## Two distinct evaluation tracks

**Point-forecast benchmark:** 70% train / 10% validation / 20% test, chronological, 12 historical five-minute frames to 12 future frames. This resembles common METR-LA protocols but is not called an exact reproduction until source preprocessing/window-boundary and metric conventions are matched. Report all deviations.

**Uncertainty study:** 60% train / 10% tuning / 10% calibration / 20% test, chronological. The calibration period is not used for early stopping or architecture selection. Keep windows wholly inside their partition in the first implementation; report this boundary convention. Training means/scales are refit from the appropriate training partition. Results from this track are not inserted into a 70/10/20 leaderboard without labeling the changed training data.

For claims beyond one split, add rolling-origin evaluations with distinct dates. Repeated overlapping windows and adjacent sensors are dependent observations. Do not use their count as the number of independent replications. Seed variation describes optimization variability, not all population uncertainty.

## Candidate ladder and budget

| Stage | Candidates | Budget policy |
| --- | --- | --- |
| Sanity | Persistence, time-of-week average, shared linear | Run first; inspect masks, units and missingness. |
| Main compact comparison | STID-inspired MLP, GRU, current Mamba | Same data and loss/feature conventions, three fixed seeds (1, 2, 3); initial maximum 60 epochs with early stopping. |
| Ablation | Mamba without graph; fixed graph; learned graph; optional embeddings | Run after the common pipeline works; record parameter counts and training time. |
| External reproduction | Official STID, Graph WaveNet, STAEformer | Separate documented configs and source revisions; do not label local approximations as exact reproductions. |
| Optional later | One small pretrained comparator; missingness/shift adaptation | Only if the free compute allocation remains sufficient and data overlap can be characterized. |

Before a full run, time one short warmup on the assigned Kaggle hardware, estimate peak memory, and select batch size. Set a per-run wall-clock budget below the session time shown in the user's account, with checkpoint margin. The epoch count above is a proposed cap, not a promise that every experiment fits a free session.

Current implementation detail: GRU and linear models optimize masked MAE; uncertainty-head models optimize Laplace NLL. Include a matched point-loss/head ablation before attributing differences solely to architecture. The notebook defaults to a 20-epoch pilot; the 60-epoch cap below is for the declared full comparison.

Keep the hyperparameter search budget equal across comparable candidates: for example, three declared learning rates and two widths on seed 1, followed by the frozen chosen configuration on all three seeds. Report both compute-budget-matched and convergence-limited results if conclusions differ. Do not allocate hidden tuning to a favored model. A stopped session resumes its own optimizer state; it does not restart with an unreported new learning schedule.

## Metrics and analysis

- Point forecasts: masked MAE and RMSE at 15, 30, 60 minutes and across all twelve horizons. Aggregate error sums over valid targets rather than averaging unequal batch means.
- MAPE: secondary only; specify the denominator threshold and mask. Missing-zero conventions and genuine standstill must not be conflated.
- Reliability: nominal levels 50%, 80%, 90%; empirical coverage, width and interval score by horizon; congestion/time-of-day/missingness slices. Report sample counts and the dependence limitation.
- Cost: number of parameters, artifact size, training wall time, peak GPU memory, and warm/cold batch-one serving latency with p50/p95 and process memory on named hardware.
- Uncertainty of comparisons: paired errors across the same days/scenarios; block bootstrap by day where enough days exist, accompanied by per-seed values and sensitivity to block length. No automatic claim of significance from three seeds.

Freeze selection before testing. A proposed engineering tolerance is 2% relative validation MAE with a material CPU-cost advantage, but this tolerance is a product choice, not a published theorem. Record the selected tradeoff and report the test outcome even if it reverses the validation ranking. Reusing the test set to choose another model requires a fresh holdout or disclosure.

## Calibration and stress tests

Use the existing Laplace head as the first nominal interval baseline. For split calibration, compute per-horizon normalized absolute residual scores on the dedicated calibration period, use the finite-sample order statistic and document the pooling across sensors. Temporal/spatial dependence prevents a blanket exchangeable-coverage claim.

Stress tests are separately labeled synthetic interventions: random missingness, contiguous sensor outages, gradually shifted speeds, sudden level changes, and stale observations. Tune stress-test severity before comparing models. Do not equate an injected multiplicative speed shift with observed real-world concept drift.

Online ACI is a later experiment: for each forecast origin, only labels that have actually arrived can influence the next interval. Log issuance time, label availability time, update time and calibration state. Check boundary conventions and include comparison to fixed intervals. Long-run aggregate coverage can conceal poor short windows or excessively wide intervals.

## Routing experiment gate

Use a separately versioned SUMO scenario or calibrated alternative, with directed lanes/roads and explicit demand. The existing sensor-distance graph and invented links do not qualify. Verify flow conservation, completed and unfinished trip accounting, and reasonable queues before comparing policies.

Use identical seeds/demand/incidents across static shortest-path, reactive, predictive, risk-aware and oracle policies. Sweep driver compliance, congestion, incident timing and forecast error. Measure completed-trip travel-time distribution, total time spent (including unfinished vehicles), throughput, queue/spillback, switching and spatial burden. A routing benefit must survive reactive and oracle diagnostics; otherwise report the negative result and avoid product claims.

## Required saved outputs

Each run saves config, source revision, data checksum, normalization, feature/split definitions, seed, environment, hardware, training log, `last.pt`, `best.pt`, evaluation JSON, and model card. A release adds ONNX, checksum manifest and parity results. Kaggle outputs must be explicitly saved/exported; an interactive runtime alone is not durable storage.

## What is deliberately not done locally

No long training, large-model downloads, full-size benchmark sweeps or simulator calibration. Local checks cover tiny forward/backward passes, resume mechanics, preprocessing contracts, export parity, API validation and documentation. Full experiments remain pending until run on Kaggle and their outputs are inspected.
