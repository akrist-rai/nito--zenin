---
title: City data pipeline
description: From bus observations to route costs and model decisions.
group: Guides
order: 1
---

[Open the system diagram](/learning/india-system.svg) · [Five-city evaluation](/docs/india-study/) · [Forecasting internals](/docs/system-atlas/)

![Flow from public observations to Indian corridor analysis and a separate fixed-network benchmark](/learning/india-system.svg)

## What the system answers

| Question | Evidence | What remains unknown |
|---|---|---|
| Is this bus link slower than usual? | Measured median speed, bus support, hour profile and reference delay | Car speed, lane conditions and cause |
| Where are traffic controls? | Map nodes near the observed line, their IDs and offsets | Whether a control affects this particular direction or is operating |
| Where should a surveyor look? | Geographically held-out model scores for untagged links | Whether an untagged signal or bump exists |
| How might a journey change with a different objective? | Connected stop pairs and a stated petrol scenario | Legal turns, real fuel use and car arrival time |
| Will a larger network improve a forecast? | Separate, time-ordered replay of two frozen US freeway models | Performance of those models on Indian streets |

The Indian workflow runs on CPU. It needs a public bus feed and optionally a saved map. It does not require the user to install roadside hardware. Neither a Los Angeles checkpoint nor its 35 mph alert threshold is used to score Indian roads. The existing synthetic city visualisations and public demo remain independent.

## Run it

From the repository root use Python 3.12. The Kaggle watcher needs Linux file locks and an authenticated Kaggle CLI. Local collection needs no Kaggle account.

```bash
python3.12 -m venv .venv-india
source .venv-india/bin/activate
python -m pip install -r requirements-india.txt
# Optional one-time map download per city. Reuse this file between observations.
python -m scripts.india_overpass bengaluru
python -m india.pipeline --city bengaluru
```

Open `output/india/bengaluru/index.html` locally. Search by stop, change the filter, click a corridor and inspect the observed hour and its typical speed bars. Every dashboard is an as-of snapshot. It has no live update loop. Its JSON and geometry stay embedded when copied, so treat the HTML as private data. For Delhi, Hyderabad, Mumbai and Chennai repeat with the lowercase city name. Pune is supported only when its source passes freshness checks.

