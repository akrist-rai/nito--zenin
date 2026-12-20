---
title: Errors and limits
description: Identify rejected requests, handle rate limits and decide when to retry.
group: API
order: 12
---

## HTTP status codes

| Status | Meaning | Action |
|---|---|---|
| 401 | API key required | Send `X-API-Key` from a server-side client |
| 404 | Unrecognised model or path | Check the base URL and `GET /v1/models` |
| 413 | Body exceeds 256 KiB | Remove extra fields and check the matrix dimensions |
| 422 | Invalid request | Correct the sensor IDs, timestamp or speed history |
| 429 | Request or concurrency limit reached | Wait for the duration in `Retry-After` |
| 503 | Model unavailable or request failed | Check `GET /readyz` and retry with increasing delays |

## Check a 422 response

1. Fetch the sample request for the same model in the [API reference](/docs/api/).
2. Check the network ID and compare the sensor order with the sample.
3. Confirm that each of the 12 rows has one value per sensor. Supply speeds in mph. To convert km/h to mph, divide by 1.609344.
4. Check that `observed_at` includes an offset and falls on a five-minute boundary, such as `2026-01-15T08:00:00+05:30`.

## Rate limits

Each service process accepts up to 30 forecast requests per minute across all clients and runs up to two forecast requests at once. Send all sensors for a network in one request.

## Connection errors

If a browser request fails, check the API base URL and the allowed origins on the service. Use the [cURL example](/docs/quickstart/) to check the same request from a terminal. Keep API keys out of browser code and shared URLs.
