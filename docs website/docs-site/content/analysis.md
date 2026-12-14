---
title: What the papers did
description: Eight patterns across 53 papers, what each means for this project, and the concrete change.
group: Research
order: 10
---

Numbers in brackets refer to the paper numbers in the literature map.

## 1. Mamba is paired with attention [1, 2, 3, 5]

GAMMA-Net interleaves graph attention with multi-axis Mamba. FAST wraps a Mamba scan along the sensor axis in temporal-spatial-temporal attention. ST-MambaSync pairs a Mamba block with STAEformer-style attention. STG-Mamba puts a Kalman-filtering GNN in front of the SSM.

**This project.** Graph attention across sensors, then Mamba over time, in two layers. The same family, so the concept is not behind. The gap is that only the time axis is scanned.

**Change.** Add a sensor-axis Mamba pass over sensors ordered by graph traversal or distance, and ablate it against the graph attention.

## 2. Adaptive embeddings often beat explicit graphs [4, 7, 8, 12]

STAEformer uses a learned spatio-temporal adaptive embedding with plain transformers and no graph. ST-Mamba (Shao) flattens space and time into one sequence. STGformer uses one linear-attention graph-propagation layer and is 100× faster at inference than STAEformer. RAGC builds its graph from cosine similarity in linear time.

**This project.** A static road graph plus a state-conditioned one. The ablation showed the static graph helps by 0.05 mph and the dynamic part by 0.03, on synthetic data.

**Change.** Node, time-of-day and day-of-week embeddings. Tested in phase 1: worse on synthetic data at a small budget, so it needs a real-data retest before it is dropped.

## 3. Cheaper attention is the route to scale [7, 12, 13]

STGformer, RAGC and NEST all attack quadratic cost. NEST clusters sensors into regions, runs node-to-region cross-attention and predicts coarse regional state first.

**This project.** Dense 60-node attention. LargeST has 8,600 sensors, where dense attention is impossible.

**Change.** Region pooling or linear attention before moving off the 60-node network.

## 4. Foundation models are about transfer, and calibration is weak [14 to 22]

UniST and UrbanDiT use prompts and memory pools across cities and tasks. UrbanFM reports 39 to 70% better zero-shot MAPE than earlier ST foundation models. UrbanGPT replaces text-number output with a regression head on a Vicuna-7B backbone. Toto uses a Student-T mixture output. The calibration study [21] and the benchmarking paper [22] both warn that headline results can mislead.

**Change.** Use a pretrained model as an extra baseline and as a cold-start fallback for new sensors. Consider a heavier-tailed output head. Check calibration instead of trusting it.

**Caution.** None of the pages read compares these models against a tuned graph model on METR-LA, so no claim is made that they win there.

## 5. Uncertainty: diffusion for shape, conformal for guarantees [23 to 30]

SpecSTG, DiffSTG, Double-Diffusion and PriSTI generate full predictive distributions through diffusion, at the cost of many sampling steps. The conformal papers wrap any forecaster: CONTINA adapts intervals online per region, the incident-aware paper widens them when incidents occur, and paper 27 builds the calibration set from causal graphs.

**Change.** Keep the Laplace head and add split or online conformal calibration on top. Diffusion is the expensive upgrade and is deferred. Phase 1 found conformal adds nothing on clean data and ACI helps under shift.

## 6. Control: routing information can backfire [38 to 40, and 31 to 37]

Toso et al. show that when many drivers follow the same real-time recommendation, average travel time can go up. Li et al. report that optimized system-level advice improves the objective by 7 to 14%. Vu et al. handle uncertain travel times. The signal-control papers show that RL with graph attention (CoLight) and simple pressure-style states work, and LibSignal gives a shared benchmark.

**This project.** Forecast-based routing did not beat reactive routing, and neither did an oracle. That matches Toso et al.: the forecast is not the bottleneck, the herd response is.

**Change.** Route by system-optimal assignment or randomized split. Feed forecast uncertainty into the split. Test with drivers who ignore advice. Add signal timing as a second control knob, starting with a pressure heuristic.

## 7. Missing data and drift are first-class [41 to 49]

GRIN, SPIN, SDA-GRIN and PriSTI impute missing readings. DOST uses per-location adapters on a schedule, FORESEE corrects residuals without training, TEAM and DSETA do continual learning, and XXLTraffic and EvoXXLTraffic supply long data for drift study.

**This project.** A mask channel and masked metrics, with no imputation and no drift handling.

**Change.** A small imputation front-end and an online residual corrector, tested on a deliberate drift scenario such as a lane closure.

## 8. Pretraining and adapters cut labelled-data needs [50 to 52]

GPT-ST and ST-SSL pretrain with generative or self-supervised objectives. SimpleST tunes prompts on a frozen backbone using under 2% of parameters.

**Change.** Mask-and-reconstruct pretraining on unlabelled history, then a small adapter per city or regime.

## Ranked by value for effort

| Rank | Change | Papers | Effort |
|---|---|---|---|
| 1 | Node and time adaptive embeddings | 8, 4 | Hours |
| 2 | Conformal wrapper on the Laplace head | 27 to 30 | Hours |
| 3 | System-optimal or randomized split, ignoring-driver test | 38 to 40 | Days |
| 4 | Spatial Mamba scan plus graph-attention ablation | 1, 5 | Days |
| 5 | Online residual corrector | 48, 44 | Days |
| 6 | Imputation front-end | 41 to 43 | Days |
| 7 | Foundation-model baseline and cold-start fallback | 15 to 20 | Days |
| 8 | Region pooling for scale | 13, 7 | A week |
| 9 | Pressure-based signal control | 32 | A week |
| 10 | Diffusion head | 23 to 26 | Weeks |
