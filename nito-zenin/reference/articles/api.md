---
title: API reference
description: Send five-minute speed readings for a registered network and receive forecasts for the next 12 time steps.
group: API
order: 11
---

## Fixed-network API

The public demo uses a synthetic network. For the Indian corridor application use the [trip planner guide](/docs/trip-planner/). The [API quickstart](/docs/quickstart/) provides copyable requests for the synthetic model.

## Endpoints

The default base URL is `https://nito-zenin-api.onrender.com`. Send JSON with `Content-Type: application/json`.

| Method | Path | Returns |
|---|---|---|
| GET | `/v1/models` | Model IDs, networks, units and sensor order |
| GET | `/v1/examples/{model_id}` | A sample request for a registered model |
| POST | `/v1/forecast` | A forecast for each sensor and time step |
| GET | `/healthz` | Service availability |
| GET | `/readyz` | Model readiness and checksum validation |
| GET | `/openapi.json` | Machine-readable API schema |
| GET | `/docs` | Interactive OpenAPI reference |

## Request fields

The example uses `synthetic-stmamba-v1` with the network `synthetic-la-60`. Use the identifiers and sensor order from `GET /v1/models`. The Indian bus links use different identifiers and units.

| Field | Value |
|---|---|
| `model_id` | Registered model identifier |
| `network_id` | Network identifier for this model |
| `sensor_ids` | Ordered list of 60 sensor IDs for the example network |
| `observed_at` | Timestamp of the last input row with a UTC offset, aligned to five minutes |
| `speeds` | 12 rows of sensor readings, oldest first |
| `units` | `mph` |
| `interval_level` | `0.5`, `0.8` or `0.9` |

Use readings from 0 to 150 mph. The API treats `null` and zero as missing. Each sensor needs at least one valid reading, and at least half of all readings must be present. Omit unrecognised fields.

## Response fields

`forecast_timestamps` lists 12 times, from five through 60 minutes after `observed_at`. Each row of `point` contains the estimates in mph for one timestamp. Columns follow `sensor_ids` in the request.

For example, `point[5][0]` gives the first sensor’s prediction 30 minutes ahead. `lower[5][0]` and `upper[5][0]` give the corresponding interval bounds. A point-only response can return null for the interval arrays.

Check `warnings`, `data_kind` and `interval_method` before using the result. Keep `artifact_sha256` alongside stored forecasts to identify the model used.

See [errors and limits](/docs/errors/) for rejected requests and retry behaviour.
