---
title: The controller
description: How forecasts become routing decisions, and why the split is guarded.
group: Concepts
order: 4
---

:::warning
Historical scope: earlier synthetic work or proposals. See System design and Experiment protocol for the current research direction; real-data validation is pending.
:::


## What it decides

For each origin-destination pair the router finds the best route and an alternative. A logistic rule turns the cost gap into a traffic split.

## Pieces

**Time-dependent costs.** A road's cost is the forecast speed at the time a vehicle is expected to be on it, not the speed now. `arrival_minutes` estimates when the vehicle reaches each road.

**Stability guard.** `RouteStabilityGuard` limits how fast the split may change, with a maximum step of 0.15 per decision. Without it the split flips between routes every step and the network oscillates.

**Risk penalty.** The predictive-risk policy scores a road by mean minus β times the predicted scale, so a road whose forecast is uncertain costs more.

## Policies

| Policy | Idea |
|---|---|
| `shortest` | Static shortest path, never changes |
| `reactive` | All-or-nothing on current speeds |
| `reactive_split` | Reactive with the logistic split and guard |
| `predictive` | Forecast costs at the arrival time, with split and guard |
| `predictive_risk` | Predictive plus the risk penalty |
| `oracle` | Predictive with the true future speeds, an upper bound |

## Why prediction and control are separate

The forecaster knows nothing about routing, and the router only reads a speed forecast and a scale. That keeps the forecast score honest and makes the oracle a one-line swap.
