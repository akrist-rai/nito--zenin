---
title: Inspect forecasts
description: Understand which model supplied a link estimate and what happens when history is missing.
group: Guides
order: 4
---

## Inspect a road

Open Traffic explorer in the [local application](/docs/trip-planner/). Select a stop pair to read the measured hour, speed reference, evidence count and next-hour source. Unknown speeds stay blank. Each link can use a different model.

## Interpret the source

Hourly profile means the expected speed at the next clock hour. Last observation means the latest speed is carried forward. Learned corrections require a local history and validation check. Read the [selector design](/docs/adaptive/) and [benchmark](/docs/hourly-results/).

## Identify changing conditions

A drop of at least one quarter and at least 3 km/h relative to typical conditions flags an unusual slowdown. The same raw speed on another road may be normal. Survey ranks are hypotheses that require independent confirmation.
