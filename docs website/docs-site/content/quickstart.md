---
title: Quickstart
description: Run the forecaster, the ablations and the closed-loop simulator on a laptop CPU.
group: Get started
order: 1
---

## What you need

Python 3.10 or newer and about 2 GB of free disk. Everything below runs on CPU. The reported runs used two cores.

```bash
git clone https://github.com/akrist-rai/reshaping-traffic
cd reshaping-traffic
pip install -r requirements.txt
```

## Generate the data

The real METR-LA files were not available when this was built, so the repo includes a generator for a METR-LA-like world: 60 sensors, 42 days, 5-minute steps, travelling rush-hour waves, random incidents and 2.7% missing readings.

```bash
python generate_data.py --nodes 60 --days 42
```

## Train and compare

```bash
python train.py --model stmamba --epochs 10          # full model
python train.py --model stmamba_static               # ablation: no adaptive graph
python train.py --model stmamba_nograph              # ablation: no graph attention
python train.py --model gru                          # baseline
python evaluate.py                                   # writes results/forecast_metrics.*
```

A full ST-Mamba run takes about 30 minutes on two CPU cores and a few minutes on a GPU. Checkpoints land in `runs/<name>/best.pt` with a `log.csv` beside them.

## Run the closed loop

```bash
python -m controllers.closed_loop_eval --days 3
```

This writes `results/closed_loop.csv` and one plot per load level.

## Run the v2 experiments

```bash
bash run_seeds.sh                                    # 3 seeds, v1 vs embeddings
python multiseed_eval.py                             # mean and std over seeds
python conformal_eval.py --run stmamba --shift 0.85  # interval coverage under a shift
```

## Use real METR-LA

Download `metr-la.h5`, `adj_mx.pkl` and `distances_la_2012.csv`, then convert and train:

```bash
pip install tables
python -m dataset.metr_la --h5 metr-la.h5 --adj adj_mx.pkl --dist distances_la_2012.csv
python train.py --data data/metr_la.npz --model stmamba --epochs 60 --batch 32 --d-model 64 --layers 3
python evaluate.py --data data/metr_la.npz
```

The real network has 207 sensors and dense attention is quadratic in that number, so use `--d-model 64` and a GPU if you have one. This repo has not been run on real METR-LA yet, so it makes no claim about those numbers.

## Run the tests

```bash
python -m pytest tests
```

Seven tests cover Mamba causality, window leakage, metric masking, the router and the simulator.
