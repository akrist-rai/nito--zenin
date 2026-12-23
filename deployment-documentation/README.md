# Nito Zenin website and documentation

The public site is the SvelteKit app in [`app/`](app/README.md): the landing page, the city, the proof and the documentation.
`.github/workflows/pages.yml` builds it and publishes it to GitHub Pages on every push to `main` that changes it.

The rest of this folder is the previous static documentation site. It is no longer published. It stays as the way back:
publish `deployment-documentation/site` in the workflow instead of `deployment-documentation/app/build`.
A change to the text of the documentation belongs in `app/src/lib/content/`.

Open `site/index.html` in a browser (no server needed), or serve `site/` from any static host.

## Layout

| Path | What |
| --- | --- |
| `app/` | the public site (SvelteKit) |
| `site/` | the previous site, built: 17 HTML pages, `assets/` (CSS, JS, self-hosted fonts, brand files) |
| `site/assets/brand/` | logos, tiles, icons, `tokens.css`, `tokens.json` (generated) |
| `build/` | the generator: `build.py` (pages), `make_brand.py` (brand assets), `lib/`, `pages/` |
| `build/src/` | frozen snapshot of the real source files the code snippets are cut from |
| `build/data/` | measured data used by charts (`forecast_val.json`) |
| `screenshots/` | review screenshots |

## Rebuild the previous site

```bash
cd build
python -m pip install pygments fonttools brotli
python make_brand.py      # logos, icons, tokens  -> site/assets/brand
python build.py           # every page            -> site/
```

Snippets are extracted from `build/src/` by marker lines, so a page can never show code that is not in the snapshot.
To refresh a snapshot, copy the file from the repository and re-run `build.py`.

## Conventions

- Diagrams are generated in `build/lib/dia.py` in one hand-drawn style; do not add plain boxes.
- Every number on a page carries an evidence chip (`measured`, `simulated`, `assumed`, `unproven`, `not-built`, `built`).
- Do not put personal names, account names, private repository names or local paths in `build/pages/` or `build/src/`.
