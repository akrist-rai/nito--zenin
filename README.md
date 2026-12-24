# Nito Zenin

**It forecasts road speed, then splits departing trips across routes so no junction takes the whole load.**

[Website](https://akrist-rai.github.io/nito--zenin/) ·
[Shut a bridge](https://akrist-rai.github.io/nito--zenin/city) ·
[Run the proof](https://akrist-rai.github.io/nito--zenin/proof) ·
[Documentation](https://akrist-rai.github.io/nito--zenin/docs) ·
[API reference](https://nito-zenin-api.onrender.com/docs)

[![Python](https://github.com/akrist-rai/nito--zenin/actions/workflows/python.yml/badge.svg)](https://github.com/akrist-rai/nito--zenin/actions/workflows/python.yml)
[![Website](https://github.com/akrist-rai/nito--zenin/actions/workflows/pages.yml/badge.svg)](https://github.com/akrist-rai/nito--zenin/actions/workflows/pages.yml)

[![Four screens of the website: JAM written in stuck cars, the trained model's attention between detectors on a map of Los Angeles, a street map of Mumbai, and the Anaheim test network with traffic moved off the crowded roads](docs/images/landing.webp)](https://akrist-rai.github.io/nito--zenin/)

<sub>Streets © OpenStreetMap contributors, © OpenMapTiles. Los Angeles detectors from METR-LA, CC BY 4.0. The moving trips on the Mumbai map are drawn, not measured.</sub>

## The idea

Send every trip down its fastest route and they all meet at the same junction. Each trip sees its own delay, but not the delay it adds to everyone behind it.

```math
\begin{aligned}
\text{what one trip feels:} \quad & t(v) = t_0\,\bigl(1 + 0.35\,(v/c)^2\bigr) \\
\text{what it costs everyone:} \quad & m(v) = t_0\,\bigl(1 + 1.05\,(v/c)^2\bigr)
\end{aligned}
```

On a full road (`v = c`) a trip takes 1.35 times its free-flow time and costs the network 2.05 times. Navigation follows the first curve. The allocator here follows the second, and never offers a route more than 20% slower than the fastest one.

```mermaid
flowchart TB
    O["<b>Observe</b> speeds per road"] --> F["<b>Forecast</b> the next hour, with an interval"]
    F -. "not joined yet for the five-minute models" .-> A["<b>Allocate</b> by least added delay, detour cap 20%"]
    A --> R["<b>Riders choose</b>: accept, decline or ignore"]
    R --> D["<b>Detect</b> a route losing riders"]
    R --> W["<b>Learn waits</b> from signal timing"]
    D -- "caution" --> A
    W -- "expected wait" --> A
```

## Results

| Question | Result | Compared with | Evidence |
| --- | --- | --- | --- |
| Speed over the next hour, 207 Los Angeles detectors | **2.816 mph** error | 3.850 repeating the last speed, 4.316 historical average | measured, validation days, one seed |
| Does the 80% interval hold? | **84.0%** of readings inside | 43.8% when a road falls from 50 mph or more to below 35 | measured |
| Speed one hour ahead, buses in five Indian cities | **2.56 km/h** error | 2.74 for the road's usual speed at that hour | measured, provisional: 34 to 41 of the 72 pairs needed per city |
| Driving time on the Anaheim test network, 914 links | **−1.70%** after ten passes | drivers who already know their best routes. One pass loses (+0.48%), −1.75% is the best possible | simulated |
| Shared junction, 40 paired seeds | **−9.09%** vehicle-minutes | every group on its fastest route | simulated |
| Same junction, same seeds | **−0.18%** | riders who already spread out by travel time | simulated |
| Effect on real trips | **unknown** | no rider has followed this advice | unproven |

Read the two junction rows together. Riders who simply spread out already recover 98% of the 9.09%, so pricing adds little on that small network, and the 0.18% changes sign if riders are less sensitive to time. Data, intervals and seeds for every number are on the [benchmarks page](https://akrist-rai.github.io/nito--zenin/docs/benchmarks).

## The models

Both read the last hour for all 207 sensors and return 12 five-minute speeds, each with a Laplace scale for its interval.

| | ST-Mamba | Directed MLP, with risk head |
| --- | --- | --- |
| How it works | graph attention across sensors, then a selective state-space scan over time | learned edge weights over the directed road graph, no recurrence |
| Parameters | 24,793 | 131,814 |
| One forecast, one CPU thread | 32.1 ms | 0.45 ms |
| Also returns | | probability that a road drops below 35 mph |

ST-Mamba is the more accurate of the two and about 70 times slower. A learned chooser between them did not beat always using ST-Mamba. The equations, the loss and the cases each model loses are on the [forecasting page](https://akrist-rai.github.io/nito--zenin/docs/forecasting).

## Run it

Use Python 3.12 or later in a virtual environment, from the repository root.

**The allocator.** No data needed, about 20 seconds. It prints the 9.09% and the 0.18% above.

```bash
pip install numpy scikit-learn
python -m controllers.replay --start-seed 100 --seeds 40 --demand 36
```

**The forecast service.** ONNX Runtime, no PyTorch. The bundled model is trained on synthetic data.

```bash
pip install -r requirements-api.txt
python -m uvicorn service.app:app --port 8000

# in a second terminal: fetch an example hour, send it back for a forecast
curl -s localhost:8000/v1/examples/synthetic-stmamba-v1 |
  curl -s localhost:8000/v1/forecast -H 'content-type: application/json' -d @-
```

**The trip planner and Route lab.** Also needs [Bun](https://bun.sh) 1.3 and Node 22.17 or later. Opens on [127.0.0.1:8787](http://127.0.0.1:8787/).

```bash
pip install -r requirements-india.txt -r requirements-api.txt
(cd nito-zenin && bun install && bun run build)
python -m scripts.preview_sites
```

**The map app.** Routes over every street of an Indian city, on your own computer. Needs [Bun](https://bun.sh) 1.3 and Node 22.17 or later. The streets of a city are downloaded once. It asks a second public server when the first one is busy, and a second run goes on where the first one stopped. The cities are bengaluru, chennai, delhi, hyderabad and mumbai.

```bash
pip install -r requirements-india.txt
(cd route-server && bun install) && (cd deployment-documentation/app && bun install)
python -m india.streets bengaluru
python scripts/map_app.py            # then open http://localhost:5190/map

# optional: the real buildings, about 300 MB and 15 minutes for one city
pip install -r requirements-buildings.txt
python -m india.buildings bengaluru
python -m india.sights bengaluru    # landmarks for the search, from the files of the line before
```

Without bus readings in `output/india/` it uses assumed speeds and says so. The ambulance mode is not for real dispatch.

`python scripts/online.py --publish` puts a copy on Vercel. It shows whole minutes and one steady speed only, so that nobody can work out the bus speeds from it.

**Training on METR-LA.** Download `metr-la.h5`, `adj_mx.pkl` and `distances_la_2012.csv` first. The [Kaggle guide](docs/learning/kaggle-training.md) covers the GPU route.

```bash
pip install -r requirements.txt tables
python -m dataset.metr_la --h5 metr-la.h5 --adj adj_mx.pkl --dist distances_la_2012.csv
python -m experiments.legacy.train --data data/metr_la.npz --model stmamba --name st-s1 --seed 1 --epochs 60 --patience 8 --batch 16
python -m experiments.evaluate_run --run runs/st-s1 --data data/metr_la.npz
```

**The tests.**

```bash
pip install -r requirements-dev.txt
python -m pytest -q
```

## Where things are

| Path | What is there |
| --- | --- |
| `model/` | ST-Mamba, the Mamba block, the directed MLP and the baselines |
| `dataset/` | METR-LA conversion, windows, splits and a synthetic city |
| `experiments/` | training, evaluation, comparison and the coordination sweeps |
| `controllers/` | the allocator, the detectors and the replay simulator |
| `india/` | bus speed collection, the hourly models for five cities, and the streets and speeds of the map app |
| `route-server/` | the Next.js server that picks a way for the map app |
| `service/` | ONNX export and the FastAPI forecast service |
| `nito-zenin/` | the trip planner and Route lab ([README](nito-zenin/README.md)) |
| `deployment-documentation/app/` | the public website and the page of the map app ([README](deployment-documentation/app/README.md)) |
| `research/` | dated reports and the result files behind the numbers |
| `decision.md` | why each choice was made, and what it costs if wrong |

## What this does not do yet

- **No real riders.** Nothing is connected to a ride-hailing or navigation service, and every routing gain is simulated.
- **The five-minute forecasts do not reach the allocator.** They predict speed at highway detectors, and the allocator needs seconds per road.
- **The delay curve and the road capacities are assumed.** Neither is fitted to traffic.
- **The public API runs a model trained on synthetic data.** It has no live feed, and the free host sleeps between requests.
- **The Los Angeles test days are still unopened.** The numbers above are from validation days and one training seed.
- **The code of the Indian model comparison is not published yet.**

## Read more

[Coordination engine](docs/learning/coordination.md) ·
[System design](docs/learning/system-design.md) ·
[Indian cities](docs/learning/india-system.md) ·
[METR-LA validation audit](research/2026-12-17/validation.md) ·
[82-paper catalogue](research/2026-12-14/bibliography.md) ·
[The first study, on synthetic data](docs/notes/synthetic-study.md)

## Data

- **Buildings of the map app:** outlines, uses, names, and the parts and roofs of landmarks from [Overture Maps](https://docs.overturemaps.org/attribution/) (OpenStreetMap, Google and Microsoft outlines), heights from [Google Open Buildings 2.5D Temporal](https://sites.research.google/gr/open-buildings/temporal/). Not part of this repository.
- **Streets:** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, © [OpenMapTiles](https://openmaptiles.org/).
- **Test networks:** [Transportation Networks for Research](https://github.com/bstabler/TransportationNetworks), donated for academic research only.
- **Los Angeles speeds:** [METR-LA](https://zenodo.org/records/5724362), CC BY 4.0. One recorded hour is included for the website's landing page; the full dataset is not.
- **Indian bus speeds:** not redistributed. Only counts and aggregate results are published.

nito zenin © 2026
