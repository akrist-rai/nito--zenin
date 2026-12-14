---
title: Idea backlog
description: Every idea for the project, grouped by layer, with the model or method that fits.
group: Research
order: 11
---

:::warning
Historical scope: earlier synthetic work or proposals. See System design and Experiment protocol for the current research direction; real-data validation is pending.
:::


Items marked *untested idea* have no supporting paper in the literature map and are proposals.

## Data and ingestion

- **Real data first.** METR-LA, PEMS-BAY, then a LargeST subset [11]. Without this no result is believable.
- **Imputation front-end.** A SPIN or GRIN style model [41, 42], a diffusion imputer [25], or a masked autoencoder as the cheap start.
- **Sensor-fault detector.** Flag stuck or zero readings with an isolation forest or small autoencoder, then mask them. *Untested idea.*
- **Exogenous features.** Weather, holidays, incidents, events [28, 30].
- **Drift data.** XXLTraffic and EvoXXLTraffic [47, 49].

## Forecaster

- **Adaptive embeddings** for node, time of day and day of week [8].
- **Sensor-axis Mamba scan** [1, 5].
- **Region pooling and node-region attention** for scale [13].
- **Linear-attention graph block** as a fast ablation [7].
- **Multivariate inputs:** speed, flow, occupancy [6].
- **Hierarchical forecast:** regional first, then sensor level [13].
- **Multi-resolution time:** daily and weekly branches fused by inverse variance, as in STG-Mamba [2].
- **Mixture of experts by regime:** rush hour, incidents, gated by a small classifier. *Untested idea.*
- **Gradient-boosted residual model:** LightGBM or XGBoost on the network's residuals with calendar and weather features. *Untested idea.*
- **Ensemble** of Mamba, STAEformer-style and GRU forecasts.

## Uncertainty

- Laplace head (have it) plus **split and online conformal** [27 to 30].
- **Student-T or mixture output** for heavy tails [20].
- **Quantile head** [13].
- **Diffusion head**, later [23 to 26].
- **Incident-widened intervals** [28].

## Adaptation and learning

- **Online residual corrector** [48] and **test-time adaptation** [44].
- **Adapters or prompt tuning** per city or regime [45, 52].
- **Continual learning** with replay [46, 53].
- **Self-supervised pretraining** by masked reconstruction [50, 51].
- **Foundation-model baseline and cold-start fallback** [15 to 20, 22].

## Controller

- **System-optimal assignment** by solving a small convex program per origin-destination group [40].
- **Randomized split with damping**, extended with an uncertainty-scaled step size.
- **Non-compliant driver share** in the simulator [38].
- **Risk-aware cost** using the conformal upper bound [27 to 30, 39].
- **Learned policy:** a contextual bandit over route choices, then RL if it pays off. *Untested idea.*
- **Signal timing** with a pressure heuristic first [32], then graph-attention RL [31] and the LibSignal benchmark [34].
- **Incident response:** detect anomalies from the forecaster's own residuals and reroute early.

## Simulator and evaluation

- **Better simulator:** cross-check one scenario in SUMO. *Untested idea.*
- **Multi-seed runs with confidence intervals.** One seed is not evidence.
- **Paired tests** between policies on the same demand days.
- **Stress scenarios:** lane closure, sensor outage, demand surge.
- **Metrics beyond MAE:** interval coverage and width, calibration under drift, switching rate, peak load, 95th percentile travel time.
- **Benchmark hygiene:** no leakage, fixed splits [22].

## Engineering and product

- **Serving:** a small API returning forecast plus interval, and a route-advice endpoint.
- **Dashboard:** live map of predicted speed and confidence, a drift alarm, a policy comparison.
- **Experiment tracking,** data versioning and a one-command repro.
- **Tests and CI:** extend the seven existing tests to the conformal wrapper and simulator invariants.
- **Model card and honest limitations.**

## Moonshots

- A **city-agnostic model** pretrained across METR-LA, PEMS-BAY and LargeST, then adapted by prompts [15, 16, 52].
- An **LLM planner** that explains routing decisions in text, using UrbanGPT's regression-head trick for the numbers [19]. *Untested idea for explanations.*
- A **digital twin** that replays real incidents and tests policies before deployment.
