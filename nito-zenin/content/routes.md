---
title: Comparing routes
date: Dec 21, 2026
group: Using the planner
order: 20
---

::tldr Is the fastest route also the shortest, and is either of them cheap to drive? In this guide, we’ll compare three goals on the same pair of stops and watch how the answer changes through the day.

:::metrics
3 | goals searched on the same links: fastest, shortest, lowest fuel | measured | #three-goals-one-graph |
36 | trips in the group stress test, sharing an invented budget of 24 extra trips per link | assumed | #sending-a-group | - compared only with a herd
:::

:::compare Three pictures of the same route
### Observed hour {tag:measured}
The trailing median at the time shown on the map.
+++
### Next hour
Each link's selected forecast; for Indian cities today that is the typical-day profile or the last observation.
+++
### Typical hour {tag:measured}
The median over the days collected so far: five days, not yet a week.
:::

## Three goals, one graph

Once we have a start and a destination, the planner can search for the best route in three different ways. **Fastest** minimises total time, **shortest** minimises metres, and **lowest fuel** minimises a petrol estimate that we can configure. All three search the same supported links, so it’s perfectly normal for one route to win all three.

::diagram three-goals

It’s worth being clear about what these numbers are. Travel times use bus speeds, which include stopping at stops. They leave out service schedules, walking, actual transfers and whether a turn is legal. The petrol figures assume a particular car, so they cannot guarantee a saving. Treat every value as a scenario for a fixed observation period.

## Observed, next hour, typical

The same route can be scored against three different pictures of the city, and the planner lets us flip between them.

If a link is missing a reading for the hour we asked about, it drops out of that comparison altogether, rather than being filled in with a guess.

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

Open **What if 36 trips leave together?** This is a {tag:simulated} stress test with {tag:assumed} numbers. The planner combines identical paths and gives each link an invented budget of 24 extra trips. Two paths that share a link draw on the same budget. If every option uses one path, 12 of the 36 trips exceed the budget even after coordination.

The totals count vehicle-minutes for the extra trips. Actual spare capacity is unknown, and the comparison is only against everyone taking the fastest path. Riders who choose for themselves would use less time than that baseline, so the gap overstates the benefit. The [Route lab](/docs/route-lab/) adds background traffic, a second group and a second baseline so you can see how much the answer depends on who you compare with.

## Getting street directions

For a separate street estimate, choose **driving route**. Review [where the coordinates go](/docs/privacy/) before choosing **Load driving route**. Select an alternative or focus a turn by selecting a direction. The coloured overlay still describes buses. Choose **Bus corridors** to return to the comparison.
