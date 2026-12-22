---
title: Inference cost
date: Dec 21, 2026
group: Serving
order: 13
status: {tag:measured} {tag:unproven} {tag:not-built}
decisions: D26, D45
---

::tldr What it costs to run the models and the allocator, measured on one shared laptop CPU (report 03, single thread, ONNX Runtime): ST-Mamba takes 16.3 to 22.8 ms per call, the MLP about 0.27 ms, and three quarters of an MLP request is spent rendering JSON. Both neural models grow roughly with the square of the sensor count, so neither serves a 3,000 to 5,000-link Indian city as built. The fixes (a forecast cache, a faster JSON renderer, a compiled allocator, sparse graph layers) are proposals: some were prototyped and measured, none is in the code. {tag:measured} for timings; {tag:not-built} for every fix.

:::metrics
16.3 to 22.8 ms | ST-Mamba per call, p50 over five runs, 207 sensors | measured | #where | - shared machine
0.26 to 0.28 ms | MLP per call, p50 | measured | #where | + the cheap path
2.84 ms | of an MLP request is JSON rendering (validate 0.14, model 0.79) | measured | #where | - three quarters
112 to 162 | times faster: a compiled allocator prototype, identical output | measured | #proposals | = not in the code
:::

## Where one request spends its time {#where}

::chart request-time | Validating and predicting are under 1 ms; rendering nested float lists with the standard library is the cost.

:::matrix Per-model cost (batch 1, one thread, ONNX Runtime, 207 sensors)
| Item | Directed MLP | ST-Mamba | Status |
|---|---|---|---|
| ONNX size | 881,800 B | 586,971 B | measured |
| `session.run` p50 | 0.26 to 0.28 ms | 16.3 to 22.8 ms | measured |
| Memory after load | 69 MB | 70 MB | measured |
| Full forecast app | 103 MB | | measured |
| Weights | 131,814 parameters | 24,793 parameters | measured |
:::

## How it scales {#scaling}

::chart latency-scaling | Log-log: both models grow roughly with the square of the sensor count. ST-Mamba was not run at 2,000 sensors for memory.

:::matrix Other measured costs (report 03)
| Path | Size | Time | Status |
|---|---|---|---|
| `allocate()`, corridor demo | 36 trips | 0.84 ms | measured |
| `allocate()`, the API ceiling | 1,000 trips | 0.4 to 0.6 s | measured |
| `compare()`, three Dijkstra searches | 4,898 edges | 5.6 ms | measured: synthetic grid |
| `GET /api/coordination/replay` | 36 windows, 4 policies | 58 ms | measured |
| Old share monitor | one event | 0.65 µs | measured |
:::

## What would make it cheaper {#proposals}

:::matrix Proposals, what was measured about them, and what is built
| Proposal | Evidence | Status |
|---|---|---|
| Compute each forecast once per network per 5 minutes and cache it | about 0.007% of one core per city, estimated from 20 ms every 300 s | unproven |
| A faster JSON renderer and a leaner response | the same bytes in 0.15 ms instead of 2.84 ms | not-built: render measured alone |
| A compiled allocator with identical output | 60 of 60 random scenarios identical; 112 to 162 times faster | not-built: prototype only |
| A prebuilt graph for shortest paths | 0.21 ms instead of 5.6 ms on 4,898 edges | not-built |
| Sparse graph layers so a real city fits | aggregation 27.2 ms dense against 0.23 ms sparse at 5,000 nodes | not-built: accuracy unknown until retrained |
| int8 or fp16 ST-Mamba | slower on this CPU and 0.017 mph worse | measured: do not do |
| A learned router between models | its lead over a free uncertainty gate is 0.002 mph or less | measured: no gain |
:::

:::callout warning | How far to trust these numbers
- One laptop CPU shared with other jobs; ST-Mamba moved between 16.3 and 22.8 ms across runs. Ratios are more reliable than absolutes.
- The graph timings use clean synthetic grids; real road graphs differ.
- Nothing was measured on a server or under concurrent load.
:::

:::callout claim
- No cost on this page comes from a deployed system; there is none.
- Every speed-up listed as a proposal is not in the repository's code.
:::
