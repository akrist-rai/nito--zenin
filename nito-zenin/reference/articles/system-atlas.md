---
title: System design atlas
description: Eight diagrams for training, serving and simulation experiments.
group: Guides
order: 21
---

For Indian bus feeds, mapped controls, petrol scenarios and the private CPU watcher, see the [India system design](/docs/india-system/). This page covers the separate fixed-network experiments.

Read the labels and follow the arrows. Each diagram has a code map and a short list of video topics. **Implemented** means present in this checkout; **candidate** means produced by training/export; **proposed** means a learning extension. Real-data results and production readiness are not established here.

## 01 — The whole project

![System overview: offline training produces an ONNX candidate, the API serves registered sensors, and browser and Python simulators remain separate](/learning/diagrams/overview.svg)

| Area | Entry points | State / output |
| --- | --- | --- |
| Data preparation | `dataset/metr_la.py`, `dataset/synthetic.py` | Timestamped speeds, sensor order, directed adjacency, metadata |
| Windowing | `dataset/traffic_dataset.py` | Five features; train-fitted scaler; chronological partitions |
| Model training | `experiments/legacy/train.py`, `model/` | Best weights, resumable state, config, epoch logs |
| Evaluation | `experiments/evaluate_run.py`, `experiments/evaluate_references.py` | Per-horizon errors, reference comparisons, nominal intervals |
| Export | `service/export.py` | ONNX, manifest, checksums, parity report, model card |
| CPU serving | `service/app.py`, `service/runtime.py`, `service/schemas.py` | One fixed registered network; stateless HTTP forecasts |
| Documentation | `nito-zenin/src/` | Static Next.js manual, search and evidence reports |
| Traffic application | `nito-zenin/web/`, `india/` | Observed bus corridors, street map, trip costs and model decisions |
| Python routing study | `controllers/` | Synthetic closed-loop policy comparisons |
| Research record | `research/2026-12-14/`, `results/` | Protocol, papers, historical synthetic results |

Video topics: **C4 system diagrams · offline vs online ML · training-serving separation · modular ML systems**.

## 02 — Data, windows and leakage boundaries

![Data pipeline with chronological partitions and train-only normalization](/learning/diagrams/data.svg)

| Contract | Current behavior |
| --- | --- |
| Raw data | `[time, sensor, 1]`, nonnegative speed in mph; five-minute cadence |
| Input window | `[B, 12, N, 5]`; 12 observations, 60 minutes of sampled history |
| Features | Normalized speed, observed mask, sine of time of day, cosine of time of day, weekday / 6 |
| Target | `[B, 12, N]` raw speeds for the next 5–60 minutes |
| Missing data | Raw zero is missing; masked speed input is zero in normalized space; this cannot distinguish true standstill |
| Point study | 70% train / 10% validation / 20% test, chronological |
| Uncertainty study | 60% train / 10% tuning / 10% calibration / 20% test |
| Window boundaries | History and targets stay wholly within one partition |
| Normalization | Fit on positive training readings only |
| Calendar | Preserved source calendar features; timezone recorded separately |
| Topology | Ordered sensors and directed weights; sensor adjacency is not a verified road routing network |

Code: `dataset/metr_la.py`, `dataset/traffic_dataset.py`, `utils/metrics.py`.

Video topics: **time-series leakage · chronological splits · sliding windows · train-only scaling · missing-data masks · feature contracts**.

## 03 — Inside ST-Mamba

![ST-Mamba tensor flow: projection, graph prior, repeated spatial attention and temporal selective scan, then a multi-horizon Laplace head](/learning/diagrams/model.svg)

`B` = batch, `T=12` = history, `N` = trained sensors, `F=5` = features, `D=32` = pilot hidden width, `P=12` = forecast horizons. The model supports larger widths and depths through configuration.

| Block | Code / label |
| --- | --- |
| Projection and sensor embedding | `STMamba.inp`, `node_emb`; `[B,T,N,F] → [B,T,N,D]` |
| Static graph prior | Directed adjacency + self loops, row normalized |
| Adaptive graph | History-conditioned affinities; mixed 0.7 static / 0.3 adaptive |
| Graph attention | Dense sensor attention with additive log-prior bias at each timestep |
| Temporal block | Per-sensor sequence `[B*N,T,D]`; pure-PyTorch selective scan |
| Repeated blocks | Pre-normalization and residual paths; pilot uses two blocks |
| Forecast head | Last hidden state → 12 mean residuals + 12 log-scales; mean adds last speed feature |
| Training objective | Observed-target Laplace NLL; GRU and linear use masked MAE |
| Output | Normalized mean and log-scale `[B,P,N]`; inverse transform to mph |

Dense spatial attention has quadratic sensor-pair cost. At `B=16,T=12,heads=4,N=207`, one float32 attention-score tensor alone is about **126 MiB**; this excludes gradients, other activations and allocator overhead. Measure actual peak GPU memory. Mamba's temporal scan does not remove the spatial attention bottleneck.

Code: `model/st_mamba.py`, `model/mamba_block.py`, `model/compact.py`, `model/baselines.py`.

Video topics: **graph attention networks · adjacency vs learned graphs · selective state-space models · Mamba selective scan · residual connections · Laplace likelihood · uncertainty calibration**.

## 04 — Training and artifact lifecycle

![Kaggle lifecycle with separate interactive and saved background execution, checkpoint recovery and manual promotion](/learning/diagrams/kaggle.svg)

| File | Purpose |
| --- | --- |
| `best.pt` | Model weights from the best validation epoch |
| `last.pt` | Latest complete epoch, optimizer, scheduler, early stopping and random states |
| `config.json` | Training settings, normalization, split bounds, data/source hashes, hardware |
| `val-metrics.json` / `test-metrics.json` | Frozen-checkpoint evaluation on the named split |
| `model.onnx` | Fixed-shape batch-one CPU inference model |
| `manifest.json` | Sensor order, dimensions, units, scaler, timezone, model identity, hashes, limitations |
| `export-validation.json` | PyTorch–ONNX numerical parity checks; not a quality benchmark |

