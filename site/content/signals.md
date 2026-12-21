---
title: Signals and bumps
date: Dec 21, 2026
group: Using the planner
order: 22
---

::tldr Does this route have a lot of traffic lights? In this guide, we’ll switch on the signals and bumps layers and see why those dots are hints rather than a count of how often a bus stops.

:::compare A dot on the map is a hint, not a stop
### What the layer shows
OpenStreetMap points tagged as traffic signals or bumps near a bus link. One junction can be four dots.
+++
### What it does not show {tag:unproven}
How often a bus stopped, how long the light is red, or anything learned about signal timing. The bus feed is one speed per link per hour.
:::

## Two extra layers

Next to the traffic overlay there are two optional layers: **signals**, which marks traffic lights, and **bumps**, which marks speed humps and other raised features. Unlike the coloured links, these aren’t measurements of buses. They’re point features from OpenStreetMap, put on the map so we have something to look at when a link is slower than we’d expect.

## Why a dot isn’t a stop

It’s tempting to count the signals along a route and multiply by a few seconds. Please don’t. A single junction is often drawn as several map nodes, so one real intersection can look like four dots.

::diagram junction

A flyover can also pass within the search radius of a signal that sits on the road *underneath* it, and a nearby traffic control may belong to a parallel street the bus never uses. None of these counts tell us how many times a vehicle actually stopped.

## Using them well

The best use of these layers is as a question, not an answer. If a link is flagged as slow, and a signal sits right at its end, that’s a plausible story. Missing dots can also reflect incomplete mapping. A nearby market, a bottleneck or an incident could explain a delay. Because bus times already include stopping, we never need to add the signals back on top.

Map points are © OpenStreetMap contributors.

These layers are separate from the project's idea that a model might learn signal timing from rider behaviour. That idea is {tag:unproven}: the signal layer only shows where OpenStreetMap says lights are, and the bus feed is too coarse (one speed per link per hour) to see a signal cycle. See [what we found](/docs/findings/#signals).

## Finding a specific signal

1. Open **signals**. The list starts with the nodes that have the most nearby bus links.
2. Search by OpenStreetMap node ID or a nearby stop name. Select a result to centre the map.
3. Check the links within 25 metres. The closest appears first. Select a direction to inspect its bus count and speed.
4. Return to **explorer** and compare the **Near traffic signals** and **Signals for review** filters. The first checks proximity. The second requires additional evidence of delay.

A mapped signal can have zero nearby bus readings. A dash in the route summary means there is no mapped coverage for the route. A zero with coverage means the mapped links have no matching points. Check the mapped-link count before comparing two routes.

If the layer is missing, follow the [map preparation steps](/docs/trip-planner/#starting-both-sites). The server displays nodes only when the saved map matches the version used to measure distances.
