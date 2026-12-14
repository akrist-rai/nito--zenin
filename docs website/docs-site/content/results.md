---
title: Results
description: Forecast accuracy, calibration and closed-loop routing, with what each does and does not show.
group: Evidence
order: 6
---

:::warning
Historical scope: this page describes the earlier synthetic experiments or design. The System design and Experiment protocol pages define the current direction. Real-data validation is still pending.
:::


:::warning
All numbers on this page come from a synthetic METR-LA-like world, one seed, CPU only. Do not quote them as METR-LA results.
:::

## Forecasting

Held-out test split, 60 sensors, mean absolute error in mph.

| Model | 15 min | 30 min | 60 min | RMSE 60 min | MAPE 60 min | Params |
|---|---|---|---|---|---|---|
| Historical Average | 2.00 | 2.00 | 1.99 | 2.65 | 4.6% | none |
| Persistence | 2.15 | 3.07 | 4.95 | 7.12 | 12.5% | none |
| GRU, no graph | 1.47 | 1.62 | 1.87 | 2.53 | 4.2% | 51k |
| ST-Mamba, no GAT | 1.40 | 1.48 | 1.57 | 2.14 | 3.5% | 12k |
| ST-Mamba, static graph | 1.35 | 1.41 | 1.52 | 2.06 | 3.4% | 20k |
| **ST-Mamba, full** | **1.34** | **1.40** | **1.49** | **2.02** | **3.2%** | 20k |

Each part earns its place. Mamba over time beats the GRU with about four times fewer parameters, graph attention adds roughly 0.1 mph at 60 minutes, and the adaptive graph adds about 0.04 more. The differences between the ST-Mamba variants are small and come from one seed, so they are suggestive, not proven. The gap to the GRU and to Historical Average is large.

![Error against forecast horizon for each model](/results/mae_vs_horizon.png)

### Calibration

The central 80% Laplace interval covers 80.5% of test readings.

## Closed-loop routing

Three simulated weekdays, 14 origin-destination pairs. Cells show the change in mean travel time against static shortest-path routing.

| Policy | Load 1.0 | Load 1.8 | Load 3.0 | Load 5.0 | Route switching (load 3) |
|---|---|---|---|---|---|
| Reactive | −3.1% | −11.0% | −21.6% | −29.7% | 0.58 |
| Reactive + split | −1.9% | −10.1% | −21.3% | −29.1% | 0.45 |
| Predictive | −1.2% | −9.0% | −19.8% | −28.6% | 0.27 |
| Predictive + risk | −1.4% | −9.4% | −20.7% | −29.7% | 0.29 |
| Oracle forecast | −2.0% | −10.1% | −21.5% | −29.5% | 0.45 |

Static shortest-path mean travel times were 26.9, 33.4, 48.8 and 84.5 minutes at the four loads.

![Closed-loop results at load 3.0](/results/closed_loop_load3.0.png)

### What this shows

Closed-loop control works: every adaptive policy cuts travel time against static routing, by 1 to 3% at light load and up to about 30% at heavy load.

Forecast-based routing is much more stable, with about half the route flips of reactive routing. At heavy load the uncertainty-aware variant also has the lowest peak bottleneck load.

### What it does not show

Forecasting did not reduce mean travel time beyond what simple reactive routing achieves, and a perfect forecast does not either. In this simulator most of the gain comes from reacting to load, not from predicting background traffic. The hypothesis that better forecasts mean faster trips is not supported here, and the simulator was not tuned to make it so. A harsher test, with faster-changing background traffic, longer trips and real METR-LA, is the obvious next experiment.
