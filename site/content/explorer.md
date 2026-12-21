---
title: Reading the traffic map
date: Dec 21, 2026
group: Using the planner
order: 21
---

::tldr What do the colours on the map actually mean? In this guide, we’ll read the traffic overlay, open a single link, and learn what counts as an unusual slowdown.

:::metrics
25% | speed loss, and at least 3 km/h, before a link counts as unusually slow | measured | #unusual-slowdowns | = both, so slow roads do not cry wolf
:::

## Colours

The traffic overlay colours each observed link by how much speed it has *lost*, as a percentage of that link’s own reference. The “own” part matters. A speed of 12 km/h might be a crawl on a ring road and perfectly normal outside a market, so comparing every road against the same number would colour half the city red for no good reason.

## Opening a link

Select a link and the panel tells us four things: the observed speed, the **support** behind it (how many readings it rests on, see the [glossary](/docs/glossary/)), the typical speed for that hour, and which model produced the next-hour value. Unknown speeds stay blank. Each link can use a different model, so two neighbouring streets can have forecasts that come from different places.

## Where the next hour comes from

Three sources appear in the panel, and they mean quite different things.

**Hourly profile** is the expected speed at the next clock hour, taken from the typical day. **Last observation** carries the latest speed forward, which is a good bet while a disruption is sustained. **Learned corrections** need a local history and a validation check before we’ll use them. No Indian city has enough history yet, so today the next hour comes from the profile or the last observation. The [forecasts page](/docs/forecasts/) explains why.

## Unusual slowdowns

A link is flagged as unusually slow when its speed is down by at least one quarter *and* by at least 3 km/h compared with what’s typical. Requiring both stops a drop from 5 to 3.5 km/h from raising an alarm on a road that’s always slow.

::diagram slowdown

The same raw speed on a different road might be completely ordinary, which is why we always compare a link with itself.

:::aside
The survey ranks candidates, and a candidate is a hypothesis.

An empty list can simply mean there wasn’t enough evidence, so confirm any hotspot independently before acting on it.
:::

## Finding a corridor

Choose **explorer**, then search for a stop name or part of the directed link ID. The first three measures describe the full snapshot. The count below the filters describes your matches. The default list puts the largest delays in seconds first. The map colours use percentages, so a long amber link can cost more time than a short red one.

| Colour | Speed loss against reference |
|---|---|
| Green | Below 30% |
| Amber | At least 30% and below 50% |
| Red | At least 50% |

The explorer uses the observed hour even when the planner is set to a different period. Select a result and choose **Start here** to use its first stop or **End here** to use its second. The planner keeps the other endpoint.

## Choosing a filter

A **recurring slowdown** has at least 30% speed loss and a typical speed at or below three quarters of the reference. An unusual slowdown takes priority when both rules apply. Historical hotspots come from earlier checks and cannot establish a current incident.

The two probability filters change the meaning of the colours. They rank links by the estimated chance of an unusual drop or rise next hour. Green, amber and red now use the same thresholds on probability. An unavailable probability means the estimate has yet to pass [local checks](/docs/forecasts/).
