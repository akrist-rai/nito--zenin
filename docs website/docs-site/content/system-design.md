---
title: System architecture
description: How data, experiments, artifacts and serving fit together—and why.
group: Research
order: 20
---

Status: architecture specification, written before runtime changes on 2026-12-14. Deployment update, 2026-12-15: the documentation and synthetic API are public; readiness, forecast output and CORS have been verified. The API runs on Render Free in Singapore. Product goal confirmed by the user: credible research plus a usable public forecasting API and demo. Budget: zero recurring spend. Training: Kaggle; local work: code, documentation, small checks.

## Product boundary and success criteria

The service accepts the last hour of speed observations for one registered sensor network and returns the next hour in twelve five-minute steps. It reports network identity, input quality, model version, units, and uncertainty status. It supports historical replay and user-supplied observations with the same sensor semantics. It does not acquire live traffic, geocode addresses, route drivers, or transfer a trained node embedding to arbitrary roads.

Three independent deliverables define success:

1. **Research:** a traceable evidence catalog, fair baseline protocol, real-data training instructions, and honest status for each empirical claim.
2. **Engineering:** a versioned inference artifact with parity checks; a validated REST API; reproducible tests; a Kaggle checkpoint/resume path.
3. **Public demonstration:** an accessible documentation site and interactive client; an API deployment when the user's free hosting account is connected. A prepared deployment is never described as live without a verified URL.

The initial checkpoint is synthetic-trained. Its publication is an educational demonstration, not validation on METR-LA or unseen cities. New real-data results must carry their own dataset and split identity.

## Architecture

```mermaid
flowchart LR
    D[Versioned sensor dataset] --> V[Schema and provenance checks]
    V --> S[Chronological train / tune / calibration / test]
    S --> K[Kaggle experiments and resumable checkpoints]
    K --> E[Accuracy, reliability and cost evaluation]
    E --> R[Selected model and model card]
    R --> X[ONNX export and numerical parity]
    X --> A[Immutable artifact and manifest]
    A --> F[FastAPI + ONNX Runtime on free CPU host]
    F --> C[Public REST clients]
    F --> W[Documentation playground]
    G[GitHub repository] --> P[GitHub Pages static documentation]
    P --> W
```

The diagram describes the target flow. It does not imply that real-data training or API hosting has already completed. See the delivery status for completed steps.

### Why these components

| Decision | Choice and justification | Alternative / reconsideration trigger |
| --- | --- | --- |
| Serving runtime | ONNX Runtime CPU avoids shipping training tools and CUDA into a small free server. Export must match PyTorch. | Direct PyTorch if export fails and measured host memory permits; never silently substitute a different model. |
| API framework | FastAPI with Pydantic validation and generated OpenAPI gives Python and browser clients a stable contract. | A custom server saves little while increasing validation/documentation work. |
| Artifact registry | Versioned files and a JSON manifest in the repository for the small demo; release assets for larger models. | A database-backed registry is unnecessary until multiple operators or many releases exist. |
| Public site | Preserve the existing Next.js documentation app and export static pages. | GitHub Pages cannot run Python; inference lives separately. |
| Free backend | Render Free, one process, CPU, bounded requests, no persistent application state. | A free-tier alternative requires a fresh quota/account check; no automatic paid upgrade. |
| First model | Existing synthetic-trained Mamba checkpoint, clearly labeled; architecture remains replaceable. | New STID-inspired/linear/GRU models need Kaggle evaluation before selection. |
| Calibration | Nominal Laplace intervals initially; optional disjoint-calibration artifact later. | No online updates without durable, trustworthy delayed-label ingestion. |
| Routing | Preserve simulator as research-only; omit public routing endpoint. | Reconsider after a real road network, calibrated simulation, and decision-level gains. |
| Live ingestion | No background polling or paid maps feed. Inputs are supplied by the caller. | A licensed live source requires an explicit integration and separate quality checks. |

## Data contract

An artifact fixes `network_id`, ordered `sensor_ids`, units (`mph` initially), cadence (300 seconds), history (12), horizon (12), feature schema, calendar timezone/convention, and missing-value convention. Matching shape is insufficient: sensor order must match exactly. The service rejects unknown networks or reordered/duplicated IDs instead of silently producing plausible wrong forecasts.

