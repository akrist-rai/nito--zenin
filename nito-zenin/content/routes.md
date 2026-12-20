---
title: Comparing routes
date: Dec 20, 2026
description: Is the fastest route also the shortest, and is either of them cheap to drive? In this guide, we’ll compare three goals on the same pair of stops and watch how the answer changes through the day.
group: Getting started
order: 2
---

## Three goals, one graph

Once we have a start and a destination, the planner can search for the best route in three different ways. **Fastest** minimises total time, **shortest** minimises metres, and **lowest fuel** minimises a petrol estimate that we can configure. All three search the same supported links, so it’s perfectly normal for one route to win all three.

::diagram three-goals

It’s worth being clear about what these numbers are. Travel times use bus speeds, which include stopping at stops. They leave out service schedules, walking, actual transfers and whether a turn is legal. The petrol figures assume a particular car, so they cannot guarantee a saving. Treat every value as a scenario for a fixed observation period.

## Observed, next hour, typical

The same route can be scored against three different pictures of the city, and the planner lets us flip between them.

**Observed hour** uses the trailing median at the time displayed on the map. **Next hour** uses the selected forecast for each link. **Typical hour** uses the matching seven-day median. If a link is missing a reading for the hour we asked about, it drops out of that comparison altogether, rather than being filled in with a guess.

## Trying every hour

The bar chart under the route holds the selected path fixed and recalculates its duration at each clock hour. That tells us how much it costs to leave at nine instead of seven.

::diagram hour-bars

Tapping a bar does something slightly sneaky: it runs a fresh search for that hour. The best path at nine in the morning isn’t guaranteed to be the best path at seven, so the route on the map can change underneath us. That’s a feature, not a bug.

## Reading trip insights

**Extra time** adds up the seconds lost against each link’s reference speed. A kilometre at 12 km/h takes five minutes. At a reference speed of 20 km/h it takes three. That link adds two minutes to the estimate. Select **Largest delay** to locate the biggest contribution, or expand the route segments to inspect each speed.

**Same path** keeps the route fixed when comparing the observed and next hours. A missing estimate on one segment makes the next-hour total unavailable. Switch to **Next hour forecast** to search for a different complete path.

## Changing the fuel estimate

Open **fuel** and try changing only the price per litre. The rupee totals change in proportion to the price. The litres and winning path stay the same. Changing restarts per kilometre or the fraction of extra time spent idling can change which path wins. The calculation assumes a 1,200 kg petrol car travelling at bus corridor speeds.

## Sending a group

Open **What if 36 trips leave together?** The planner combines identical paths and gives each link an assumed budget of 24 extra trips. Two paths that share a link draw on the same budget. If every option uses one path, 12 of the 36 trips exceed the budget even after coordination.

The totals count vehicle-minutes for the extra trips. Actual spare capacity is unknown. The [Route lab](/docs/route-lab/) adds background traffic and a second group so you can see who else is affected.

## Getting street directions

For a separate street estimate, choose **driving route**. Review [where the coordinates go](/docs/privacy/) before choosing **Load driving route**. Select an alternative or focus a turn by selecting a direction. The coloured overlay still describes buses. Choose **Bus corridors** to return to the comparison.
