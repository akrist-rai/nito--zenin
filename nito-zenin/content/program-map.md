---
title: Program map
date: Dec 22, 2026
group: How it is built
order: 3
status: {tag:measured} {tag:simulated} {tag:not-built}
decisions: D26, D35, D45, D55
---

::tldr The repository is six Python packages and two web front ends. `india/` collects and archives real bus speeds; `model/` and `train.py` train ST-Mamba and an MLP on Los Angeles sensors; `service/` serves forecasts; `controllers/` holds the allocator, the splitting helpers and the detector; `nito-zenin/web/server.py` serves the planner; `experiments/` produce every number on this site. Each box below is a real folder; the dashed ones are {tag:not-built}.

:::metrics
72 | usable hourly pairs per city before the Indian models may train | measured | /docs/how-we-collect-city-data/#pipeline | - 21 to 25 so far
24793 | parameters in ST-Mamba at the training defaults | measured | /docs/model-ladder/#internals | + 0.10 MB of weights
5 | Indian cities in the archive | measured | /docs/how-we-collect-city-data/ |
0 | live links to a ride or map app | not-built | #proposed |
:::

## The map, box by box {#map}

:::walkthrough program-map | Program map of the repository: data on the left, models and coordination on the right, what is not built at the bottom. | Solid boxes run today; dashed boxes are external or not built. Arrows are data flow.
1. **The public bus-speed feed.** One request per city returns the observed speed of every bus-covered stop-to-stop link, with a 7-day typical profile. It is the only real Indian data the project has. {tag:measured}
2. **`india/`** fetches it (`observe.collect`), validates each row (`observe.observe`), stores a snapshot (`pipeline.archive`) and pairs snapshots an hour apart for training (`models.temporal_pairs`).
3. **The archive.** One folder per city: `history/<source_updated>.json` per feed update, plus the latest `snapshot.json` and a `summary.json`.
4. **Who runs collection.** A laptop watcher (`scripts/kaggle_resume_watch.py --mode local`) and a cloud job whose cron asks for a run about every 36 minutes {tag:assumed} (3 fired in its first 10 hours {tag:measured}). Both obey the same "only if newer" rule. See [how we collect data](/docs/how-we-collect-city-data/).
5. **`experiments/`** import the controllers and models and write the research notes' numbers: the detector comparison, the herding toy, the temperature sweep, the combiner ladder.
6. **`model/`** defines `STMamba` and `DirectedMLP`; `train.py` trains them on METR-LA (207 Los Angeles sensors) and exports ONNX with a manifest. {tag:measured}
7. **`service/`** is a FastAPI app: `POST /v1/forecast` runs the ONNX models through `runtime.py`, with `router.py` choosing an expert. Rate-limited to 30 requests a minute.
8. **`controllers/`** is the coordination core: `coordination.allocate()` (the allocator), `splitting.assign_riders()` (per-rider sampling), `patterns.ShareCusum` (the detector), `baselines.logit_counts()` (softmax riders) and `replay.replay()` (the Route lab's simulation). {tag:simulated}
9. **`nito-zenin/web/server.py`** serves the planner API from the latest snapshot (the Koa server in front of it serves the pages), and calls `allocate()` for the corridor scenario. See the [API reference](/docs/api-reference/).
10. **This guide** turns `content/*.md` into static HTML; every number in a card or chart is pinned to its source or the build fails.
11. **Not built:** live feeds from ride or map apps (Ola, Uber, Rapido and Google Maps are examples only), a coordinator service, advice sent to riders and rider feedback. {tag:not-built}
:::

## Packages and their entry points {#packages}

| Package | Entry points (real names) | Reads | Writes | Status |
|---|---|---|---|---|
| `india/` | `observe.collect`, `observe.observe`, `pipeline.archive`, `models.temporal_pairs`, `gate.tier`, `corridors.compare` | the public feed, an optional map layer | per-city snapshots | {tag:measured} |
| `model/` + `train.py` | `STMamba`, `DirectedMLP`, `train.py --model stmamba` | METR-LA tensors | checkpoints, ONNX, manifest | {tag:measured} |
| `service/` | `app.py` (`POST /v1/forecast`), `runtime.ForecastRuntime`, `router.py` | ONNX files | JSON forecasts | {tag:measured} |
| `controllers/` | `allocate`, `shares_from_counts`, `floor_shares`, `damp`, `assign_riders`, `herding_index`, `ShareCusum`, `ShareMonitor`, `logit_counts`, `replay` | link loads, choice counts | counts, alarms | {tag:simulated} |
| `nito-zenin/web/` | `server.py create_app`, `coordination.py` | the archive | the planner API and the allocator | {tag:measured} |
| `nito-zenin/server/`, `nito-zenin/src/` | Koa `createApp`, the proxy, the strict CSP; the Svelte planner, Route lab and guide pages | the build, the Python API | pages, `/api` forwarded to Python | {tag:measured} |
| `experiments/` | `detector_compare`, `herding_providers`, `logit_sensitivity`, `stack_ladder`, `benchmark_onnx` | everything above | research-note tables | {tag:simulated} |

## What runs where {#serving}

::figure serving | Serving: the browser loads the guide, the planner and the Route lab from Koa on Bun, which proxies /api to nito-zenin/web/server.py, which exposes the city, network, plan, collect, base-map and coordination endpoints; service/app.py serves forecasts separately; GitHub Pages holds the static guide only. | Koa in front, two Python servers behind it, all local today. Nothing stores a rider identifier.

## Built against proposed {#proposed}

::figure layered-stack | A stack of layers. From the top: safety and evaluation, proposed; splitter, the allocator, which is built; routes and ETA correction, proposed; combiner, proposed; at the bottom, forecasters and a risk head, both proposed. Only the allocator exists. | The proposed flagship design. Only the allocator runs as a component.

| Layer | What it would do | Status |
|---|---|---|
| Data contract | One feature path for training and serving: calendar, weather, static road attributes | proposed, not built |
| Expert bank | Weekly profile, seasonal model, MLP with risk head, ST-Mamba and per-link trees, run every 5 minutes and cached | proposed, not built as a served system (the models exist as research checkpoints on Los Angeles data) |
| Combiner | Equal average, then a fixed blend, then learned soft weights, each adopted only if it beats the rung below | proposed, not built |
| Corrections | A running residual correction, a calibrated risk and onset head, prediction intervals by traffic regime | proposed, not built |
| Route layer | Candidate routes from a shortest-path search on forecast mean plus spread | proposed, not built |
| Splitter | The existing marginal-cost allocator, plus damping, a share floor, seeded per-rider sampling and a shared ledger | the allocator exists; the splitting helpers are written and tested in `controllers/splitting.py` but not called by the planner or the lab |
| Safety and evaluation | Herding index, rider regret, vehicle-minutes against softmax riders, a circuit breaker, shadow mode, a randomised holdout | proposed, not built |

All of it is proposed, not built, except the allocator. The whole design is drawn as one standalone page: [open the full architecture diagram](/architecture/target-architecture.html). The reasoning is on [why we built it this way](/docs/why-we-built-it/).

:::callout claim
- The map shows code that exists; it does not show a deployed system. Both servers run on a developer's machine.
- No ride or map app sends or receives anything. The names are examples of where the idea would apply.
:::
