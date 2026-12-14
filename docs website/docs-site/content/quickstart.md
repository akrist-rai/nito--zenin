---
title: Quickstart
description: Make a complete forecast request against the public API in a few minutes.
group: Get started
order: 2
---

## Make your first forecast

The public API is available at `https://nito-zenin-api.onrender.com`. No API key is required for this shared research demo. It serves the synthetic model described in the model card.

The free host may sleep between requests. Allow up to two minutes for the first response, then retry if the host is still starting.

### 1. Get the example

```bash
curl --fail --max-time 120 \
  https://nito-zenin-api.onrender.com/v1/examples/synthetic-stmamba-v1 \
  -o request.json
```

This downloads a generated one-hour history for the registered sixty-sensor network. These are demonstration inputs, not observed road conditions.

### 2. Request a forecast

```bash
curl --fail --max-time 120 \
  https://nito-zenin-api.onrender.com/v1/forecast \
  -H 'Content-Type: application/json' \
  --data-binary @request.json
```

The result contains twelve forecast rows, one for each five-minute horizon. Each row contains sixty sensor values in the order of `sensor_ids`.

### 3. Read the result

- `point[0][0]` is the first sensor's forecast five minutes ahead, in mph.
- `lower` and `upper` describe nominal model intervals. They are not calibrated guarantees.
- `model_id` and `artifact_sha256` identify the model that produced the response.
- `data_kind` and `warnings` describe the evidence boundary and input limitations.

Use the API playground to edit inputs in your browser, or open [the interactive OpenAPI reference](https://nito-zenin-api.onrender.com/docs).

## Python example

Install `requests` in your Python environment, then run:

```python
import requests

base = "https://nito-zenin-api.onrender.com"
example = requests.get(
    f"{base}/v1/examples/synthetic-stmamba-v1", timeout=120
)
example.raise_for_status()
response = requests.post(
    f"{base}/v1/forecast", json=example.json(), timeout=120
)
response.raise_for_status()
forecast = response.json()
print(forecast["point"][0][0], forecast["units"])
```

## Bring your own observations

Keep the exact network and sensor order from `/v1/models`. Send twelve rows, oldest first, at five-minute cadence. Supply the final observation time with a UTC offset. Values are in mph; zero and `null` both mean missing in this release.

The current model accepts its synthetic network only. It cannot forecast arbitrary roads by relabeling sensor IDs. A real network needs its own trained and evaluated artifact.

## Run locally

```bash
git clone https://github.com/akrist-rai/nito--zenin.git
cd nito--zenin
python3.12 -m venv .venv-api
source .venv-api/bin/activate
python -m pip install -r requirements-api.txt
python -m uvicorn service.app:app --host 127.0.0.1 --port 8000 --workers 1 --no-access-log
```

Open `http://127.0.0.1:8000/docs`. Serving uses ONNX Runtime and does not require PyTorch. To train a new candidate, follow the Kaggle guide and experiment protocol.
