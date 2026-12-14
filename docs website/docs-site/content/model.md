---
title: The forecaster
description: Graph attention over sensors, a selective state-space scan over time, and a Laplace head that reports its own uncertainty.
group: Concepts
order: 3
---

:::warning
Historical scope: earlier synthetic work or proposals. See System design and Experiment protocol for the current research direction; real-data validation is pending.
:::


## Input and output

Input is a window of 12 steps (one hour) for every sensor, with five channels: z-scored speed, an observed-mask, sine and cosine of time of day, and day of week. Output is a speed forecast for the next 12 steps, plus a log-scale for each, in z-score space.

## One block

Each of the two layers applies graph attention across sensors at every timestep, then a Mamba scan over time for every sensor. Both use pre-norm and a residual connection.

```text
speeds [B,T,N,F] → linear + node embedding
  → L × [ GAT over sensors → Mamba over time ]
  → last state → head → mean and log-scale for 12 horizons
```

### Graph attention with a prior

Attention logits get an additive bias, the log of `0.7 × road adjacency + 0.3 × adaptive graph`. The adaptive graph is state-conditioned: it comes from the current hidden state compared against learned node embeddings. The road graph keeps attention from wandering, and the adaptive part lets it move when traffic does.

### Mamba

The selective scan is implemented in pure PyTorch, with `d_state=4`, `d_conv=3` and `expand=1` to keep CPU training fast. CPU and CUDA now use the same pure-PyTorch parameter path. The earlier optional CUDA branch used different weights and has been removed; GPU parity must be checked on Kaggle. A unit test checks that the scan is causal.

## The head

The head predicts all 12 horizons directly, as a residual on the last observed speed. It also predicts a log-scale for each horizon. Training uses a masked Laplace negative log-likelihood. The median of a Laplace distribution is the MAE-optimal point forecast, and the scale gives uncertainty from a single forward pass, with no Monte Carlo dropout.

## Missing data

Readings equal to 0 are missing. They are excluded from the loss and from every metric on raw speed, and a mask channel goes into the model. Normalisation statistics come from observed training readings only.

## Variants

| Name | What changes |
|---|---|
| `stmamba` | Full model: static plus adaptive graph |
| `stmamba_static` | Road graph only |
| `stmamba_nograph` | No graph attention, Mamba over time only |
| `stmamba_emb` | v2: adds time-of-day, day-of-week and time×node embeddings |
| `gru` | Per-sensor GRU baseline, no graph |
