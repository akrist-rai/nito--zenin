# Nito Zenin

The illustrated guide, the trip planner and the Route lab, as one app: **Koa** (the server), **Svelte** (SvelteKit pages, built to static files) and **Bun** (package manager, test runner, server runtime). The Python service stays Python; Koa proxies `/api` to it.

```
browser ─► Koa (server/, loopback only) ─┬─► build/   static pages: guide, planner, Route lab
                                         └─► /api/*   proxied to the Python service (web/server.py, port 8000)
```

## Run it

From this folder. You need [Bun](https://bun.sh) (1.3) and Node 22.17 or later (the Vite build runs under Node). Run the Python commands from the **repository root**, one level up.

```sh
bun install
bun run build        # content checks, then the static site into build/
bun run start        # Koa on http://127.0.0.1:8787 serving build/
```

For the planner, start the Python service in a second terminal, from the repository root, in a virtual environment with `requirements-india.txt` and `requirements-api.txt`:

```sh
python -m uvicorn nito-zenin.web.server:app --host 127.0.0.1 --port 8000 --no-access-log
```

(`web.server:app` from inside this folder is not importable: the service needs the repository's `india/` and `controllers/` packages on the path, so it runs from the root.) Koa finds it at `http://127.0.0.1:8000`; set `NITO_PY_URL` to use another address and `PORT` for Koa (default 8787). The guide and the Route lab work with the service down: the lab falls back to an in-browser replay that is labelled as approximate.

One command for both, from the repository root: `python -m scripts.preview_sites --site-root nito-zenin` (builds are not run for you; `--app-port`, `--api-port`).

Open the [guide](http://127.0.0.1:8787/), [planner](http://127.0.0.1:8787/planner/) and [Route lab](http://127.0.0.1:8787/lab/). `/index.html` and `/lab.html` redirect to the planner and the lab.

## Develop and verify

| Command | What it does |
|---|---|
| `bun run dev` | Koa and the Vite dev server together; open http://127.0.0.1:5173/. `/api` is forwarded to Koa. |
| `bun test` | All tests (guide content, renderer, charts, CSP, server, planner and lab code). Builds the git-ignored generated files first if they are missing or stale. |
| `bun run check` | The content checks alone (links, pinned numbers, charts, decision log). Exit 1 on any problem. |
| `bun run check:types` | `svelte-check` over the Svelte and TypeScript sources (`bun run typecheck` runs `tsc` only). |
| `bun run build` | `build:content`, then `vite build` (under Node) into `build/`. |
| `bun scripts/overflow.ts` | Every built page in headless Chrome at 390 and 1280 px, light and dark; fails on sideways scrolling. `--shots <dir>` writes screenshots, `--base /nito--zenin` checks a Pages build. |
| `bun run diagrams` | Redraws `src/diagrams/*.svg` from `scripts/make-diagrams.mjs`. |

`src/lib/generated/` (rendered pages, moved addresses, the parsed decision log) is git-ignored and made by `bun run build:content`; `dev`, `build` and `test` run it first, and `bun test` run directly does too (`tests/preload.ts`).

Python checks, from the repository root: `python -m pytest -q`.

### Pinned numbers

Every number on a chart or metric card is listed in `content/data/numbers.json` with its source file and the exact text. Sources inside this package (`content/`, `src/`, `web/`) are checked on every run; others (`controllers/`, `research/`, `tests/`) only when `NUMBERS_SOURCE_ROOT` names a checkout that holds them. The Pages workflow sets it to its own checkout plus `NUMBERS_SKIP_UNTRACKED=1`; run `NUMBERS_SOURCE_ROOT=<main checkout> bun run check -- --strict` locally for the full gate. See `VISUALS.md`.

## City data

With no observations, select a city and choose **Collect latest hour**. Alternatively, run the following from the repository root. The optional first command prepares the signal and bump layer. The second collects the city data.

```sh
python -m scripts.india_overpass bengaluru
python -m india.pipeline --city bengaluru
```

The Python service reads `output/india/<city>/snapshot.json` and the matching `output/india/<city>-osm.json` from the repository root. Set `INDIA_DIR` to an absolute path to serve a different archive, and `NITO_READONLY=1` to refuse fresh collection (a public copy). If the optional map changes, collect a newer snapshot to refresh distance matches. The overview images in `static/maps/` work without online tiles.

See [trip planning and collection](../docs/learning/trip-planner.md) and the [routing experiment](../docs/learning/coordination.md) for details.

## Publishing

Edit the pages in `content/*.md` (directives, charts and the registry are in `VISUALS.md`). The page list is `SLUGS` in `src/lib/content.ts`; the header links are `src/lib/site.ts`. Every number on a page needs its scope next to it (simulated or real, which data, how many runs, which assumption); use the `{tag:measured}`, `{tag:simulated}`, `{tag:assumed}`, `{tag:unproven}` and `{tag:not-built}` labels.

Two pages are generated and must not be edited by hand:

- **Decision log**: rendered from the repository-root `decision.md`. `bun run build:content` copies it to `content/generated/decision.md` (set `DECISION_LOG=/path/to/decision.md` to use another source). The copy is generated and git-ignored: the build, `bun test` and `bun run check` all write it first, so a fresh clone needs no extra step.
- **Data status**: rendered from `content/data/data-status.json`. Refresh it from the repository root with `python -m india.status_snapshot --out nito-zenin/content/data/data-status.json` (it reads only snapshot timestamps from `output/india`). The build never reads the archive.

The proposed-architecture diagram is `static/architecture/target-architecture.html`, copied from `research/2026-12-20/diagrams/`; it is the only page that may be framed. Diagrams live in `src/diagrams/`. Historical examples in `reference/` stay outside the build.

### GitHub Pages

The workflow (`.github/workflows/docs.yml`) installs with Bun, runs `bun test`, `bun run check`, `bun run check:types` and `BASE_PATH=/nito--zenin bun run build`, adds `.nojekyll` and publishes `build/`. `BASE_PATH` is baked into every link; `PLANNER_URL` (a repository variable, preferred) is where the guide's planner links point; the workflow also reads the old `NEXT_PUBLIC_APP_URL` variable when `PLANNER_URL` is empty, so a repository that still has only the old one keeps its links. With neither they point at the reader's own loopback service. The planner and the lab's Python-backed mode need a Python host: Pages serves the guide, the planner page (which says so when `/api` is missing) and the lab's in-browser fallback only. A `lab.html` address on a static host lands on `/lab/` without its query string; only Koa's redirect keeps it.

**Before merging, set the repository variable `PLANNER_URL`.** The workflow reads it first and falls back to the old `NEXT_PUBLIC_APP_URL`. With neither set, the published guide's planner and lab links point to the reader's own loopback address, which is wrong for every visitor. The links also changed shape: the guide now links `/planner/` and `/lab/` on that host (the old guide linked the host root and `/lab.html`). A variable that still points at an old-stack host would therefore answer 404, so point it at a host that runs this app's Koa server (the Python service no longer serves pages), or leave both unset and accept the loopback links. Until then the lab page inside the published guide (`/lab/` under the Pages address) works without any host: its replay request gets Pages' 404 and the lab switches to its labelled in-browser fallback.

Security headers (strict CSP with hashed inline scripts, `frame-ancestors 'none'` except for the framed architecture document) are Koa's: `server/csp.ts` pins which pages may carry an inline script. A static host cannot send them.
