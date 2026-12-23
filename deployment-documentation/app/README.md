# Nito Zenin

The landing page, city, proof and documentation as one SvelteKit app.

```
npm install
npm run dev            # work on it
npm run build          # static site in build/
npm run build:single   # one offline page in single/
npm run check          # type and markup checks
npm run check:links    # every link of the build, as GitHub Pages serves it
```

The site is published by `.github/workflows/pages.yml` on every push to `main` that changes this folder.
It lives in a sub-folder there, so build with `BASE_PATH=/nito--zenin npm run build` to get the same files.
The Los Angeles scene shows what the trained ST-Mamba does with one recorded hour. `scripts/morning.py` runs the model and writes
`src/lib/landing/morning.json`: speeds, forecast, attention, and the freeway between every two detectors. It needs PyTorch,
the prepared METR-LA file, the run folder and the detector positions.

The build also leaves a forwarding page at each address of the previous site (`coordination.html` and so on).

| Address | What is there | Source |
| --- | --- | --- |
| `/` | Landing page: one set of dots, one scene per screen | `src/routes/+page.svelte`, `src/lib/landing/dots.js` |
| `/city` | An evening in Kolkata: shut streets, compare routing, print a poster | `src/routes/city/+page.svelte`, `src/lib/evening.js` (the model), `src/lib/kolkata.js` (the drawing) |
| `/proof` | The allocator on two published networks, run live on their real streets | `src/lib/components/ProofPoster.svelte`, `src/lib/assign.js`, `static/rebalance.py` |
| `/docs`, `/docs/<name>` | Documentation | `src/lib/content/*.html`, `src/lib/pages.json` |

The Ahmedabad scene sends trips over six bridges. `python3 scripts/bridges.py` finds the quickest way along the drawn streets from
six places on each bank and writes `src/lib/landing/bridges.json`. The page itself decides who takes which bridge, with the rule in
`src/lib/allocation.js`. What a bridge carries, the speeds and the demand are assumed.

The city page routes trips over the main roads of Kolkata. `python3 scripts/streets.py kolkata` draws the map and
`python3 scripts/kolkata.py` turns it into `src/lib/kolkata.json`: crossings, roads and street names from OpenStreetMap. The two sides of
a wide road become one, and one-way streets run both ways. What a road carries, the speeds and the demand are assumed in `src/lib/evening.js`.

Adding a docs page: add an HTML file in `src/lib/content`, then an entry in `src/lib/pages.json`
and, if it should be searchable, in `src/lib/search.json`.

The networks in `src/lib/bench` come from [Transportation Networks for Research](https://github.com/bstabler/TransportationNetworks)
and are donated for academic research only. Rebuild them with `node scripts/make-benchmarks.mjs <clone>`.

## Street maps

`python3 scripts/streets.py <area>` rebuilds a file in `src/lib/maps/` from OpenStreetMap data and needs only the standard library.
`src/lib/streets.js` draws the maps. Every page that shows one must credit © OpenStreetMap contributors and © OpenMapTiles.
