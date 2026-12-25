# Nito Zenin

**Fewer traffic jams, by spreading a city's trips over more roads and more hours, and by keeping its choke points moving.**

[Website](https://akrist-rai.github.io/nito--zenin/) ·
[Shut a bridge](https://akrist-rai.github.io/nito--zenin/city) ·
[Run the proof](https://akrist-rai.github.io/nito--zenin/proof) ·
[Documentation](https://akrist-rai.github.io/nito--zenin/docs) ·
[API reference](https://nito-zenin-api.onrender.com/docs)

[![Python](https://github.com/akrist-rai/nito--zenin/actions/workflows/python.yml/badge.svg)](https://github.com/akrist-rai/nito--zenin/actions/workflows/python.yml)
[![Website](https://github.com/akrist-rai/nito--zenin/actions/workflows/pages.yml/badge.svg)](https://github.com/akrist-rai/nito--zenin/actions/workflows/pages.yml)

[![Four screens of the website: JAM written in stuck cars, the trained model's attention between detectors on a map of Los Angeles, a street map of Mumbai, and the Anaheim test network with traffic moved off the crowded roads](docs/images/landing.webp)](https://akrist-rai.github.io/nito--zenin/)

<sub>Streets © OpenStreetMap contributors, © OpenMapTiles. Los Angeles detectors from METR-LA, CC BY 4.0. The moving trips on the Mumbai map are drawn, not measured.</sub>

## The idea in two maps

| Each trip on its own quickest way: 224 km of road over full | The same trips, spread out: 91 km |
| --- | --- |
| ![Bengaluru, many main roads red](deployment-documentation/app/static/docs/bengaluru-alone.webp) | ![Bengaluru, far less red](deployment-documentation/app/static/docs/bengaluru-spread.webp) |

<sub>Simulated: 20,000 trips in one hour on the real streets of Bengaluru. Red is more trips than the road can take. The trips and the room on each road are assumed. Drivers who dodge jams on their own get to 167 km. Streets © OpenStreetMap contributors. Made by `experiments/city_spread.ts`.</sub>

1. **Over more roads.** Trips that start together get different ways, never more than 20% slower than the quickest.
2. **Over more time.** The map app says when to leave, or the latest time to go for an arrival, and shares good times out.
3. **Through the choke points.** Signals that watch the queue, below.

![The map app: 100 drivers from Silk Board to Whitefield on four ways](deployment-documentation/app/static/docs/app-spread.webp)

## Choke points: the result

Jam time is the share of 15-minute checks, 06:00 to 23:00 on weekdays, that find a queue of 250 m or more on any road into the junction. That is the yardstick of the Bengaluru Traffic Police log.

| 75 junctions the controller had never seen, scored once | Jam time |
| --- | ---: |
| Published police plans | 23.4% |
| Actuated signal: green stays while cars wait | 9.2% |
| Learned controller | 5.9% |
| **Learned, fitted to each junction, asking a few drivers** | **4.0%** |
| Floor: a planner that knows the future | 0.4% |

**All of this is simulated. No street has tried it.** The signal plans and the jam records are real, which record belongs to which plan is drawn at random, and the traffic is fitted to the records.
In a second simulator, SUMO, on 25 of these junctions in the evening peak, the learned controller again beat the police plans (29.5% down to 9.0%) but only tied with the actuated signal (9.4%).
Seven of eight promises written down before the exam held. One failed: letting ambulances through costs 1.1 points of jam time, and we had promised at most 1.

## How the signals work

```mermaid
flowchart LR
    C["<b>Cameras</b><br/>cars per lane"] --> B["<b>Learned brain</b><br/>186 numbers<br/>end this green?"]
    P["<b>Daily pattern</b>"] --> B
    B --> S["<b>Safety box</b><br/>minimum green<br/>red limit 230 s"]
    F["<b>Fallbacks</b><br/>dark camera, crash"] --> S
    S --> L["<b>Lights</b><br/>fixed order"]
    B -- "over 95% full in 15 min" --> A["<b>Ask a few drivers</b><br/>to leave later"]
    A -- "fewer cars" --> L
```

The [documentation](https://akrist-rai.github.io/nito--zenin/docs) is a manual: the idea, every formula beside the code that runs it, a tour of the code, the evidence and the limits.

## Run it

Use Python 3.12 or later in a virtual environment, from the repository root.

**The signal controller.** Needs gcc. The junction files hold police records and are not in the repository, so the tests that need them are skipped without them. [green/README.md](green/README.md) has the commands.

```bash
pip install -r requirements-dev.txt
python -m pytest -q tests/test_green.py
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

Pick a trip and it also says when to leave: the minutes for each time in the next four hours, or the latest time to go for an arrival, with a calendar reminder. `python experiments/leave_time.py` tests that advice on days it had not seen.

`python scripts/online.py --publish` puts a copy on Vercel. It shows whole minutes and one steady speed only, so that nobody can work out the bus speeds from it.

**Earlier work: splitting trips and forecasting speed.**

```bash
python -m controllers.replay --start-seed 100 --seeds 40 --demand 36      # the allocator, about 20 seconds
pip install -r requirements-api.txt
python -m uvicorn service.app:app --port 8000                             # the forecast service, bundled model trained on synthetic data
```

Training on Los Angeles data is in the [Kaggle guide](docs/learning/kaggle-training.md).

**All tests.** `python -m pytest -q`

## Where things are

| Path | What is there |
| --- | --- |
| `green/` | the signal controller: simulator, training, exam, results ([README](green/README.md)) |
| `choke/` | the first version and the fitting of junctions ([README](choke/README.md)) |
| `deployment-documentation/app/` | the public website, the documentation and the map app ([README](deployment-documentation/app/README.md)) |
| `route-server/` | picks a way for the map app |
| `controllers/` | the trip allocator, the detectors and the replay simulator |
| `model/`, `dataset/`, `experiments/`, `service/` | speed forecasting: ST-Mamba, METR-LA, comparison, API |
| `india/` | bus speeds, hourly models, and the streets of the map app |
| `nito-zenin/` | the trip planner and Route lab ([README](nito-zenin/README.md)) |
| `research/`, `decision.md` | dated reports, and why each choice was made |

## What is not proven

- **No street test.** Simulated savings usually shrink on a street. The next proof is one junction for four weeks, old and new plan on alternate days, with the traffic police.
- **The lead over an actuated signal.** It is clear in our own simulator and gone in SUMO.
- **No car counts.** None are public for these junctions.
- **Every junction is simulated alone.** Cars let through faster may queue at the next signal.
- **Asking drivers is assumed to work.** About 1 in 10 agrees, and those who do leave 78 minutes later on average.

## Data

- **Signal plans and jam records:** Bengaluru Traffic Police, via OpenCity, thetraffic.in and reclaim.city. Not redistributed: only averages and unnamed junction scores are here.
- **Buildings of the map app:** outlines, uses, names, and the parts and roofs of landmarks from [Overture Maps](https://docs.overturemaps.org/attribution/) (OpenStreetMap, Google and Microsoft outlines), heights from [Google Open Buildings 2.5D Temporal](https://sites.research.google/gr/open-buildings/temporal/). Not part of this repository.
- **Streets:** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, © [OpenMapTiles](https://openmaptiles.org/).
- **Test networks:** [Transportation Networks for Research](https://github.com/bstabler/TransportationNetworks), donated for academic research only.
- **Los Angeles speeds:** [METR-LA](https://zenodo.org/records/5724362), CC BY 4.0. One recorded hour is included for the website's landing page; the full dataset is not.
- **Indian bus speeds:** not redistributed. Only counts and aggregate results are published.

nito zenin © 2026