If Overpass is busy, use a compatible [Geofabrik India extract](https://download.geofabrik.de/asia/india.html). The following command extracts just two groups of point features from the downloaded file. The southern region works for Bengaluru, Chennai and Hyderabad.

```bash
python -m india.maps southern-zone-latest.osm.pbf output/india/bengaluru-osm.json --city bengaluru
```

### Watcher and Kaggle

| Command | Effect |
|---|---|
| `python scripts/kaggle_resume_watch.py --mode local` | Collect once directly into the local history |
| `python scripts/kaggle_resume_watch.py --mode local --cycles 48 --interval 4200` | Collect up to 48 times, 70 minutes apart while the host stays awake |
| `python scripts/kaggle_resume_watch.py --launch --poll-seconds 20` | Build and run one private CPU notebook, verify its output and merge into local history |
| `python scripts/kaggle_resume_watch.py` | Check and import the latest completed India version without starting a new job |
| `python scripts/kaggle_resume_watch.py --mode legacy --weeks 1` | Use the separate METR-LA GPU resume workflow. Only use with a compatible unfinished checkpoint |

The [private Kaggle notebook](https://www.kaggle.com/code/akristrai12/nito-india-traffic) runs the same analysis on a fresh feed. Its builder embeds the six required Python files and a small attributed point layer if available. A random job ID prevents importing a previous run during a launch. The watcher verifies the snapshot digest and checks city, schema, age and ordering before writing. A second import of the same source timestamp is a no-op. The SHA-256 checks detect corruption or mismatched output and assume a trusted Kaggle account. No bus archive, credential or model weight is attached as a dataset.

The generic [notebook](https://github.com/akrist-rai/nito--zenin/blob/main/notebooks/kaggle_india.ipynb) omits city map data. Regenerate it with `python scripts/india_kaggle.py --map output/india/bengaluru-osm.json --output output/india/kaggle_india.ipynb` for manual import. The watcher builds from source on every launch. Owner and kernel IDs are defined in `scripts/india_kaggle.py` and the legacy watcher. Change them for a different account. The watcher's default work directory is `~/.local/share/nito-kaggle-resume`. A failed job stops the watcher. Inspect its log before retrying. No GPU loop starts by default.

### Private API and petrol comparison

The service reads files only when `INDIA_DIR` is set. The normal public deployment contains no live snapshots. Run locally, or set `API_KEY` for authenticated requests on a private host. The API checks age on corridor requests and returns the sample age on historical summaries.

```bash
python -m pip install -r requirements-api.txt
INDIA_DIR=output/india python -m uvicorn service.app:app --host 127.0.0.1 --port 8000
```

In another terminal use the two stop keys from a link ID of the form `city:from|to`. Keys from different links can be combined when connected. The example below was feasible on the 17 December snapshot. Availability changes as the feed changes.

```bash
curl -fsS http://127.0.0.1:8000/v1/india/bengaluru/summary
curl -fsS http://127.0.0.1:8000/v1/india/bengaluru/corridors \
  -H 'Content-Type: application/json' \
  -d '{"origin":"6JyC6CHp","destination":"dmQasLhF","price_inr":100,"stops_per_km":1}'
python -m india.corridors output/india/bengaluru/snapshot.json 6JyC6CHp dmQasLhF --idle-share 0.5
```

The CLI intentionally allows historical replay. The API declines data older than 30 minutes. Neither command dispatches traffic or changes a light.

## From observation to decision

### 1. Collect an hour of observed bus movement

[`india/observe.py`](https://github.com/akrist-rai/nito--zenin/blob/main/india/observe.py) requests the [Reclaim traffic API](https://api.reclaim.city/docs/#traffic-speeds) with a minimum of three buses and a limit of 5,000 stop pairs. Each directed link supplies geometry, length, the median speed in the trailing 60 minutes, a seven-day hourly profile and, when supported, a 90th-percentile reference across hourly medians. The rolling window includes bus stops. An update every ten minutes can reuse most of the previous hour.

Reject unhealthy responses, incorrect city or time windows, source times over 30 minutes old or over two minutes ahead, duplicate IDs, invalid geometry, out-of-range speed and low support. Missing reference values remain unknown. Derive the hour and weekday from the source instant in IST. Record a canonical input digest, map version, police period and rejected row count. A 5,000-row response raises a coverage flag. These are sampled links with bus service.

### 2. Estimate congestion with arithmetic

For length `L` in metres and speed `v` in km/h, elapsed seconds equal `3.6 L / v`. With reference speed `f`, travel-time index is `f / v`, congestion is `100 max(0, 1 − v/f)` and excess seconds are `max(0, 3.6 L (1/v − 1/f))`. A 1 km link at 10 km/h with a 20 km/h reference takes 360 seconds, twice the reference time, with 180 seconds of excess delay. These are proxies derived from a median, not the sum of individual passenger delays.

The priority order makes classifications reproducible. Missing comparisons remain unclassified. A drop of at least 25% and 3 km/h from the typical hour is unusual. Otherwise, at least 30% congestion with a typical speed at most 75% of reference is recurring. The remaining links with at least 30% congestion are slow. Other links are near reference. These cutoffs are engineering choices for inspection, not calibrated incident detectors. Daytime medians use the same set of links with full 06–21 coverage at all hours.

### 3. Look for causes without claiming proof

[`india/maps.py`](https://github.com/akrist-rai/nito--zenin/blob/main/india/maps.py) uses a local metric projection and a spatial index to find candidates. It projects each point onto every segment of the polyline, including the ends. A mapped signal or raised calming node within 25 m is shown with its OSM ID. Several nodes can describe one junction. Links outside the configured core return unknown. A Bengaluru police location within 100 m contributes the historical congestion share for that weekday and hour. It never supplies a present traffic light state.

[`india/models.py`](https://github.com/akrist-rai/nito--zenin/blob/main/india/models.py) fits separate shallow boosted trees for signal tags and raised calming tags. A link needs 100 m length, a covered geometry and at least 12 valid profile hours. Five groups of geographic tiles hold out the midpoint area of each link in turn. Trees compare length alone with length plus speed quantiles, variability and five time-of-day ratios. They receive no coordinates, map counts, police labels or stop names. Signals and bumps use separate labels. Untagged examples are imperfect negatives.

The out-of-fold ranking has to improve both average precision and top-decile precision over length and prevalence, with top-decile precision above 20%. Each training fold needs at least 20 examples in both classes. At most 20 untagged links are returned for field review per category. These checks are a screening heuristic. Closely related streets can cross tile boundaries. A rank estimates resemblance to mapped examples. A survey is required before adding a traffic control to a map.

### 4. Predict only when a comparison is possible

The notebook has one observation and starts with the next clock hour's typical speed. At 72 or more eligible pairs, the archive host also trains the per-link policy described in the [adaptive design](/docs/adaptive/). See the [validation report](/docs/hourly-results/) for the promotion checks.

The watcher stores compact histories in `output/india/<city>/history` and uses the last 168 observations. Pair consecutive usable windows 60–80 minutes apart only if the future window begins after the earlier collection. Compare matching keys and lengths. Gaps are skipped. Map changes that preserve length and ID can still escape detection.

With 24–71 pairs, or insufficient adaptive examples, 500 training examples and 200 later validation examples, fit a CPU histogram gradient booster to the difference between the future speed and the next-hour profile. Features include observed speed, profile, deviation from typical, ratio to reference, distance, support and clock phase. The last quarter of pairs is used for selection, dropping pairs crossing the split. Choose the better of persistence and profile unless the residual model beats both by over 2% on MAE. This is a provisional selection criterion. It needs independent later weeks and peak-specific evaluation before production use. Watcher history stays local. A new standalone Kaggle version has no access to earlier local observations.

### 5. Compare energy, time and distance

[`india/corridors.py`](https://github.com/akrist-rai/nito--zenin/blob/main/india/corridors.py) creates directed edges from observed stop IDs. Dijkstra runs three times on identical coverage, excluding edges with no reference speed. Each objective sums its own edge weights. In a petrol scenario, a chosen fraction of excess seconds is stationary. Moving speed uses the remaining time. The energy term adds rolling work, aerodynamic work and kinetic energy to regain moving speed after assumed stops. Fuel in litres is

```text
idle_seconds = idle_share × delay_seconds
u = metres / (seconds − idle_seconds)
work = metres × (mass × g × rolling + 0.5 × air_density × drag_area × u²)
       + 0.5 × starts × mass × u²
litres = work / (efficiency × 32,000,000) + idle_lph × idle_seconds / 3600
```

Defaults assume a 1,200 kg car, 0.65 m² drag area, rolling coefficient 0.012, air density 1.2 kg/m³, efficiency 23%, 0.8 L/h idling, one restart per km, half of excess time stationary, level roads and ₹100/L. These are adjustable scenario inputs. Bus dwell, braking, grade, air conditioning and vehicle mix prevent interpreting this as calibrated fuel use. No light penalty is added to measured delay. A nearby signal is never counted as a mandatory stop.

### 6. Keep the five-minute model benchmark separate

The [training atlas](/docs/system-atlas/) covers tensors, graph attention, Mamba, the simulator and export. For METR-LA, twelve five-minute readings at 207 ordered sites feed either a directed MLP or ST-Mamba. The MLP combines recent measurements with masked incoming and outgoing neighbour summaries, site and calendar embeddings and residual layers. ST-Mamba alternates spatial graph mixing and a selective state model over time. Both predict twelve horizons and Laplace scales. The risk variant also predicts the chance of speed below 35 mph.

The [router](https://github.com/akrist-rai/nito--zenin/blob/main/experiments/train_router.py) scores the two frozen experts offline. A positive target means Mamba improves observed-target MAE by more than 0.10 mph. Absolute benefit weights the training example. The gate sees only issuance-time features and selects one expert per network request. It never assigns vehicles to streets. Missing histories can force the MLP or reject both. The test split remains untouched.

```bash
python -m pip install -r requirements-router.txt
python -m experiments.train_router --data traffic.npz \
  --mlp-run runs/directed_risk --mamba-run runs/stmamba \
  --regime --output output/kaggle/new-regime --rule-output output/kaggle/new-onset
```

Use fresh destinations and matching checkpoints. The original 14-feature XGBoost policy remains supported. The 22-feature version adds 15-minute change, absolute change, slow onset and recovery, persistent slowness, loss from the observed peak, the lower speed tail and a recent drop rate. The low-compute policy sends requests to ST-Mamba only when at least 2% of sites observed at both endpoints crossed below 35 mph in 15 minutes. Its score is that fraction. For an XGBoost gate the score is an uncalibrated model output. Select a saved bundle with `ARTIFACT_DIR`. The included public demo still defaults to synthetic weights.
