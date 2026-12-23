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
The build also leaves a forwarding page at each address of the previous site (`coordination.html` and so on).

| Address | What is there | Source |
| --- | --- | --- |
| `/` | Landing page: one set of dots, six scenes | `src/routes/+page.svelte`, `src/lib/landing/dots.js` |
| `/city` | The city: close streets, compare routing, print a poster | `src/routes/city/+page.svelte`, `src/lib/city.js`, `src/lib/citydraw.js` |
| `/proof` | The allocator on published networks, run live | `src/routes/proof/+page.svelte`, `src/lib/assign.js`, `static/rebalance.py` |
| `/docs`, `/docs/<name>` | Documentation | `src/lib/content/*.html`, `src/lib/pages.json` |

Adding a docs page: add an HTML file in `src/lib/content`, then an entry in `src/lib/pages.json`
and, if it should be searchable, in `src/lib/search.json`.

The networks in `src/lib/bench` come from [Transportation Networks for Research](https://github.com/bstabler/TransportationNetworks)
and are donated for academic research only. Rebuild them with `node scripts/make-benchmarks.mjs <clone>`.
