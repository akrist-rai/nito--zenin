---
title: Research synthesis
description: Background from the original traffic forecasting literature review.
group: Forecasting
order: 6
---

Date: 2026-12-14. Scope and retrieval limitations are in `review-method.md`. The [catalog](/learning/catalog.json) contains 82 distinct arXiv records: 53 existing candidates and 29 additions. Metadata was retrieved from arXiv; abstracts or abstract excerpts were screened. Selected methodology, evaluation, and theorem sections of pivotal works were examined more closely. This is not 82 full-paper replications or an exhaustive systematic review.

## Recommended direction

Build a small, reproducible **traffic-speed forecasting service for a declared sensor network**, with explicit uncertainty limitations, a documented REST API, and a Kaggle training/release workflow. Choose its model by measured accuracy, calibration, latency, and memory. Retain the existing graph–Mamba model as a challenger, not an architectural commitment. Treat route control as a separate simulator research track.

The research contribution to investigate is **the accuracy–reliability–cost tradeoff under missing data and temporal shift**, including delayed calibration feedback. This is a research question, not a claim of novelty or a demonstrated improvement. A model architecture paper requires a further novelty search and experiments.

## 1. Strong simple baselines are essential

[STID](https://arxiv.org/abs/2208.05233) uses an MLP with node and calendar identities; its architecture section provides a direct alternative to graph-heavy systems. [DLinear](https://arxiv.org/abs/2205.13504), [TSMixer](https://arxiv.org/abs/2303.06053), and [TiDE](https://arxiv.org/abs/2304.08424) reinforce the value of inexpensive baselines, although their long-horizon or nontraffic tasks do not establish superiority on short-horizon road speeds. [BasicTS+](https://arxiv.org/abs/2310.06119), especially its unified-pipeline analysis, shows why preprocessing, optimization, and evaluation differences can overwhelm architectural comparisons.

**Decision:** compare persistence, time-of-week historical average, a shared temporal linear model, an identity-aware MLP, GRU, and the current Mamba variants. The local identity-aware MLP will be described as *STID-inspired*, because retaining the project's mask features, residual forecast and probabilistic head changes the original method. An exact published STID reproduction must use its official implementation/configuration in the external benchmark track.

**Selection rule:** choose on validation data, record several resource/accuracy tradeoffs, and evaluate the frozen finalists on the test set once. A smaller model within a prespecified practical tolerance of the best validation MAE can be the deployment choice; that does not make it the scientifically most accurate model.

## 2. Graphs help only when the task and protocol justify them

[DCRNN](https://arxiv.org/abs/1707.01926) represents directed diffusion; [Graph WaveNet](https://arxiv.org/abs/1906.00121), [AGCRN](https://arxiv.org/abs/2007.02842), and [MTGNN](https://arxiv.org/abs/2005.11650) learn aspects of interseries structure. [STAEformer](https://arxiv.org/abs/2308.10425) provides a strong embedding/attention comparator. Their outputs are forecasts; a learned dependency edge does not certify that two sensors are connected by a drivable road.

**Decision:** preserve directed weighted adjacency in the real-data loader and report graph transformations explicitly. Separate a sensor-dependency graph from a road network with geometry, direction, turn restrictions, capacities, and demand. Remove the current real-data loader's invented one-kilometre routing links from the supported real-data workflow.

**Ablations:** no graph, fixed graph, learned graph; shuffled adjacency; graph versus node identity; equal parameter/resource controls where feasible. These diagnose useful signals rather than assume that an attention map has a causal interpretation.

## 3. Mamba is plausible, but not automatically the deployment winner

[Mamba](https://arxiv.org/abs/2312.00752) and [Mamba-2](https://arxiv.org/abs/2405.21060) motivate efficient sequence modeling and hardware-sensitive implementation. Traffic adaptations include [STG-Mamba](https://arxiv.org/abs/2403.12418), [ST-Mamba](https://arxiv.org/abs/2404.13257), [ST-MambaSync](https://arxiv.org/abs/2404.15899), [GAMMA-Net](https://arxiv.org/abs/2604.16859), and [FAST](https://arxiv.org/abs/2604.13453). FAST's spatial scan and temporal attention differ from this repository's graph attention followed by temporal Mamba. Combining those paper names does not establish that this repository implements or reproduces them.

**Decision:** keep the current model for comparison, but do not add a spatial scan, diffusion sampler, or additional attention blocks before a controlled gain is measured. Twelve historical steps are a short context; asymptotic long-sequence efficiency is not a measured CPU serving advantage here. Measure batch-one latency on the actual serving runtime, including export parity. If sensor-axis scans are studied, fix ordering and test permutation sensitivity.

## 4. Uncertainty must be evaluated independently of point accuracy

[Conformalized Quantile Regression](https://arxiv.org/abs/1905.03222) separates model fitting from calibration. [Conformal Prediction Beyond Exchangeability](https://arxiv.org/abs/2202.13415) explains why distribution changes affect validity. [Adaptive Conformal Inference](https://arxiv.org/abs/2106.00170) targets long-run coverage via feedback; its original update and boundary conventions cannot simply be replaced by clipping and still inherit its theorem. [EnbPI](https://arxiv.org/abs/2010.09107) provides another time-series interval route under assumptions. Traffic-specific work such as [CONTINA](https://arxiv.org/abs/2504.13961) is relevant, but demand and road-speed targets are not interchangeable.

**Decision:** the first API exposes the existing Laplace model's *nominal* intervals, explicitly labeled uncalibrated for arbitrary inputs. A calibrated release requires a disjoint calibration period and stored calibration provenance. Report coverage, interval width, interval score, per-horizon and congestion/missingness slices. Neither 80% nominal coverage nor 80% observed aggregate coverage means every road or request is covered with that probability.

**Implementation correction:** select the finite-sample order statistic rather than NumPy's default interpolated quantile; handle empty calibration data and unattainable finite quantiles explicitly. Keep ACI experimental until delayed outcomes and its boundary behavior are tested against the precise algorithm. Do not update a public model from unauthenticated user-submitted outcomes.

## 5. Missingness, timestamps, and dataset identity are first-class inputs

[GRIN](https://arxiv.org/abs/2108.00298), [SPIN](https://arxiv.org/abs/2205.13479), and [PriSTI](https://arxiv.org/abs/2302.09746) show that missing-data modeling is a substantive task. Offline interpolation with access to later observations is not automatically a causal forecasting preprocessing step. [LargeST](https://arxiv.org/abs/2306.08259) expands temporal and geographic scope, but its large-network experiments use resources far beyond this student's local machine. [XXLTraffic](https://arxiv.org/abs/2406.12693) and [EvoXXLTraffic](https://arxiv.org/abs/2605.29768) motivate separate drift and changing-sensor evaluations.

**Decision:** begin with METR-LA and PEMS-BAY speed tasks, then a small declared subset of a larger dataset if the Kaggle budget permits. Preserve source sensor IDs, timestamp order, cadence, units, timezone convention, and a file checksum. Reject irregular or ambiguous data until explicitly repaired. The current benchmark convention uses zero as missing; document that it cannot represent genuine standstill observations without a new mask-aware data version. Do not silently treat arbitrary city sensors as the trained network.

## 6. Foundation models and adaptation are later comparators

[Chronos](https://arxiv.org/abs/2403.07815), [TimesFM](https://arxiv.org/abs/2310.10688), [Moirai](https://arxiv.org/abs/2402.02592), [OpenCity](https://arxiv.org/abs/2408.10269), [UniST](https://arxiv.org/abs/2402.11838), and [UrbanFM](https://arxiv.org/abs/2602.20677) are relevant pretrained-model approaches. [Rethinking Evaluation](https://arxiv.org/abs/2510.13654) highlights test contamination and correlated temporal overlap. [DOST](https://arxiv.org/abs/2411.15893), [FORESEE](https://arxiv.org/abs/2602.21757), and [TEAM](https://arxiv.org/abs/2410.19192) concern distinct forms of adaptation and topology change.

**Decision:** do not pretrain a foundation model or deploy a 7B language model for this first release. If publicly licensed weights and free compute suffice, evaluate one frozen small pretrained comparator with documented training-overlap uncertainty. Avoid unreviewed continuous online weight updates in the public service. A model-specific adapter or residual correction is an experiment after a stable baseline, not an assumed requirement.

## 7. Better forecasts do not prove better routing

[Smart Predict, then Optimize](https://arxiv.org/abs/1710.08005) distinguishes prediction loss from downstream decision loss. [Toso et al.](https://arxiv.org/abs/2303.17923) analyze how route advice and compliance can worsen network efficiency under their traffic model. [Routing in an Uncertain World](https://arxiv.org/abs/2201.02985) studies adaptive routing and equilibrium. Signal-control papers such as [CoLight](https://arxiv.org/abs/1905.05717) and [Advanced-MP](https://arxiv.org/abs/2112.10107) concern a different action space from driver route advice.

The repository's synthetic experiments already show reactive routing matching or beating predictive routing on mean travel time. That negative result should remain visible.

**Decision:** no real route-recommendation endpoint in version 1. A future routing study needs a validated road topology, origin–destination demand, capacity/queue/spillback behavior, driver compliance, conservation checks, and evaluation in [SUMO](https://sumo.dlr.de/docs/) or another calibrated simulator. Compare static, reactive, predictive, risk-aware, and oracle policies on identical scenario seeds. Report tails, unfinished trips, throughput, rerouting, neighborhood burden, and travel time. An oracle is a diagnostic comparator, not automatically an attainable upper bound on every metric.

## 8. Publication is an engineering result, not a scientific result

[Model Cards](https://arxiv.org/abs/1810.03993) and [Datasheets](https://arxiv.org/abs/1803.09010) motivate release records describing intended use, data, and evaluation. A working API proves that inference is accessible; it does not prove real-world accuracy, safety, or congestion reduction.

**Decision:** publish a clearly labeled synthetic research demo now using the existing trained weights, with model/version/network identifiers in every response. A real-data model can replace it only after its own reproducible evaluation and export checks. Keep old results archived and separate from new results.

## 9. Free hosting is a constraint that changes the architecture

Current official sources were checked on 2026-12-14. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) supports free public-repository static hosting. [Render Free](https://render.com/docs/free) supports Python web services, with idle spin-down and shared quotas; without a payment method, quota excess can suspend service. Its own guidance does not position the free tier as production infrastructure. [Hugging Face Spaces](https://huggingface.co/docs/hub/spaces-overview) currently requires a paid plan to create ordinary Gradio/Docker compute Spaces; [ZeroGPU](https://huggingface.co/docs/hub/spaces-zerogpu) has a restricted free Gradio exception for eligible accounts. Old recommendations that all new CPU Docker Spaces are free must not be repeated.

**Decision:** static documentation on GitHub Pages; small ONNX inference API on a free Render web service, subject to account connection and measured memory. No database, message queue, GPU server, keep-alive pings, purchased domain, or paid fallback. Bundle a checked artifact into the deployment; keep durable experiment outputs in the user's Kaggle outputs/repository releases. Document cold starts and quota exhaustion as expected availability limits.

## Research tooling disclosure

This review used the installed literature-review, scientific-critical-thinking, and experimental-design procedures, with a single AI-assisted reviewer. Their procedural source is Timothy Kassis, Vinayak Agarwal, Yuhuan He, Darshil Patel, and Aubrey M. Brueckner (2026), [Scientific Agent Skills: A Library of Procedural Knowledge for Research Agents](https://arxiv.org/abs/2609.00065), metadata checked on the search date. That source supports the review workflow, not the traffic model's performance.
