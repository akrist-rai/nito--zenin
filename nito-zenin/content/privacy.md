---
title: Export and privacy
date: Dec 20, 2026
description: Where do our coordinates go when we plan a trip, and what is in the file we export? In this guide, we’ll follow the data, save a route as GeoJSON, and keep it private.
group: Help
order: 7
---

## Who sees what

Most of the work happens on your own machine, but the map isn’t fully offline. The planner asks OpenStreetMap only for the street tiles that are visible on screen, and it keeps local overview imagery in case the connection drops.

::diagram who-sees-what

Tile requests can reveal the area in view. Selecting **Open in OpenStreetMap** passes both endpoints directly in the directions URL. Selecting a signal’s map link shares its public node ID. If we ask for a driving route, the planner asks us to confirm first, then sends the selected endpoints to the [OSRM demo server](https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server). What comes back is a separate street path with directions and no live car traffic. For production traffic, use a dedicated routing service instead. The research forecasts don’t depend on the external road service at all.

## Saving a route

Select a connected bus corridor and choose **GeoJSON** below the route details. Each feature is one directed stop pair. The line coordinates run longitude first, then latitude. The filename combines the city and the selected objective, for example `delhi-time.geojson`. The file contains only that bus path.

| Field | How to read it |
|---|---|
| `link` | The directed stop pair, including the city prefix |
| `kmh` | The speed used for this segment in the selected period |
| `asOf` | The snapshot’s source time, including its time-zone offset |
| `basis` and `hour_ist` | The selected period and, for a typical day, the clock hour |
| `forecast_kmh` | The same segment’s next-hour estimate, if available |
| `slow_probability` and `fast_probability` | Fractions between zero and one, or `null` when unavailable |

The collection’s `metadata` records stop IDs, the objective, total seconds, distance, petrol assumptions and the group simulation. To inspect a download, put it in an empty folder and run this example there.

```python
import json

from pathlib import Path

files = list(Path(".").glob("*.geojson"))
assert len(files) == 1, "Keep one route in this folder"
with files[0].open() as f:
    route = json.load(f)

for feature in route["features"]:
    lon, lat = feature["geometry"]["coordinates"][0]
    print(feature["geometry"]["type"], lon, lat)
```

:::aside
Exported GeoJSON contains geometry and estimated speeds.

Keep it private, and inspect the source terms before sharing it.
:::

## Keeping it reproducible

A route is only as repeatable as the observations behind it, so store the originating snapshot and the petrol assumptions alongside the file. A new collection can change which links are supported. And remember that the exported line doesn’t describe turn permissions or approved driving directions; it’s a record of what buses did, not a set of instructions.
