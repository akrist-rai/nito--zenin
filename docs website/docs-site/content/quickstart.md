---
title: Quickstart
description: Run the synthetic forecasting API, explore the contract, then train on Kaggle.
group: Get started
order: 0
---

## What you can use now

The repository includes a CPU forecasting API and a small exported model trained on synthetic data. It predicts 12 five-minute steps for its fixed 60-sensor synthetic network. There is no live traffic feed, arbitrary-city forecasting, or real-world routing endpoint.

The public documentation is separate from the Python backend. Until a backend is connected, use a local server or deploy the included Free Render configuration. The playground asks for the actual endpoint; it never substitutes fabricated predictions.

## Run the API

```bash
git clone https://github.com/akrist-rai/nito--zenin.git
cd nito--zenin
python3.12 -m venv .venv-api
source .venv-api/bin/activate
python -m pip install -r requirements-api.txt
python -m uvicorn service.app:app --host 127.0.0.1 --port 8000 --workers 1 --no-access-log
```

Open `http://127.0.0.1:8000/docs` for interactive OpenAPI documentation. PyTorch is not needed for serving.

```bash
curl --fail http://127.0.0.1:8000/readyz
curl --fail http://127.0.0.1:8000/v1/examples/synthetic-stmamba-v1 -o request.json
curl --fail http://127.0.0.1:8000/v1/forecast \
  -H 'Content-Type: application/json' --data-binary @request.json
```

The example contains generated input speeds, not observed traffic. Forecast responses carry the model hash, sensor order, timestamps, uncertainty method and limitations.

## Train on Kaggle

Open [the Kaggle notebook](https://github.com/akrist-rai/nito--zenin/blob/main/notebooks/kaggle_research.ipynb). Attach trusted data, set its input paths and timezone, then run a linear baseline first. Preserve run folders and the environment manifest before the free session ends. The notebook has been syntax-checked locally but has not been executed on Kaggle.

Start with the experiment protocol and system design before selecting models. The old routing results remain historical synthetic evidence.
