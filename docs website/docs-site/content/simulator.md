---
title: The simulator
description: A small closed-loop world where vehicles take time to drive and load roads as they arrive.
group: Concepts
order: 5
---

## How it works

The simulator is deliberately small. Each road slows down with load in a BPR style, and queues decay over time. Vehicles load a road when they arrive there, not when they depart, so a long trip contributes to congestion later in its journey.

Realised travel times are computed after the fact, on the speeds that actually happened, not on what the router expected. That is what lets a forecast be rewarded or punished.

## Load sweep

Load is the peak utilisation of the hottest road under static shortest-path routing. The experiments sweep 1.0, 1.8, 3.0 and 5.0, from light traffic to gridlock.

## What it does not model

Demand is fixed per origin-destination pair. There are no signals, no driver heterogeneity and no drivers who ignore advice. The forecaster is trained on unloaded traffic and applied to loaded speeds, which is a mild distribution shift. These limits are part of why the forecasting benefit for control is not demonstrated yet.

## An earlier version

A first version made trips instant. It could not reward a forecast at all, so it was rewritten so vehicles take time. The conclusion did not change, and the simulator was not tuned to make forecasting win.
