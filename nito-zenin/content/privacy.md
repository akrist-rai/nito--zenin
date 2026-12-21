---
title: Export and privacy
date: Dec 21, 2026
group: Reference
order: 21
---

::tldr Where do our coordinates go when we plan a trip, what is in the file we export, and what is the design intent for rider data in the coordination experiment? The last part is a design, not a running system, and not legal advice.

:::metrics
0 | rider identifiers taken or stored by the allocation endpoint | measured | #rider-data-in-the-coordination-experiment | = counts per route only
:::

::figure who-sees-what | Your browser talks to the local planner for routes and speeds, to OpenStreetMap for the visible map tiles, and, only after you confirm, to a public routing demo server for a driving route. | Who sees what when you plan a trip.

:::matrix Design intent for rider data in a future system
| Intent | Status |
|---|---|
| Riders opt in and can withdraw | not-built |
| Only aggregate counts per route and window leave an app | not-built |
| A random control group, with consent that says so | not-built |
| A cap on the extra time any one rider is given | not-built |
:::

## Who sees what

Most of the work happens on your own machine, but the map isn’t fully offline. The planner asks OpenStreetMap only for the street tiles that are visible on screen, and it keeps local overview imagery in case the connection drops.

:::callout note | What leaves your machine
Tile requests can reveal the area in view. Selecting **Open in OpenStreetMap** passes both endpoints directly in the directions URL. Selecting a signal’s map link shares its public node ID. If we ask for a driving route, the planner asks us to confirm first, then sends the selected endpoints to the [OSRM demo server](https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server). What comes back is a separate street path with directions and no live car traffic. For production traffic, use a dedicated routing service instead. The research forecasts don’t depend on the external road service at all.
:::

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

## Rider data in the coordination experiment

The sections above are about the planner. This one is about the coordination idea, where the question is what an app would have to share.

**What the code does today.** The Route lab and its allocation endpoint take counts of trips per route and the routes themselves. As written they take no rider identifiers, store no trips and dispatch nobody. The replay uses invented trips. There is no pilot, no connection to any ride-hailing or navigation company, and no audit of any of this by anyone outside the project.

### The design intent

These are goals for a future system, and none is built: {tag:not-built}

- Riders opt in. Taking part is voluntary and can be withdrawn.
- Only aggregate counts per route and time window leave an app. No individual's trip is shared with other apps or with a coordinator.
- A share of riders is left uncoordinated as a control group, drawn at random, so effects can be measured. This also needs consent that says so.
- No rider repeatedly gets the longer route. A cap on the extra time any rider can be given, and rotation credits, are part of the design.

### Data-protection law

 India's Digital Personal Data Protection Act, 2023, covers personal data, which includes location. Consent, a stated purpose and limits on how long data is kept all apply to anything that handles real riders. The review could not open the official text and the sources it did read disagree on some dates, so **we do not state the Act's details here and nothing on this site is legal advice**. Anyone planning a pilot with real riders should take legal advice first.
