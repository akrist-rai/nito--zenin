---
title: Plan a trip with Nito Zenin
date: Dec 20, 2026
description: How long will the bus really take if we leave in an hour? In this guide, we’ll pick two stops, compare routes on measured bus speeds, and check the next hour against a typical day before we leave. Start with [the trip planner](/docs/trip-planner/) or skip to [troubleshooting](/docs/errors/).
group: Getting started
order: 0
---

Most travel apps hand you one number for the whole city: traffic is “moderate”, the trip takes forty minutes. A bus doesn’t live on the average, though. It lives on one particular string of roads, and a single bad junction can eat ten minutes while everything else flows freely. Nito Zenin looks at the city **link by link**, where a link is the stretch of road between two consecutive bus stops, in one direction.

::diagram city-vs-link

The speeds come from measured bus movements, reported as a median over the preceding hour. A seven-day profile gives each link its own **typical** speed, so we can tell a road that is slow every evening from one that is slow *today*. On top of that, a forecast guesses what the next hour will look like.

We’ll build up the picture one page at a time, and every page is short enough to read standing at a bus stop.

## What the numbers mean

The map combines observed speeds, typical values and estimates. Check the selected period before reading a colour. A link only has a speed when buses actually drove it, so some roads are simply blank, and we’d rather show a gap than guess.[^1] Bus times include the time spent stopping to let people on and off. They leave out timetables, walking to the stop, real transfers, and whether a turn is legal.

[^1]: Coverage changes from city to city and from hour to hour. Traffic on roads without buses stays unknown.

:::aside
The planner reads saved city observations on your computer. The Route lab can run without them.

Please don’t expose that server directly to the public internet. The documentation you’re reading is a static export and needs no data at all.
:::

## Where to go next

If you’re new, read these in order. If you’re stuck, jump to the last one.

- [Planning your first trip](/docs/trip-planner/): find covered stops, or tap two points on the map.
- [Comparing routes](/docs/routes/): time, distance and petrol cost across departure hours.
- [Route lab](/docs/route-lab/) lets you test what happens when two groups share a junction.
- [Reading the traffic map](/docs/explorer/): what the colours and the street details are telling us.
- [Signals and bumps](/docs/signals/): explore a junction and the bus readings near it.
- [Understanding forecasts](/docs/forecasts/): what is typical, and when to expect an unusual slowdown.
- [Export and privacy](/docs/privacy/): save a path and check where coordinates are shared.
- [Troubleshooting](/docs/errors/): missing stops, broken connections and old readings.