The API accepts a `[history, sensors]` matrix, chronologically ordered, with `null` for missing measurements. The first release treats zero as missing too because the legacy model was trained with that convention; the response states it. Finite physical bounds are validated. At least one observation per sensor is required. Missing fraction is returned; moderate gaps yield a warning, while excessive missingness is rejected. There is no backward fill from future targets.

An explicit final-observation timestamp is required, with timezone offset and five-minute alignment. Earlier timestamps are inferred at the declared cadence. Calendar features use the artifact's timezone, not the caller's computer timezone. Historical replay is permitted; the response does not imply that an old timestamp is current traffic. Synthetic artifacts use a documented demonstration calendar.

Real-data ingestion must preserve source IDs and timestamps, reject duplicates and nonmonotonic order, validate cadence, and record a checksum. If source timestamps are local-naive, their convention must be supplied and retained; an unresolved timezone cannot be silently labeled UTC. DST/irregular-series handling is a data-version change, not an unnoticed resampling step.

## API contract

| Endpoint | Purpose |
| --- | --- |
| `GET /healthz` | Process liveness; no inference. |
| `GET /readyz` | Artifact/session readiness; unavailable artifacts return a non-success status. |
| `GET /v1/models` | Registered model IDs, network dimensions, provenance and limitations. |
| `GET /v1/examples/{model_id}` | Small deterministic synthetic request to demonstrate the schema; no real observations implied. |
| `POST /v1/forecast` | Validate a single network history and return twelve forecast steps. |
| `GET /openapi.json` | Machine-readable API schema. |
| `GET /docs` | Interactive Swagger documentation. |

Request fields: `model_id`, `network_id`, `sensor_ids`, `observed_at`, `speeds`, `units`, and `interval_level` (supported levels explicitly enumerated). A response includes `request_id`, `model_id`, `artifact_sha256`, `network_id`, `data_kind`, `observed_at`, `forecast_timestamps`, `sensor_ids`, `units`, `point`, `lower`, `upper`, `interval_method`, `nominal_coverage`, `input_missing_fraction`, and `warnings`.

For a Laplace head, `point` is the predicted median/location and a central interval is `point ± (-log(alpha)) × scale`, where `alpha = 1 - interval_level`. The returned interval is model-based unless a verified calibration artifact explicitly replaces the multiplier. A descriptive nominal level is not a conditional coverage guarantee. Preserve raw model outputs and flag physically implausible predictions rather than silently clipping them and changing evaluation semantics.

Errors use meaningful HTTP statuses: 400/422 for invalid input, 404 for unknown model, 413 for oversized body, 429 for capacity/rate limit, and 503 for unavailable model. The JSON error contains a stable code and a useful message, not stack traces or local filesystem paths. The API does not accept arbitrary model paths, URLs, pickles, code, or uploads.

## Artifact format and release checks

Each release directory contains `model.onnx`, `manifest.json`, a model card, and export validation results. The manifest records:

- schema version, model ID, network and ordered sensor IDs;
- architecture, history/horizon, exact feature order, calendar convention;
- training-only normalization parameters and missing-value semantics;
- source checkpoint SHA-256, ONNX SHA-256, code revision, dependency versions;
- synthetic/real provenance and dataset digest if known;
- evaluation status, metric-file links, calibration status, intended use and limitations.

An ONNX artifact is loaded once at startup from a server-controlled directory, with CPU threads limited and hashes checked. It is immutable for a running process. A release requires finite outputs and agreement with PyTorch on multiple deterministic input cases, including missingness. A generated toy input tests mechanics, not real forecast accuracy. Only export the checkpoint already selected by the experiment protocol.

No untrusted checkpoint is deserialized by the public API. Offline export loads the repository's trusted tensor checkpoint with `weights_only=True`. Resume files are local experiment state, not public request inputs.

### Critical audit finding: GPU and CPU currently use different models

