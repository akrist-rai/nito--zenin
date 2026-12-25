# Nito Zenin

The landing page, city, proof and documentation as one SvelteKit app.

```
bun install
bun run dev            # work on it
bun run build          # static site in build/, with the map app
bun run build:single   # one offline page in single/
bun run check          # type and markup checks
bun run test           # the sums behind the map app
bun run check:public   # the build for GitHub Pages has no map app
bun run check:links    # every link of the build, as GitHub Pages serves it
```

The site is published by `.github/workflows/pages.yml` on every push to `main` that changes this folder.
It lives in a sub-folder there, so build with `BASE_PATH=/nito--zenin bun run build` to get the same files.
The documentation pages are written by `python -m green.site` and styled by `src/docs.css`. The graphs about the models are drawn
from `green/stmamba.json` (`scripts/explain_st_mamba.py`: the trained weights opened up) and `green/models.json` (`scripts/model_numbers.py`).
The Los Angeles scene shows what the trained ST-Mamba does with one recorded hour. `scripts/morning.py` runs the model and writes
`src/lib/landing/morning.json`: speeds, forecast, attention, and the freeway between every two detectors. It needs PyTorch,
the prepared METR-LA file, the run folder and the detector positions.

The build also leaves a forwarding page at each address of the previous site (`coordination.html` and so on).

| Address | What is there | Source |
| --- | --- | --- |
| `/` | Landing page: one set of dots, one scene per screen | `src/routes/+page.svelte`, `src/lib/landing/dots.js` |
| `/city` | An evening in Kolkata: shut streets, compare routing, print a poster | `src/routes/city/+page.svelte`, `src/lib/evening.js` (the model), `src/lib/kolkata.js` (the drawing) |
| `/proof` | The allocator on two published networks, run live on their real streets | `src/lib/components/ProofPoster.svelte`, `src/lib/assign.js`, `static/rebalance.py` |
| `/map` | The map app. On this computer: `python scripts/map_app.py` from the repository root. Online: `python scripts/online.py --publish` | `src/lib/map/` |
| `/docs`, `/docs/<name>` | Documentation | `src/lib/content/*.html`, `src/lib/pages.json` |

The Ahmedabad scene sends trips over six bridges. `python3 scripts/bridges.py` finds the quickest way along the drawn streets from
six places on each bank and writes `src/lib/landing/bridges.json`. The page itself decides who takes which bridge, with the rule in
`src/lib/allocation.js`. What a bridge carries, the speeds and the demand are assumed.

The city page routes trips over the main roads of Kolkata. `python3 scripts/streets.py kolkata` draws the map and
`python3 scripts/kolkata.py` turns it into `src/lib/kolkata.json`: crossings, roads and street names from OpenStreetMap. The two sides of
a wide road become one, and one-way streets run both ways. What a road carries, the speeds and the demand are assumed in `src/lib/evening.js`.

The docs pages are written by `python -m green.site` from the repository root. It takes the numbers from `green/results.json` and writes
`src/lib/content/*.html`, `src/lib/pages.json` and `src/lib/search.json`. Change the text in `green/site.py`, not in those files.

The networks in `src/lib/bench` come from [Transportation Networks for Research](https://github.com/bstabler/TransportationNetworks)
and are donated for academic research only. Rebuild them with `bun scripts/make-benchmarks.mjs <clone>`.

## The map app

`src/lib/map/MapApp.svelte` is the page, `stage.js` holds the MapLibre map and the three.js scene in it, `town.js` brings in the buildings, trees
and traffic around the driver, `houses.js` draws a building from what is known of it, `roofs.js` the roofs whose shape was mapped, `roads.js` the streets with their lanes, paint, lamps and signals,
`traffic.js` moves the other vehicles, `models.js` holds every vehicle, `print.js` the shaders, and `ask.js` asks `route-server/` for a way. A build with `BASE_PATH` or `SINGLE` leaves all of it out,
because it needs that server and shows speeds that are not published. `check:public` checks the build before it is deployed.

## Street maps

`python3 scripts/streets.py <area>` rebuilds a file in `src/lib/maps/` from OpenStreetMap data and needs only the standard library.
`src/lib/streets.js` draws the maps. Every page that shows one must credit © OpenStreetMap contributors and © OpenMapTiles.
