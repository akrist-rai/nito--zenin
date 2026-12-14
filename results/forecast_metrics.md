| model                            |   MAE 15 min |   MAE 30 min |   MAE 60 min |   RMSE 60 min |   MAPE% 60 min |   MAE avg |
|:---------------------------------|-------------:|-------------:|-------------:|--------------:|---------------:|----------:|
| Historical Average               |         2    |         2    |         1.99 |          2.65 |           4.59 |      2    |
| Persistence (last value)         |         2.15 |         3.07 |         4.95 |          7.12 |          12.53 |      3.24 |
| GRU (per-sensor)                 |         1.47 |         1.62 |         1.87 |          2.53 |           4.2  |      1.62 |
| ST-Mamba, no GAT (temporal only) |         1.4  |         1.48 |         1.57 |          2.14 |           3.47 |      1.47 |
| ST-Mamba, static graph only      |         1.34 |         1.41 |         1.52 |          2.06 |           3.36 |      1.41 |
| ST-Mamba (full)                  |         1.34 |         1.4  |         1.48 |          2.02 |           3.24 |      1.4  |