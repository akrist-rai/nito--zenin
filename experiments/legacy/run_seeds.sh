#!/bin/bash
# Equal-budget multi-seed comparison (CPU-friendly): v1 vs v2 embeddings, 3 seeds each.
# usage (from the repo root): bash experiments/legacy/run_seeds.sh   -> runs/seed_<model>_s<seed>/
EP=${EP:-6}; MB=${MB:-100}
for seed in 1 2 3; do
  for model in stmamba stmamba_emb; do
    python -m experiments.legacy.train --model $model --name seed_${model}_s${seed} --seed $seed --epochs $EP \
      --max-train-batches $MB --threads 1 --patience 10 > runs/seed_${model}_s${seed}.out 2>&1 &
  done
  wait
done