A successful saved Kaggle version is the durable checkpoint handoff. Export creates a candidate; promotion requires evaluation and a deployment action. The bundled synthetic artifact remains separate from a newly trained real-data candidate.

Video topics: **checkpoint vs weights · deterministic resume · experiment tracking · data lineage · model registry · artifact promotion · ONNX export**.

## 05 — One inference request

![API request path through limits, validation, feature creation, ONNX execution and response](/learning/diagrams/serving.svg)

| Boundary | Contract / failure |
| --- | --- |
| Discovery | `GET /v1/models`; obtain model/network IDs and exact ordered sensor IDs |
| Example | `GET /v1/examples/{model_id}`; request-compatible sample |
| Inference | `POST /v1/forecast`; 12 rows of speeds, mph, aligned offset-aware `observed_at` |
| Resource limits | Body size, shared process rate limit, bounded inference concurrency |
| Validation | Fixed sensor order/count, model/network identity, units, finite bounded readings |
| Runtime | Manifest scaler and calendar convention → `[1,12,N,5]` → CPU ONNX Runtime |
| Response | Point forecasts, timestamps, optional nominal bounds, missing fraction, warnings, artifact identity |
| Operations | `/healthz` process liveness; `/readyz` loaded model; latency/request ID logs |
| Errors | 413 body size, 422 validation, 429 shared rate limit/busy, 503 unavailable/inference failure |

Requests are stateless; the app does not persist raw histories. The process-local rate limiter is not distributed protection. CORS is a browser policy. Real-data deployment requires a matching artifact and network; arbitrary Indian city simulation IDs cannot be submitted to the synthetic API model.

Video topics: **FastAPI inference · schema validation · training-serving skew · liveness vs readiness · backpressure · p95 latency · CORS vs authentication**.

## 06 — Two simulation systems

![Separate browser simulation and Python closed-loop research, with no automatic live traffic or deployed routing link](/learning/diagrams/simulation.svg)

| Browser city simulation | Python routing experiments |
| --- | --- |
| `nito-zenin/reference/legacy/lib/roads.ts`, `simulation.ts` | `controllers/traffic_simulator.py`, `policies.py`, `traffic_router.py` |
| City road sections, demand and incident controls | OD demand, route costs, flow splitting, queues, travel time |
| Local interactive charts/maps and CSV export | Repeatable static/reactive/predictive/risk/oracle comparisons |
| India: km/h; Los Angeles: mph | Synthetic research world; follow its mph / distance conversions |
| No model training and no live traffic feed | Forecasting benefit must be measured against reactive policy |

The real METR-LA loader marks `routing_validated=False`. A sensor graph alone does not establish lanes, turn restrictions, drivable connectivity or realistic demand. Historical synthetic routing results do not establish real navigation benefit.

Video topics: **closed-loop simulation · shortest paths · traffic assignment · queueing · feedback loops · policy evaluation · SUMO · sim-to-real gap**.

## 07 — Production extension to study

**Proposed architecture — not implemented or deployed.** Use these labels as a system-design interview map.

![Proposed production traffic ML architecture with streaming data, feature stores, training orchestration, registry, canary serving and delayed-label monitoring](/learning/diagrams/production.svg)

| Design decision | Topics to search |
| --- | --- |
| Ingestion | Kafka partitions, sensor ordering, event time, watermarks, late arrivals, idempotency |
| Storage | Object storage, Parquet, data lake, retention, schema evolution, dataset versioning |
| Features | Offline/online feature consistency, point-in-time joins, feature freshness, TTL |
| Training | Workflow orchestration, experiment tracking, GPU scheduling, HPO budgets |
| Serving | API gateway, autoscaling, replicas, dynamic batching, caching and stale-data policy |
| Reliability | SLOs, backpressure, retries with jitter, circuit breakers, fallback forecasts |
| Release | Registry, shadow traffic, canary rollout, quality gates, rollback |
| Monitoring | Data drift, concept drift, delayed labels, horizon-specific errors, slice metrics |
| Governance | Dataset permissions, access control, lineage, model cards, retention |

Forecast labels arrive 5–60 minutes later. Monitor outcomes only when their labels have arrived. Drift can trigger investigation or a retraining candidate; it should not silently replace the serving model.

## 08 — Additional AI system design

**Proposed RAG example — separate from traffic forecasting.** This adds a common AI architecture to your learning map.

![Proposed RAG architecture with ingestion, chunking, retrieval, reranking, grounded generation and evaluation](/learning/diagrams/rag.svg)

| System to study next | Topics only |
| --- | --- |
| RAG / document search | Chunking, embeddings, BM25, vector indexes, hybrid retrieval, reranking, citations, retrieval evaluation |
| LLM serving | Token budgets, KV cache, continuous batching, quantization, speculative decoding, latency vs throughput |
| AI agents | Tool contracts, state machines, task queues, durable execution, idempotency, human approval, trace evaluation |
| Recommendations | Candidate generation, two-tower models, approximate nearest neighbors, ranking, feedback loops |
| Fraud / anomaly detection | Streaming features, class imbalance, delayed labels, threshold selection, precision-recall |
| Multimodal systems | Image/audio encoders, modality alignment, storage formats, asynchronous processing |
| Responsible operations | Prompt injection, retrieval access control, PII redaction, tool permissions, audit logs, cost limits |

Use the ordered [video topic checklist](/docs/video-topics/). The links are searches, not claims that specific videos have been reviewed.
