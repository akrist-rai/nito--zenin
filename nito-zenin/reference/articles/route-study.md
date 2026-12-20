---
title: Fixed-network selector
description: The original two-expert five-minute comparison.
group: Forecasting
order: 4
---

The router handles one forecast request for the entire network. It selects one model before inference. It does not assign cars to roads. The current fitted models are specific to 207 Los Angeles locations.

## Use the local candidate

With the API dependencies installed, start from the repository root.

```bash
ARTIFACT_DIR=output/kaggle/traffic-router-v1 python -m uvicorn service.app:app --host 127.0.0.1 --port 8000
```

In another terminal, send the generated example through the same API used for individual models.

```bash
curl -fsS http://127.0.0.1:8000/v1/examples/traffic-router-v1 |
  curl -fsS -H 'Content-Type: application/json' --data-binary @- http://127.0.0.1:8000/v1/forecast |
  python -c "import json, sys; print(json.load(sys.stdin)['routing'])"
```

The response identifies the router and its chosen expert separately. The routing object includes the expert ID, its artifact hash, decision reason, score and cutoff. A missing score indicates that ST-Mamba could not accept this history. The score is a cost-weighted classification score. It is unsuitable as a calibrated probability. Both models return speed and nominal Laplace intervals. Only the directed risk MLP in this pair returns an additional slow-speed probability.

## How training works

1. Freeze two speed forecasters on the same dataset, ordered locations and chronological partitions. The trainer checks the data digest and split boundaries, exports the checkpoints and verifies ONNX parity.
2. Divide the validation rows at 75% before making windows. Reserve the later 25% for checking the router. No window crosses the boundary. Keep the original test period separate.
3. On the earlier validation rows, run both models offline when both accept the input. Label a request positive when ST-Mamba lowers observed-target MAE by more than 0.10 mph over all 12 horizons. Weight by the absolute distance from this margin times the number of observed labels. This gives more importance to costly mistakes.
4. Fit 40 depth-two boosted trees on 14 input features derived from the previous hour. They summarize time, missingness, speed variation and changes. A score at least 0.5 selects ST-Mamba. At serving time the portable JSON trees use the same features and need no XGBoost installation. The training script checks score and decision parity with native XGBoost.
5. The MLP can accept up to 10% of locations with entirely missing histories. If any location is silent, bypass ST-Mamba. Reject requests above the MLP limit or missing more than half the observations. Each expert retains its own normalization and API checks.

## Results on later validation rows

The [saved report](https://github.com/akrist-rai/nito--zenin/blob/main/research/2026-12-17/routing-report.json) covers validation rows 26,560 through 27,416 inclusive. The classifier trained on 621 eligible windows, of which 249 exceeded the margin. Of 834 later windows, 145 failed the input policy, 11 had no observed targets, 305 required the MLP, and 373 allowed either model. Missing future labels affect evaluation only. A live request never inspects them.

| Policy on the 373 comparable windows | ST-Mamba calls | MAE in mph |
| --- | ---: | ---: |
| MLP only | 0 | 2.0452 |
| ST-Mamba only | 373 | 2.0403 |
| Random selection at the same expected share | 82 expected | 2.0441 expected |
| XGBoost | 82 | 2.0268 |
| Best per request with future labels available | — | 1.9916 |

On an Intel i5-12500H, I replayed the 373 eligible histories with one ONNX thread, five warmups and interleaved policies. Mean time through response construction was 0.89 ms for the MLP, 29.71 ms for ST-Mamba and 7.59 ms for the router. The router's 95th percentile remained 30.20 ms because some requests still run ST-Mamba. This excludes HTTP, request parsing and calendar construction.

Of 60 cases where ST-Mamba improved MAE by more than 0.10 mph, the classifier identified 38 and missed 22. It also selected ST-Mamba 44 times when its improvement was smaller or negative. Across all 678 scoreable windows, 596 used the MLP and 82 used ST-Mamba. Overall MAE was 2.5222 mph, versus 2.5323 for MLP alone and 2.5296 for ST-Mamba whenever eligible.

These are exploratory results. The base models already used validation for checkpoint selection. The audit spans about three days of overlapping windows and covers a different mix of traffic from the full validation run. Compare policies on the same windows. More cities, dates and seeds are needed to establish generalization. The arbitrary 0.10 mph preference is adjustable when fitting and gives no hard compute quota.

## Rebuild after changing either expert

The trainer needs Python, the CPU training dependencies, ONNX and XGBoost. On Linux with an existing compatible PyTorch environment, install the additional dependencies or use the requirements file. The example uses the original prepared file from the local watcher and two saved run folders. Supply your own paths on another machine.

```bash
python -m pip install -r requirements-router.txt
RUNS=output/kaggle/validation-2026-12-17
python -m experiments.train_router \
  --data "$HOME/.local/share/nito-kaggle-resume/checkpoint-dataset/traffic.npz" \
  --mlp-run "$RUNS/directed_risk-seed1" \
  --mamba-run "$RUNS/stmamba-seed1" \
  --gain 0.10 --model-id traffic-router-v2 --output output/kaggle/traffic-router-v2
```

Each input run needs its own config.json and best.pt. Keep the full output directory together. The router checksum binds the portable classifier to the two expert manifests, which bind the ONNX weights. The original API demo still loads synthetic weights unless ARTIFACT_DIR is set. Keep real-data artifacts private.
