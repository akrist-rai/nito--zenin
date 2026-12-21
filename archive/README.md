# Archive

Material kept for history. Nothing here is imported, tested or deployed.

| Path | What it is |
| --- | --- |
| `notebooks/nito_zenin_real_metr_la.ipynb` | The first real METR-LA notebook (Dec 2026). It runs the root training scripts. The current route is `notebooks/kaggle_research.ipynb`. |
| `notebooks/traffic_forecasting_consolidated.ipynb` | An all-in-one prototype from before the package layout (Jan 2026). No outputs. |

## Retired first-generation sites

The first-generation guide (`docs/nito-zenin/`, Next) and planner (root `web/`, Vite + FastAPI) were removed from the tree. The active versions live in `nito-zenin/` and `nito-zenin/web/`. To read the old files:

```sh
git show legacy-sites-2026-12-20:docs/nito-zenin/README.md
git worktree add ../nito-zenin-legacy legacy-sites-2026-12-20
```
