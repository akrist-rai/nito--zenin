# Run the map and plan a trip

## Start with coordinated routing

The [Route lab](http://127.0.0.1:8787/lab/) runs behind the planner's Koa server without city files. You can skip both the map download and city collection commands below to use it. See the [experiment and local API](coordination.md) for the routing assumptions.

On a saved city route, open **What if 36 trips leave together?** to compare a group split with sending all the trips down the fastest corridor. The planner reuses the chosen hour, merges identical paths and counts each shared link against one assumed budget. The totals cover the extra trips only. Real vehicle demand and spare capacity are unknown.

## Start both sites

Use Bun 1.3, Node 22.17 or later, Python 3.12 and Linux from the repository root. The map reads private data from the local collector. The documentation is a static export and needs no data files.

```bash
python -m pip install -r requirements-india.txt -r requirements-api.txt
python -m scripts.india_overpass bengaluru
python -m india.pipeline --city bengaluru
(cd nito-zenin && bun install && bun run build)
python -m scripts.preview_sites --site-root nito-zenin
```

Open [the trip planner](http://127.0.0.1:8787/planner/) and [the documentation](http://127.0.0.1:8787/). The map download is optional. Repeat the map and collection commands for delhi, mumbai, hyderabad and chennai. Reload the browser after adding cities. Keep the service on localhost.

The [combined website README](../../nito-zenin/README.md) covers the Bun commands, the content checks, the app workflow, what GitHub Pages serves, and which pages need the Python service. Koa listens on `PORT` (default 8787) and finds the Python service at `NITO_PY_URL` (default `http://127.0.0.1:8000`). Set `BASE_PATH` (the address prefix the guide is published under) and `PLANNER_URL` (where the guide's planner links point) at build time to change those links. The static guide publishes only the traveller articles. Local research stays outside its export.

## Watcher status and verification

```bash
python scripts/kaggle_resume_watch.py --city all --status
python scripts/kaggle_resume_watch.py --mode local --city all --cycles 120 --interval 4200 --mamba-epochs 18
```

The first command only reads saved summaries. The second starts a bounded collection loop across Bengaluru, Delhi, Mumbai, Hyderabad and Chennai. A failed city is logged while other cities continue. A nonzero exit reports any failures in the final sweep. Allow a 60–80 minute source gap and at least an hour after collection. Even 120 cycles can yield fewer than 72 usable pairs. The watcher scores the last issued estimates against matching future readings. Each city's history files retain issued values and subsequent scores. The first collection after upgrading may have no earlier forecasts to score.

The browser check for the combined site is `bun scripts/overflow.ts` in `nito-zenin/` (headless Chrome through the real Koa server, 390 and 1280 px, light and dark; add `--base /nito--zenin` after a `BASE_PATH` build). It loads every guide page, the planner and the Route lab with the Python service absent, so it tests the offline states. `python scripts/check_sites.py` (Playwright) targets the older two-site layout (planner on port 8787, guide on 8788) and does not fit this combined site.

## Compare corridors

Start with the example pair or type part of a stop name. Pick a result from each list. The map picker finds the closest covered start and destination within 900 metres. Direction matters. Reversing a pair may fail because buses follow different streets or one direction has too little service. The planner refuses a disconnected request. No missing road is drawn as a direct shortcut.

The three objectives use the same supported links. Fastest minimises total time, shortest minimises metres and lowest fuel minimises a configurable petrol estimate. The same route can win all three. Values are scenarios for a fixed observation period. Travel times use bus speeds including stops. They omit service schedules, walking, actual transfers and turn legality. Petrol values use an assumed car and cannot guarantee a saving.

The observed hour uses the trailing median at the displayed time. Next hour uses the selected forecast for each link. Typical hour uses the corresponding seven-day median. A missing hour removes a link from that comparison. The bar chart holds the selected path fixed and recalculates its duration at each clock hour. Selecting a bar runs a fresh search, so the path can change.

## Understand the layers

The traffic overlay colours observed links by percentage speed loss against their own reference. The signals and bumps layers show OpenStreetMap point features. Several nodes can represent one intersection. A flyover may pass within the search radius. These counts do not tell you how many times a vehicle stopped.

Use Traffic explorer to search for unusual slowdowns, recurring congestion and historical hotspots. Selecting a link shows observed speed, support, typical speed and which model produced the next-hour value. Survey candidates are unverified. An empty list can mean insufficient evidence.

## Update observations and protect location data

The refresh button offers two options. Reload the saved file or collect a fresh observation from Reclaim. Collection is limited to once per minute per city. If the upstream data is stale, the previous snapshot remains available. Use the command below to collect on a schedule while the host is awake. The control layer stays cached until explicitly replaced.

```bash
python scripts/kaggle_resume_watch.py --mode local --city bengaluru --cycles 120 --interval 4200
```

The map requests only visible street tiles from OpenStreetMap and retains local overview imagery for connectivity failures. Driving route sends the selected endpoints to the [OSRM demo server](https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server) after confirmation. It shows a separate street path and directions, with no live car traffic. Use a dedicated routing service for production traffic. Exported GeoJSON contains geometry and estimated speeds, so keep it private. The research forecasts are independent of the external road service.
