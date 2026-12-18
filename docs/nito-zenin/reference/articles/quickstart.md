---
title: API quickstart
description: Fetch a sample request and get a one-hour speed forecast using cURL, Python or Node.js.
group: API
order: 10
---

## Example network

The example response uses a synthetic network with 60 ordered locations. This API is separate from the [Indian map application](/docs/trip-planner/).

## Request a forecast

Choose a language and copy the example. The first request gets a valid sensor history. The second sends that history to the model and saves its response in `forecast.json`.

{{component:requests}}

Run the cURL commands in a shell, or save the Python or Node.js example and run it with `python3 forecast.py` or `node forecast.mjs`. Use Node.js 22 or later for the JavaScript example. If you host the Python service locally, set the base address to `http://127.0.0.1:8000`.

## Read the first sensor

Use Python’s standard library to check the dimensions, print the model identity and read each horizon for the first sensor.

```python
import json
from pathlib import Path

data = json.loads(Path("forecast.json").read_text())
assert len(data["point"]) == 12
assert all(len(row) == len(data["sensor_ids"]) == 60 for row in data["point"])
print(data["model_id"], data["data_kind"], data["artifact_sha256"])
for i, row in enumerate(data["point"], start=1):
    print(data["sensor_ids"][0], i * 5, "min", row[0], data["units"])
print(data.get("warnings", []))
```

## Change one observation

Fetch the example using the selected client. In `speeds`, change the first number of the last row. Keep all other values fixed and repeat the POST request. Compare the first sensor’s five-minute estimate with the original response. The difference describes the model’s sensitivity to that input.

If the service rejects a request, check [errors and limits](/docs/errors/).
