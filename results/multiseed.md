| model | params | 15 min | 30 min | 60 min | seeds |
|---|---|---|---|---|---|
| stmamba_emb | 52,569 | 1.696 ± 0.127 | 1.825 ± 0.152 | 2.064 ± 0.189 | 3 |
| stmamba | 20,089 | 1.432 ± 0.012 | 1.523 ± 0.046 | 1.725 ± 0.065 | 3 |

- paired MAE change (emb − v1), 15 min: +0.264 mph (per seed: +0.187, +0.205, +0.399)
- paired MAE change (emb − v1), 30 min: +0.303 mph (per seed: +0.234, +0.249, +0.425)
- paired MAE change (emb − v1), 60 min: +0.339 mph (per seed: +0.268, +0.264, +0.485)
