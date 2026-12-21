# Nito Zenin

This folder contains the illustrated guide, the trip planner and the Route lab. The guide exports static HTML. The planner reads saved Indian bus observations through a local FastAPI server. The Route lab uses synthetic departures and runs with an empty archive.

## Start both sites

Use Linux, Python 3.12 in a virtual environment, Node 22.13 or later and npm. Run these commands from the **repository root**, one level above this file.

```sh
python -m pip install -r requirements-india.txt -r requirements-api.txt
npm --prefix nito-zenin ci
npm --prefix nito-zenin/web ci
npm --prefix nito-zenin run build:all
npm --prefix nito-zenin run preview
```

Open the [planner](http://127.0.0.1:8787/), [Route lab](http://127.0.0.1:8787/lab.html) or [guide](http://127.0.0.1:8788/). Keep the local service on loopback. The preview command selects the combined folder explicitly. Running `python -m scripts.preview_sites` without `--site-root nito-zenin` selects the earlier sites.

Both builds embed links to the other site. For a second preview alongside the earlier sites, set both addresses when building.

```sh
NEXT_PUBLIC_APP_URL=http://127.0.0.1:8791/ VITE_GUIDE_URL=http://127.0.0.1:8792/ npm --prefix nito-zenin run build:all
npm --prefix nito-zenin run preview -- --app-port 8791 --guide-port 8792
```

## City data

With no observations, select a city and choose **Collect latest hour**. Alternatively, run the following from the repository root. The optional first command prepares the signal and bump layer. The second collects the city data.

```sh
python -m scripts.india_overpass bengaluru
python -m india.pipeline --city bengaluru
```

The server reads `output/india/<city>/snapshot.json` and the matching `output/india/<city>-osm.json` from the repository root. Set `INDIA_DIR` to an absolute path to serve a different archive. The CLI collector defaults to the repository archive. If the optional map changes, collect a newer snapshot to refresh distance matches. The overview images in `public/maps/` work without online tiles.

See [trip planning and collection](../docs/learning/trip-planner.md) and the [routing experiment](../docs/learning/coordination.md) for details.

## Develop and verify

From the repository root, use separate terminals for the services you need.

```sh
python -m uvicorn nito-zenin.web.server:app --host 127.0.0.1 --port 8787 --no-access-log
npm --prefix nito-zenin/web run dev
npm --prefix nito-zenin run dev
```

Vite proxies `/api` to port 8787. Next serves the guide on port 3000 by default. To preview only an existing static export, use `npm --prefix nito-zenin start`.

For release checks, install pytest and httpx in the Python environment. The browser check also uses Playwright, Chromium and local city snapshots with mapped signals.

```sh
npm --prefix nito-zenin run test:all
npm --prefix nito-zenin run build:all
(cd nito-zenin && npx astryx doctor --built out)
python -m pytest tests/test_map_application.py tests/test_coordination.py -q
# With both sites running on the default ports
python scripts/check_sites.py
```

For custom ports, set `NITO_APP_URL` and `NITO_GUIDE_URL` when running the browser check. The check intercepts external requests and supplies a simulated driving response.

## Publishing

Edit the homepage and the articles in `content/`. Keep the article list (`SLUGS`) in `src/lib/content.ts`, the homepage links and `tests/traffic.test.mjs` in sync. Every number on a page needs its scope next to it (simulated or real, which data, how many runs, which assumption); use the `{tag:measured}`, `{tag:simulated}`, `{tag:assumed}`, `{tag:unproven}` and `{tag:not-built}` labels.

Two pages are generated and must not be edited by hand:

- **Decision log**: rendered from the repository-root `decision.md`. `npm run build` and `npm test` first run `tools/sync-decision-log.mjs`, which copies it to `content/generated/decision.md`. Set `DECISION_LOG=/path/to/decision.md` to use another source. The committed copy is only a fallback for a checkout without the file.
- **Data status**: rendered from `content/data/data-status.json`. Refresh it from the repository root with `python -m india.status_snapshot --out nito-zenin/content/data/data-status.json` (it reads only snapshot timestamps from `output/india`). The build never reads the archive.

The proposed-architecture diagram is `public/architecture/target-architecture.html`, copied from `research/2026-12-20/diagrams/`. Diagrams live in `src/diagrams/`. Historical examples in `reference/` stay outside the export.

The Pages workflow tests both frontends and publishes only `nito-zenin/out/`. Set `NEXT_PUBLIC_BASE_PATH` to the host subdirectory and `NEXT_PUBLIC_APP_URL` to a separately configured planner URL before building. With no planner URL the guide links to the reader’s own loopback service. The local API, archives and city routes stay off Pages.
