---
title: Introduction
description: How the city observations, forecasting studies and map app fit together.
group: Getting started
order: 1
---

## Observe the city

The [map app](/docs/trip-planner/) shows bus movements on real corridors. Speeds are measured over the preceding hour. A seven-day profile gives each road its own typical speed. Compare the same road at different times before calling a slowdown unusual.

## Forecast the next hour

The [adaptive selector](/docs/adaptive/) chooses between a local MLP, a graph network, trees, spatial Mamba and simple references. It needs multiple days of observations and validation within each city. The [hourly results](/docs/hourly-results/) test the algorithm on a separate US archive.

## Interpret the output

Bus times include stops. A nearby traffic control can sit on a parallel road. A fuel cost is conditional on the chosen assumptions. Use the [five-city study](/docs/india-study/) to see which comparisons were supported by data.

## Integrate the API

The [public API reference](/docs/api/) describes the separate five-minute synthetic demo. It cannot take a bus link ID as input.
