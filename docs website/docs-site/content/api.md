---
title: API reference
description: The request contract, response fields and a live client for the forecast service.
group: Build
order: 11
---

## Try the forecast service

Base URL: `https://nito-zenin-api.onrender.com`. Load the generated example, then send a forecast. The request editor exposes the full JSON contract. The shared demo needs no key; the free host may take about a minute to wake.

The example and deployed weights are synthetic. A successful request demonstrates the interface, not accuracy on real traffic.

{{component:playground}}

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/healthz` | Process liveness |
| GET | `/readyz` | Loaded model and checksum validation |
| GET | `/v1/models` | Model manifest, sensor order, units and limitations |
| GET | `/v1/examples/{model_id}` | Generated input example; not a traffic observation |
| POST | `/v1/forecast` | Forecast the registered network |
| GET | `/docs` | Interactive OpenAPI reference |
| GET | `/openapi.json` | Machine-readable API contract |

## Request contract

Send JSON with `model_id`, `network_id`, ordered `sensor_ids`, `observed_at`, and `speeds`. `speeds` must be exactly `[12, N]`, oldest row first. `observed_at` is the time of the final input row and must include a UTC offset on a five-minute boundary. All readings are in mph, from 0 to 150. `null` and zero mean missing in this schema. Every sensor needs at least one observation; more than 50% missing data is rejected.

The model catalog defines N, network and exact sensor order. The initial model is `synthetic-stmamba-v1`, network `synthetic-la-60`, N=60. This model does not accept arbitrary real roads. `units` must be `mph`; `interval_level` can be 0.5, 0.8 or 0.9. Unknown fields and nonfinite numbers are rejected.

## Response contract

`point`, `lower` and `upper` are `[12, N]` matrices in mph, with `forecast_timestamps` from five through sixty minutes after the input. Lower/upper may be null for point-only models. Intervals are **nominal Laplace outputs**, not a guarantee of real-world coverage. Outputs are not silently clipped. Read `warnings`, `data_kind`, `interval_method` and `artifact_sha256` before using predictions.

## Errors and limits

| Status | Meaning | Client action |
|---|---|---|
| 401 | Optional deployment key required | Send `X-API-Key`; never embed a secret in public source |
| 404 | Unknown model | Read `/v1/models` |
| 413 | Body exceeds 256 KiB | Reduce request to the documented shape |
| 422 | Invalid schema or network/history | Correct the error; do not retry unchanged |
| 429 | Shared rate or concurrency limit | Respect `Retry-After` |
| 503 | Model unavailable or inference failed | Retry with bounded exponential backoff |

One process permits 30 forecast requests per minute across all clients and at most two simultaneous inference calls. This is a shared educational demo, not a guaranteed production service. Free hosting can sleep; allow up to two minutes for a cold start and handle non-JSON hosting error pages. No keep-alive bots are needed.

The service stores no submitted history and logs only request ID, model and timing for successful inference. Hosting infrastructure can retain connection logs under its own policy. Do not send sensitive data.

## Python client

```python
import json
import urllib.request
base = 'https://nito-zenin-api.onrender.com'
with urllib.request.urlopen(base + '/v1/examples/synthetic-stmamba-v1', timeout=120) as r:
    example = json.load(r)
request = urllib.request.Request(base + '/v1/forecast',
    data=json.dumps(example).encode(), headers={'Content-Type': 'application/json'})
with urllib.request.urlopen(request, timeout=120) as r:
    result = json.load(r)
print(result['point'][0][0], result['warnings'])
```
