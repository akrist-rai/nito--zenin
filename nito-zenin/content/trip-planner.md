---
title: Planning your first trip
date: Dec 21, 2026
group: Using the planner
order: 19
---

::tldr Which stops can we actually plan between, and how do we choose them? In this guide, we’ll open the planner, pick a start and a destination, and see what happens when there is no route. Skip to [comparing routes](/docs/routes/) if you already have one on screen.

:::metrics
5 | Indian cities with real observed bus speeds | measured | /docs/data-status/ | = Bengaluru, Chennai, Delhi, Hyderabad, Mumbai
900 m | the farthest a map tap snaps to a covered stop | measured | #picking-two-stops |
0 | roads invented: a disconnected pair is refused | measured | #when-there-is-no-route |
:::

:::steps Your first trip
Start both sites | Install once, build, run the preview: map on port 8787, this guide on 8788.
Pick a city | Or collect the latest hour if the archive is empty.
Pick two stops | Type a name or tap the map; a tap snaps to the nearest covered stop.
Read the routes | Fastest, shortest and cheapest, then [compare them](/docs/routes/).
:::

## What you need first

The planner is a program that runs on your own computer, next to the saved city data. This documentation site is only a guide to it: there is nothing to plan with on this page. If you are reading the published guide, the planner links below point to your own machine and only work after you start it (see [Starting both sites](#starting-both-sites)). The route times are real observed bus speeds for covered stop pairs, {tag:measured} but they are not timetables and the group test at the bottom of the planner is a simulation. {tag:simulated}

## Opening the planner

[Open the trip planner]({{planner}}) if the local server is running. For a first visit, use the example trip to check the city, the observation time in IST and the three route options. On a machine without observations, choose a city and select **Collect latest hour**. You can also [try the Route lab]({{lab}}) while the city archive is empty.

## Starting both sites

Use Linux, Node 22.13 or later, npm and a Python 3.12 environment. From the repository root, install the dependencies once, build both sites and start the local preview.

```bash
python -m pip install -r requirements-india.txt -r requirements-api.txt
npm --prefix nito-zenin ci
npm --prefix nito-zenin/web ci
npm --prefix nito-zenin run build:all
npm --prefix nito-zenin run preview
```

The map opens on port 8787 and this guide on 8788. Restart the preview after rebuilding. The source time on the map tells you when the provider last measured traffic.

To include signals and bumps, download the optional map **before** collecting. These commands prepare Bengaluru. Substitute delhi, mumbai, hyderabad or chennai to prepare another city.

```bash
python -m scripts.india_overpass bengaluru
python -m india.pipeline --city bengaluru
```

Reload the planner after adding cities so the city list updates.

:::aside
The planner runs on localhost and exposes route data to the local browser.

Do not expose this server directly to the public internet.
:::

## Picking two stops

There are two ways to say where we’re going. We can type part of a stop name and pick a result from each list, or we can tap two points on the map. A tap isn’t very precise, so the planner looks for the closest **covered** stop within 900 metres of it, and uses that instead.[^1]

::diagram stop-snap

Search by name or stop ID. Check the ID and coordinates when two stops have the same name. Press Enter to accept the first match or Escape to restore your selection. Choose **pick on map** before tapping, then pick A followed by B.

Direction matters. Buses don’t always come back along the street they left on, so reversing a pair can fail: either the return trip uses different streets, or one direction has too little service to measure. If a pair works one way, try the other before deciding something is broken.

[^1]: Covered means we have measured bus speeds for that stop pair. A stop on the map without any readings can’t be planned through.

## When there is no route

Sometimes the stops we pick simply aren’t connected by any link we can measure. The planner refuses a disconnected request. It never draws the missing road as a straight line, because a shortcut that doesn’t exist on the ground would make the answer look better than it is.

::diagram no-road

Once a pair connects, head to [comparing routes](/docs/routes/) to see what fastest, shortest and cheapest really mean. Terms such as *link* and *support* are in the [glossary](/docs/glossary/).
