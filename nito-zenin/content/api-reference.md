---
title: API reference
date: Dec 21, 2026
group: Serving
order: 11
status: {tag:measured}
decisions: D45, D59
---

::tldr Every endpoint of the local planner server, `nito-zenin/web/server.py`, with its method, parameters, limits and a real response. The examples were recorded in-process with FastAPI's test client against the repository's three-link test fixture (`tests/test_map_application.py`), not a real city and not over a network. It is a local development API: unauthenticated, not deployed, and it stores no rider identifiers.

:::metrics
7 | endpoints on the planner server | measured | #endpoints |
1000 | most trips per allocation request | measured | #allocate | = 50 cohorts, 8 routes each
120 | most extra trips per window in the replay | measured | #replay |
0 | rider identifiers stored | measured | #privacy |
:::

::figure serving | Serving: the browser, the Koa front end, the planner server with its endpoints, and the separate forecast service. | Koa proxies `/api` to the planner server; the forecast service is a second, separate Python server with its own API: `POST /v1/forecast`, `GET /v1/models`, `GET /healthz`.

## Endpoints {#endpoints}

:::matrix nito-zenin/web/server.py and nito-zenin/web/coordination.py
| Method and path | Function | Input | Errors | Status |
|---|---|---|---|---|
| `GET /api/cities` | `cities()` | `include_empty` (bool) | none | measured |
| `GET /api/{city}/network` | `network()` | city | 404 unknown city | measured |
| `POST /api/{city}/plan` | `plan()` | `Plan` body | 409 stale stamp, 422 no path or bad body | measured |
| `POST /api/{city}/collect` | `refresh()` | header `x-nito-refresh: 1` | 403, 409 busy, 429 within a minute, 503 no fresh data | measured |
| `GET /api/{city}/base` | `base()` | city | 404 | measured |
| `POST /api/coordination/allocate` | `coordinate()` | `Scenario` body | 422 over 1,000 trips or bad paths | simulated |
| `GET /api/coordination/replay` | `simulate()` | `demand` 0 to 120, `event`, `seed` 0 to 9999 | 422 out of range | simulated |
:::

## Cities {#cities}

`GET /api/cities` lists the cities with a snapshot on disk.

```json
[
  "bengaluru"
]
```

## Network {#network}

`GET /api/bengaluru/network` returns the latest snapshot's links with derived costs (one row of the fixture shown; `profile`, `signal`, `controls` and `places` trimmed).

```json
{
  "schema": 1,
  "city": "bengaluru",
  "source_updated": 900,
  "ist": "2026-12-17T15:36:48+05:30",
  "rows": [
    {
      "id": "bengaluru:a|b",
      "length_m": 1000,
      "speed": 30,
      "next_hour_kmh": 15,
      "free": 50,
      "seconds": 120.0,
      "delay_s": 48.0,
      "congestion": 40.0,
      "pattern": "recurring slowdown"
    }
  ]
}
```

## Plan {#plan}

:::annotated Request body (model `Plan`, extra fields forbidden) | json
{
  "origin": "a", ;; stop id, up to 128 characters; empty for the example trip
  "destination": "c",
  "period": "observed", ;; observed, forecast or typical
  "hour": 18, ;; 0 to 23, used with typical
  "price": 100, ;; fuel price in rupees per litre, above 0 and at most 500
  "stops": 1, ;; stops per km, 0 to 10
  "idle": 0.5, ;; idle share, 0 to 1
  "stamp": 900 ;; the source_updated the page loaded; a mismatch returns 409
}
:::

Response, trimmed to the fastest path (the fixture also returns `distance` and `fuel`):

```json
{
  "origin": "a",
  "destination": "c",
  "paths": {
    "time": {
      "links": [
        "bengaluru:a|b",
        "bengaluru:b|c"
      ],
      "seconds": 240.0,
      "metres": 2000.0,
      "delay": 96.0,
      "observed_seconds": 240.0,
      "forecast_seconds": 600.0,
      "signal": 1,
      "covered": 2
    }
  },
  "coordination": {
    "scope": "hypothetical additional trips",
    "trips": 36,
    "capacity": 24,
    "counts": {
      "time": 36,
      "distance": 0
    },
    "overflow_trips": 12,
    "fastest_minutes": 257.4,
    "coordinated_minutes": 257.4
  },
  "as_of": "2026-12-17T15:36:48+05:30",
  "period": "observed",
  "scope": "bus corridor scenario"
}
```

A stale stamp:

```json
{
  "status": 409,
  "detail": "New observations available. Reload the map."
}
```

## Collect {#collect}

`POST /api/{city}/collect` fetches the live feed for one city, only from the planner's own refresh button. Without the opt-in header:

```json
{
  "status": 403,
  "detail": "Use the refresh button on this server"
}
```

## Allocate {#allocate}

`POST /api/coordination/allocate` runs `controllers.coordination.allocate()` on any small network. The toy from [the allocator page](/docs/allocator/):

```json
{
  "links": {
    "fast": {
      "seconds": 600,
      "capacity": 30
    },
    "slow": {
      "seconds": 780,
      "capacity": 70
    }
  },
  "batches": [
    {
      "trips": 100,
      "routes": {
        "fast": [
          "fast"
        ],
        "slow": [
          "slow"
        ]
      }
    }
  ]
}
```

```json
{
  "scope": "simulation",
  "counts": {
    "fast": 33,
    "slow": 67
  },
  "loads": {
    "fast": 33,
    "slow": 67
  },
  "overflow_trips": 3,
  "network_seconds": 97202.09571428572
}
```

## Replay {#replay}

`GET /api/coordination/replay?demand=36&event=delay&seed=7` runs the Route lab's simulation and returns every window and the five policies' totals (windows and counts trimmed):

```json
{
  "scope": "synthetic",
  "seed": 7,
  "demand": 36,
  "event": "delay",
  "window_s": 30,
  "detection_s": 60,
  "false_alert_windows": 0,
  "policies": {
    "fastest": {
      "minutes": 6917.9,
      "peak": 1.816
    },
    "logit": {
      "minutes": 6262.6,
      "peak": 1.21
    },
    "split": {
      "minutes": 6303.1,
      "peak": 1.0
    },
    "periodic": {
      "minutes": 6276.6,
      "peak": 1.0
    },
    "coordinated": {
      "minutes": 6258.4,
      "peak": 1.0
    }
  }
}
```

Out of range (`demand=121`) returns 422 with FastAPI's validation detail.

## Privacy and limits {#privacy}

:::matrix What the server does not do
| Concern | Behaviour | Status |
|---|---|---|
| Rider identity | no identifiers, no trip storage, no dispatch | measured: code |
| Authentication | none: bind to localhost only | measured |
| Rate of live fetches | one per city per minute, one at a time | measured |
| Public read-only copy | `NITO_READONLY=1` refuses collection | measured |
| Compression | gzip above 1 KB | measured |
:::

Regenerate the examples with `python nito-zenin/tools/export_technical_data.py sim`; a test checks that every JSON block on this page is part of the recorded response.

:::callout claim
- The examples come from a three-link test fixture, so their values say nothing about a real city.
- No app or third party calls this API.
:::