At the starting revision, `MambaBlock` registers the ordinary selective-scan weights and an independent optional `_FastMamba` module with different state and convolution sizes. CUDA inputs use the latter, CPU inputs use the former. Those are not two kernels over shared parameters. A GPU-trained checkpoint can therefore leave the CPU path untrained. Remove this automatic branch and use one parameterization on both devices. An optimized kernel may return only after numerical/gradient equivalence is demonstrated. Reject legacy checkpoints containing incompatible `_fast` parameters rather than silently discarding them.

## Training and reproducibility

The Kaggle notebook reads an attached dataset and source snapshot, reports GPU availability, verifies data, trains selected baselines under a shared protocol, evaluates, exports, and saves outputs. It installs experiment-specific missing packages only. It never installs the local CPU environment's full lockfile onto Kaggle or repeatedly recompiles `mamba-ssm` by default.

`last.pt` must include model, optimizer, scheduler, early-stop counter, best score, epoch, random-number generator states, data-loader shuffle state, and configuration. Saves are atomic. Resume validates data and architecture compatibility before continuing; `--init` remains a clearly separate weights-only warm start. Record dataset checksum, commit, seed, elapsed time and hardware. A fixed seed does not guarantee identical GPU arithmetic across library/hardware versions.

Local validation is restricted to tiny synthetic runs and tests. No real-data model is claimed trained until its Kaggle outputs are retrieved and inspected. A Kaggle job is not launched without authenticated account capability and an explicit selected experiment budget.

## Evaluation and promotion

Use the separate protocol in `experiment-plan.md`. Model selection uses tuning data; calibration has a distinct period; test data stays locked until decisions are frozen. Candidate quality includes point error, uncertainty, missingness robustness, runtime/memory and reproducibility. New model IDs are issued on any changes to weights, feature semantics, sensor order, normalization or calibration.

Release gates:

1. Unit/integration tests and data validation pass.
2. Resume behavior is exercised on a tiny run.
3. Artifact hashes, dimensions and numerical parity pass.
4. Model card accurately states data and evaluation status.
5. API rejects malformed, oversized, misordered, missing and nonfinite inputs.
6. Documentation examples use the actual schema and identify the synthetic demo.
7. Host readiness and one successful live forecast are checked before reporting an API as deployed.

The real-data promotion gate additionally requires completed baseline comparisons and the preregistered metrics. Failing a model-comparison gate is a useful research result; the deployed service can use the simpler model.

## Operations, privacy and availability

Requests are stateless. The application does not persist raw histories or precise request bodies. Logs contain request ID, model version, status and duration; infrastructure logs may still contain ordinary connection metadata. No user accounts or billing system are needed for the public demo. Optional server-side API-key protection can restrict a deployment; browser demos must not embed a secret.

Bound body size, matrix dimensions, concurrency and inference threads. A process-local rate limit is explicitly best-effort and resets on restart; it is not distributed abuse protection. CORS is a browser policy, not authentication. Do not trust arbitrary forwarded-IP headers. Resource exhaustion can make a free service unavailable; the UI must report cold starts/errors without pretending cached sample output is live inference.

The static site remains usable while the backend sleeps. Show the API URL and an editable endpoint setting so a user can run the same API locally. Persist neither submitted traffic histories nor secrets in browser storage. A request timeout has a clear retry action; no indefinite spinners or automatic repeated requests to keep a host awake.

Rollback means redeploying the previous known artifact/commit. No runtime download from arbitrary URLs is required. Free ephemeral storage is not used for online learning or a model registry. Upgrade or quota-reset instructions must never silently create costs.

## Deployment sequence

1. Build and check the existing docs app as a static export with the repository base path; include `.nojekyll` and all internal routes.
2. Publish using GitHub Pages from a built-artifact branch or Actions; verify actual public pages and assets.
3. Connect Render, create only the Free web service from the checked repository revision, and use the minimal inference dependency file.
4. Set the documented CORS origin and immutable artifact path; do not create a database or attach paid storage.
5. Check readiness, OpenAPI, a real HTTP forecast, limits/errors, and browser CORS; record the confirmed URL.
6. Update docs with that URL. Until then show “API deployment pending,” a local command, and reproducible examples.

If Render account access is unavailable, steps 1–2 and the complete deployable backend still proceed. The remaining account action is stated precisely. The user's publication request authorizes these deployments, but it does not authorize paid plans, purchases, or fabricated claims of validation.
