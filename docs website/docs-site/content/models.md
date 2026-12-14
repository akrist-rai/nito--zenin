---
title: Model card
description: The release contract, provenance and limitations of the currently served model.
group: Build
order: 12
---

## Current model

| Property | Value |
|---|---|
| Model ID | `synthetic-stmamba-v1` |
| Network ID | `synthetic-la-60` |
| Training data | Synthetic traffic-speed sequences |
| Sensors | 60, in the exact order returned by `/v1/models` |
| Input | 12 observations per sensor, at five-minute cadence |
| Output | 12 horizons: 5 through 60 minutes |
| Units | Miles per hour |
| Architecture | Graph attention, selective state-space blocks and a Laplace head |
| Serving runtime | ONNX Runtime on CPU |
| Interval status | Nominal, uncalibrated |

## Evidence and provenance

The source checkpoint is part of the original synthetic study. Three export cases, including missing observations, matched PyTorch output within the declared numerical tolerance. The manifest records the checkpoint hash, exported model hash, feature schema and normalization values.

The original dataset checksum was not retained in the older run. The manifest reports that field as unknown. New training runs record it automatically.

Historical synthetic results appear in the experiment archive. The current deployment does not add real-data validation to those results. Local latency measurements also describe one warm CPU process, not end-to-end hosted latency.

## Input restrictions

A valid request must use the registered network and ordered sensor list. Shape alone is insufficient. The model's learned node identities cannot be assigned to arbitrary roads.

Zero and `null` both denote missing readings in the current feature schema. Consequently, this release cannot distinguish a genuine zero-speed observation from a missing one. Each sensor must have at least one observed value, and requests with more than half the history missing are rejected.

## Limitations

The model has not been evaluated on real METR-LA traffic. Its intervals have no real-world coverage guarantee. It does not supply live data, control signals, or route vehicles. Predictions are not silently clipped to physical bounds; warnings describe outputs that need inspection.

## Promotion criteria

A real-data release needs documented data permissions and provenance, frozen model selection, multiple-seed comparisons, missingness tests, calibration reporting, export parity and a measured CPU serving budget. Any change to weights, sensors or feature semantics receives a new model ID.

See the [versioned artifact](https://github.com/akrist-rai/nito--zenin/tree/main/artifacts/synthetic-stmamba-v1) for the manifest, numerical checks and model file.
