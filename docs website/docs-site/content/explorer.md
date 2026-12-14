---
title: Network explorer
description: Inspect how one model’s predictions change across sensors and forecast horizons.
group: Get started
order: 3
---

## Explore a saved forecast

Choose a sensor on the diagram or from the selector. Switch between 15, 30 and 60 minutes to inspect its predicted speed. The chart shows the generated input history, the model's next-hour forecast and a nominal 80% interval.

{{component:network}}

## Read the visualization

**A schematic, not a road map.** The positions and connecting lines organize the sixty sensors visually. They are not geographic coordinates, drivable roads, or the model's learned adjacency.

**Model output, not live observations.** The values are a saved prediction from `synthetic-stmamba-v1` for the generated request returned by the examples endpoint. No live traffic source is connected. “Now” marks the final observation in that saved example, not the current clock time.

**An interval, not a promise.** The shaded region is a model-based Laplace interval. It has not been calibrated on real traffic, and a nominal level does not guarantee future coverage.

## Reproduce the example

Request `GET /v1/examples/synthetic-stmamba-v1`, then send the returned JSON to `POST /v1/forecast`. The API playground supports the same flow. Every forecast includes an artifact hash and the ordered sensor IDs, so clients can identify exactly which model and network they used.
