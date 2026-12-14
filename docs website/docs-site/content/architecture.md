---
title: Architecture
description: How data flows from sensors to forecasts to routing decisions, and what v2 adds.
group: Concepts
order: 2
---

:::warning
Historical scope: this page describes the earlier synthetic experiments or design. The System design and Experiment protocol pages define the current direction. Real-data validation is still pending.
:::


## The two phases

Phase 1 forecasts road speeds 5 to 60 minutes ahead. Phase 2 uses those forecasts to route vehicles and measures, in a closed-loop simulator, whether control reduces travel time. The two are kept separate on purpose: you can score the forecaster without a simulator, and you can swap the forecaster without touching the router.

{{figure:pipeline}}

## Layers

| Layer | Code | Job |
|---|---|---|
| Data | `dataset/` | Build or load the sensor network, mask missing readings, split in time order |
| Forecaster | `model/` | Graph attention across sensors, Mamba over time, Laplace head |
| Evaluation | `evaluate.py`, `utils/metrics.py` | Masked MAE, RMSE and MAPE on raw speeds, interval coverage |
| Controller | `controllers/` | Best and alternate route, guarded split, time-dependent costs |
| Experiment | `controllers/closed_loop_eval.py` | Load sweep, policies, oracle upper bound |

## v2 architecture

v2 keeps the graph-attention plus time-Mamba core, because the newest papers (GAMMA-Net, FAST, ST-MambaSync) are built on the same idea. It adds better inputs, a spatial scan, calibrated uncertainty, drift handling and a controller that expects herd effects. Items outlined in the accent colour are new.

{{figure:v2}}

Two choices in v2 have no direct support in the literature: the exact layer order, and the claim that a sensor-axis scan helps on this network. Both need ablations before they are trusted.
