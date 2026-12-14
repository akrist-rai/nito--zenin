---
title: About Nito Zenin
description: A small forecasting service, an open research process, and a clear account of what has been demonstrated.
group: Get started
order: 1
---

## Forecasts that can be examined

Nito Zenin studies how to predict the next hour of traffic speed for a known sensor network. The project pairs a documented API with reproducible experiments, so a prediction can be traced to its input history, model version and evaluation protocol.

The research question is practical: **which model offers the best balance of accuracy, reliability and serving cost when observations are incomplete or conditions change?** Graph–Mamba is one candidate. Simple baselines remain part of the comparison.

## What is available

| Surface | What it provides |
|---|---|
| Forecast API | Twelve five-minute predictions for the registered synthetic network |
| Network explorer | Saved model output, with selectable sensors and horizons |
| API playground | Editable inputs and requests to the hosted inference service |
| Research documentation | Literature map, system design, evaluation protocol and historical results |
| Kaggle workflow | Training, checkpoint recovery, evaluation and export instructions |

## What the current release establishes

The API is an engineering demonstration. Its bundled model was trained on synthetic data, and its exported output was checked against the original PyTorch implementation. These checks establish numerical consistency; they do not establish accuracy on real roads.

The next empirical milestone is a matched comparison on METR-LA, followed by PEMS-BAY if the available compute permits. Results will identify the exact dataset, split, seed and model artifact. Until those experiments are complete, the project makes no claim about real-world forecasting accuracy or reduced congestion.

## Intended use

Use this release to learn the forecasting interface, build a client, inspect model output, and reproduce the experiment workflow. It is not a source of current traffic, traffic-light states, route guidance or safety decisions.

The work is independent. Links to papers and other projects identify sources and context; they do not imply affiliation or endorsement.
