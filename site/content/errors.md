---
title: Troubleshooting
date: Dec 21, 2026
group: Help
order: 25
---

::tldr Why did the planner say no, or show an old reading? In this guide, we’ll walk through the usual suspects: missing stops, one-way trouble, stale snapshots and flaky connections.

:::steps Check in this order
Is the planner running? | The guide is static; the planner and lab run on your computer.
Is the city collected? | No observations, no stops.
Try the other direction | Buses often return on different streets.
Is the reading old? | The provider may not have published a new hour.
:::

## Quick answers

Most problems come down to one of a handful of causes. Start here, and read on if none of them fits.

| Symptom | Likely cause | Try |
|---|---|---|
| The planner or lab link on this site does not open | The planner runs on your own computer, not on this site | Start both sites from the repository, see [Starting both sites](/docs/trip-planner/#starting-both-sites) |
| A stop is missing | The city has no collected observations yet | Collect a snapshot, then refresh |
| Pune shows nothing | It needs a sufficiently fresh feed | Wait for a newer reading |
| No route found | The pair is disconnected | Try the pair the other way round |
| Reading looks old | The upstream data was stale | Reload, or collect a fresh observation |
| Tiles won’t load | The connection dropped | Use the local overview imagery |

## The stop isn’t there

With an empty archive, the city menu offers every configured city for a first collection. Once data exists, reopening the map lists cities with saved observations. Within a city, the search lists starting and ending stops separately. A link needs a valid reference speed to support a route. The first five-city study covers Bengaluru, Chennai, Delhi, Hyderabad and Mumbai. Pune is not part of the five-city study because its feed was not fresh enough. And traffic on roads without observed buses simply stays unknown, so a stop with no readings can’t be planned through.

## The route won’t connect

Reversing a pair often fails, because buses follow different streets in each direction, or one direction has too little service. Remember too that a tap on the map only snaps to a covered stop within 900 metres. If nothing is that close, the planner has nothing to offer, and it will refuse a disconnected pair rather than invent a road.

## The reading looks old

The refresh button gives two choices: reload the saved file, or collect a fresh observation. Collection is limited to once a minute per city. If the upstream data is itself stale, the previous snapshot stays available, which is why a “fresh” reading can look the same as the last one.

A running watcher can save newer observations in the background. Reload the saved data to see them. An unchanged source timestamp means the provider has yet to publish another hour. The optional map layer stays cached until you replace it.

## The map is blank

If the street tiles can’t load, the planner falls back to the overview imagery it keeps locally, so the links and routes still draw. Check your connection, then reload. The routes themselves don’t depend on the tiles.

## The time changed while I was planning

A background collection can replace the snapshot between opening the map and requesting a route. If the planner asks you to reload, note your stop IDs, select the time in the header and choose **Reload saved data**. Re-select your stops. Reloading resets the route so that its geometry, speeds and costs all refer to one snapshot.

## Only one period fails

Switch back to **Observed hour**. A pair can connect now and lose its only path when one link lacks a forecast or a typical speed for your chosen hour. In the hourly chart a disabled bar indicates missing coverage for the selected path. Try another hour or a nearby stop.

## I can see the guide but the app won’t open

The guide works on a static host. The planner and lab need the local Python server. Follow [Starting both sites](/docs/trip-planner/#starting-both-sites) from the full repository. If [Route lab]({{lab}}) runs, the server is reachable even if no cities have been collected. If a different design opens, check that the command uses the combined folder and that a previous preview is no longer using those ports.

## Driving directions are unavailable

The separate street service can time out or fail to find a road near one of the stops. Close the dialogue to keep the bus comparison. Before using the OpenStreetMap link, check [which coordinates it shares](/docs/privacy/).
