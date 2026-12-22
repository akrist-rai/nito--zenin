# Writing visual pages for the guide

The guide is markdown in `content/*.md`, rendered by `src/lib/markdown.ts` at build time. Visual blocks are plain-text
directives that become HTML and inline SVG strings, so they need no framework and move to any renderer unchanged.
Tests: `tests/visuals.test.ts` (toolkit, registry, new pages), `tests/essays.test.ts`, `tests/generated.test.ts`.

## Page pattern

Every page starts with a `::tldr` line, then a `:::metrics` row (or a walkthrough, chart or matrix), and has a visual in
its first screen; figures and charts carry the page and prose only connects them (see the text-light rule below).
Tag every claim with `{tag:measured|simulated|assumed|unproven|not-built}`. Narrative pages list `decisions: Dnn, ...`
in their frontmatter and should end with `:::callout claim`.

## Directives

### `:::metrics` — stat cards

```
:::metrics | Optional row title
9.09% | label text with [links](/docs/x/) | simulated | /docs/findings/#baseline | + better in 40 of 40 runs
0.18% | another label | simulated | #anchor | = a tie
:::
```

One card per line: `value | label | status | source link | optional delta`. The delta's first character sets an arrow
and a word stays beside it: `+` ▲ (better), `-` ▼ (worse), `=` ◆ (flat); anything else is shown plainly.
**Every number in the value must be in `content/data/numbers.json`**, or the build fails. Unknown status or a source
that is not a local path, `#anchor` or `http(s)` URL fails the build.

### `::chart` — build-time SVG chart

```
::chart sensitivity-ci | Optional caption with **markdown**
```

Loads `content/data/charts/<name>.json`, validates it and draws it with `src/lib/charts.ts`. Output: an inline `<svg>`
with `<title>`, `<desc>`, a tooltip `<title>` per mark, the status chip, the source link and a folded "Show the numbers"
table. The build fails on an unknown chart name, an unknown `type`, a missing `title`, a `desc` shorter than 40
characters (the text alternative), an unknown `status`, a missing `source`, a value outside its interval, or a drawn
number missing from `numbers.json`.

Common fields: `type, title, desc, status, source: {label, href}`, optional `unit` ("%"), `digits` (fixed decimals).
Per type:

| type | fields | use for |
|---|---|---|
| `hbar` | `rows: [{label, value, tone?, display?, note?}]`, `target?: {value, label}`, `min?`, `max?` | ranking, values against a gate |
| `vbar` | `rows: [{label, sub?, value, tone?}]`, `min?`, `max?` (negatives allowed) | a few categories, signed savings |
| `line` | `x: [labels]`, `series: [{name, values, tone?}]`, `ymin?`, `ymax?`, `ylabel?`, `sparkline?: true` | change across a sweep or horizon (at most four series) |
| `dotci` | `rows: [{label, value, lo, hi, tone?}]`, `ref?: {value, label}` | estimates with intervals |
| `multiples` | `panels: [{title, rows}]`, `max?`, `scale?: "shared" \| "panel"` | the same comparison in several settings |
| `heat` | `cols: [labels]`, `heat: [{label, values}]`, `zeroLabel?`, `diverging?: true`, `rowsTitle?`, `colsTitle?` | a grid of counts (zeros hatched), or signed values on an orange/blue diverging scale |
| `xy` | `series: [{name, tone?, points: [[x, y]], band?: [[x, lo, hi]]}]`, `xlabel`, `ylabel`, `xmin?`, `xmax?`, `ymin?`, `ymax?`, `xlog?`, `ylog?`, `step?`, `dots?`, `diagonal?`, `hlines?: [{y, label}]`, `vlines?: [{x, label}]` | numeric curves: ROC, PR, reliability, error against horizon with a band, ECDF (`step`), a detector trace with threshold and event lines |
| `scatter` | `points: [{x, y, label, tone?, alone?}]`, `xlabel`, `ylabel`, axis limits, `path?` (joins the points without `alone` in order) | labelled points, a threshold sweep (Pareto); labels avoid each other and get a leader line when crowded |
| `dumbbell` | `rows: [{label, a, b, tone?}]`, `aLabel`, `bLabel`, `min?`, `max?` | the same items in two conditions (open circle `a`, filled dot `b`) |
| `bars` | `cats: [labels]`, `series: [{name, values, tone?}]`, `mode: "group" \| "stack"`, `max?` | grouped or stacked horizontal bars |
| `timeline` | `start`, `end`, `unit?`, `lanes: [{label, spans?: [{from, to, label, tone?}], marks?: [{at, label}]}]` | an annotated strip: phases as spans, events as marks |

`tone`: `accent` (what the page is about), `muted` (a baseline, dashed in lines), `second` (a second plain series, dotted in lines), or default. Lines also get a legend row with each series' last value, so identity never rests on colour alone. Colours are CSS roles in
`src/styles/visuals.css` (`--viz-main`, `--viz-accent`, `--viz-muted`, `--viz-*`), never in the JSON. `visuals.css` is the old guide's toolkit block copied verbatim (re-sync it by copying); the dark theme's values for the same names, and the few literal colours it overrides, are in `src/styles/dark.css`. `bun test` (tests/contrast.test.ts) measures text contrast in both themes.

Numeric types draw a legend row (the swatch repeats the dash pattern), arrowed axis titles, a clipped plot area and
log-decade ticks. Their table view lists every point. Every `y` (and band, line, point, span and mark value) of a
hand-written spec must be pinned in `numbers.json`.

Generated specs: `nito-zenin/tools/export_technical_data.py sim` (repo code: CUSUM trace, delay ECDF, threshold sweep,
allocator trace, worked examples, model facts, API examples) and `... eval --cache <dir>` (the eval harness caches:
ROC, PR, reliability, error against horizon, AUROC dumbbell, gate features) write specs with a
`provenance: {generated_by, inputs, generated}` block. Such a spec must be listed in `numbers.json` under
`"generated"` with the same command; its numbers are pinned by the generated file, and the tests re-check the listed
`checks` needles (for example the CUSUM sweep against report 11). Never hand-edit a generated spec: re-run the tool.

Data binding: `"from": "data-status", "field": "usable_pairs"` (hbar with the 72-pair target) or
`"field": "pairs_by_day_part"` (heat) fills the rows from `content/data/data-status.json`; bound numbers are pinned by
that file itself.

### `:::compare` — A versus B panels

```
:::compare Optional heading
### Left title {tag:simulated}
markdown body
+++
### Right title
markdown body
:::
```

Two or more panels separated by a `+++` line, each starting with `### Title`. Panels are lettered A, B, C.

### `:::steps` — numbered pipeline strip

```
:::steps Optional heading
Step title | one line of text | optional status
Next step | text
:::
```

### `:::matrix` — evidence table with coloured status cells

```
:::matrix Caption (required)
| Claim | Status | Number |
|---|---|---|
| ... | simulated: optional extra text | 9.09% |
:::
```

A cell that starts with a status word (`measured`, `simulated`, `assumed`, `unproven`, `not-built`) is coloured and
labelled with the word; other cells are ordinary markdown.

### `:::math` — formulas as MathML

```
:::math Caption
m_r(x) = (b_r + x + 1)\,t_r(x+1) - (b_r + x)\,t_r(x) ;; marginal cost of one more trip on route r
S_t = \max(0, S_{t-1} + \ell_t)
:::
```

One formula per line in a TeX subset (`src/lib/math.ts`: `\frac`, `\sqrt`, `_`, `^`, `\sum`, `\max`, `\ln`, Greek,
`\text{}`, `\mathrm{}`, `\hat{}`, `\le`, `\cdot`, `\ell` ...); an optional ` ;; note` is shown beside it. The output is
native MathML with the TeX in `alttext`; no script, font or request. An unknown command fails the build. Inline:
`\( p_1 = 0.6\,p_0 \)` inside any text.

### `:::walkthrough` — a diagram explained by numbers

```
:::walkthrough allocator-steps | Alt text of at least 12 characters | Optional caption
1. `Link.marginal(added)` prices one more trip on each route.
2. ...
:::
```

The diagram (`src/diagrams/<name>.svg`) carries numbered markers, drawn by `mark(p, x, y, n)` in
`scripts/make-diagrams.mjs` (each is a `<g data-step="n">`). The list below it uses the same numbers. The build fails
unless the markers and the list items match one to one, so the text explains the diagram and the diagram shows what the
text claims. At 1000 px and wider the diagram (left, sticky) sits beside its numbered list (right); below that it stacks.
Pure CSS in the toolkit block of `visuals.css` (`figure.walk` grid); the markup is unchanged.

### The text-light rule

`proseRuns(html)` in `src/lib/content.ts` counts words of consecutive paragraphs and lists between two visual blocks
(code blocks and multi-line visual blocks such as callouts are skipped whole);
`tests/technical.test.ts` keeps every run at or under `PROSE_LIMIT` (120) on every page. Replace a long paragraph with
a figure, a walkthrough, a matrix or a chart.

### Technical diagrams

`scripts/make-diagrams.mjs` (block `// TECHNICAL_DIAGRAMS`) draws the program map, request lifecycle, allocator steps,
CUSUM trace, ST-Mamba internals, data pipeline, assignment tree, ladder design, collectors, snapshot schema and serving
diagrams with the same hand-drawn pen. Code labels use the bundled Roboto Mono (`code(p, x, y, text)`), hand labels
Patrick Hand (`hand(...)`); numbered markers are `mark(p, x, y, n)`. Data-bearing diagrams read
`content/data/technical/*.json` and `content/data/data-status.json`, so `node scripts/make-diagrams.mjs` after a
re-export keeps them current. Every box is labelled with the real module or function name.

Collector events that no file in the archive records (scheduled cloud runs, merges, restarts) go in
`content/data/collection-log.json` with the time, what happened and the archive cross-check, and are pinned from there
(registry id `collection-log`). Counts are never typed: refresh them with `python -m india.status_snapshot --archive
<archive> --out nito-zenin/content/data/data-status.json` and `python nito-zenin/tools/export_technical_data.py status
--archive <archive>`, both read-only on the archive.

### Page layout and moved pages

`SLUGS` and `GROUPS` in `src/lib/content.ts` define the reading order (Start here, How it is built, Data, Serving,
Evidence, Why, Reference); `order:` in each page's frontmatter must follow it. `MOVED` maps old slugs to the page that
now holds their content. `bun run build:content` writes them to `src/lib/generated/moved.json`, and
`src/routes/(guide)/docs/[slug]` builds each old address as a short static page that links and refreshes to the new one
(`<meta http-equiv="refresh">` and a canonical link, both prefixed with `BASE_PATH`; `noindex`). `check-content` fails when a
moved address is also a page or points to a page that does not exist.

### Decision kinds and the engineering journal

`content/data/decision-kinds.json` marks every decision in `decision.md` as `design` or `process`, keyed by D-number.
`decisionListHtml()` (`src/lib/generated.ts`) lists design entries in the journal table and folds process entries
into a `<details class="dec-process">`; an entry without a kind fails the build. `src/lib/decisionlog.ts` parses exactly that
markup for `DecisionLog.svelte` (the only guide page with client code) and throws when it drifts. Never edit old entries in `decision.md` to change a kind.

### Existing blocks (unchanged)

`::tldr`, `:::callout note|warning|pointer|claim | Title`, `::figure name-or-/path | alt text | caption` (hand-drawn
SVGs in `src/diagrams/`, generated by `node scripts/make-diagrams.mjs`), `:::annotated`, `::decisionlog`,
`::generated decisions|data-status`, `::image`, `::frame` (only a page of this site), `:::aside`, tables, footnotes, `{tag:…}`.

## The pinned-numbers registry (`content/data/numbers.json`)

```
{"id": "sweep-delay", "values": ["5.22", "2.76"], "source": "research/2026-12-20/22-logit-sensitivity.md",
 "needles": ["| 5 | +5.22 [+5.12, +5.33]"]}
```

Every needle must appear verbatim in the source; every value must appear inside a needle. A value `0.32=0.61-0.29` is
derived and checked as arithmetic. Where a source lives decides how it is read:

- `content/...`, `src/...` and `web/...` are files of this package (data-status.json, the technical JSON, the collection log,
  the Svelte components, the Python planner service `web/server.py` and `web/coordination.py`). They are looked up next to
  the package, checked in every run, and a missing file is an error. Never write them with the folder name (`nito-zenin/...`);
  the repository root's own `web/` is an older standalone copy and is not reachable by this name.
- Any other source (`controllers/...`, `india/...`, `tests/...`, `research/...`) lives outside the package and is
  read only through `NUMBERS_SOURCE_ROOT`: the main checkout, or several roots separated like `PATH` (the first match wins,
  so a branch's own files can come before the main checkout's). Unset, those entries are skipped with a log line that names them.
  Set, every one must be reachable. `--strict` makes any skipped entry an error; it is only ever turned on by that flag, and
  `CI=1` does not enable it (GitHub Actions sets `CI`, and those sources are never there). The CI workflow sets
  `NUMBERS_SOURCE_ROOT` to its checkout and `NUMBERS_SKIP_UNTRACKED=1`: a source that is unreachable and not tracked by git
  (a research report that only the author's main checkout holds) is then skipped with a log line, while a source that git
  tracks but is missing is still an error. The full run (main checkout as the root, no `NUMBERS_SKIP_UNTRACKED`) is the gate.
- A chart written by the export tool is listed under `generated` with its command and inputs. Its `checks` (needles in an
  outside source) are verified like registry entries, and with a root set (or `--strict`) every `inputs` entry that names a file
  must exist. A generated chart without `checks` must be in the `NO_CHECKS` list of `tests/technical.test.ts`, with a reason;
  the eval charts in that list are re-derived from the harness results when `NUMBERS_SOURCE_ROOT` is set.
- A registry entry must not check a chart's own JSON against itself: that proves nothing about the number.

Full check: `NUMBERS_SOURCE_ROOT=<this checkout>:<main checkout> bun test` and `... bun scripts/check-content.ts --strict`.

## Colour and contrast notes

`bun test` (tests/contrast.test.ts) measures 66 text pairs per theme (4.5:1 or better) and the chart marks (3:1). One exemption
is deliberate: the light-theme `--viz-muted` (#9a9a9a, 2.81:1) is not held to the 3:1 chart-mark rule, because `src/styles/visuals.css`
is a verbatim copy of the old design's colours and the mark it colours is the dashed, always-labelled baseline. Light
`--viz-second` (3.02:1) passes. In the dark theme every mark passes. A contrast pair that names a selector no stylesheet rule
has makes the test throw, so a renamed class cannot pass quietly.

## Build requirements

- Bun (install, scripts, tests, the Koa server) and **Node.js 22.17 or newer on `PATH`** (tested with 22.22.1; `package.json`
  `engines` says `>=22.17.0`, SvelteKit 3's own minimum). `bun run build` runs Vite under `node` on purpose: under Bun's runtime
  Vite's prerender step exited 0 and wrote nothing.
- `bun run build` first runs `bun run build:content` (the `prebuild` hook), then `scripts/build-site.ts`. `BASE_PATH=/nito--zenin bun run build`
  builds for GitHub Pages; the same value must be set for both steps, which the hook does because the environment is inherited.
- `bun run typecheck` and `bun run check:types` run `svelte-kit sync` first (the generated `$types` files are needed by `tsc`).
- The Koa server (`bun run serve` / `bun run server/index.ts`) sends a script hash only for the files in `INLINE_SCRIPT_ALLOWLIST`
  (server/csp.ts: the decision-log page and the standalone architecture document, each with a pinned inline-script count) and warns
  at start about any other inline script, which the browser then blocks. A new page that needs client code must be added there on purpose.

## Known differences from the old planner and lab

The planner (`/planner/`) and the Route lab (`/lab/`) replace the old Vite pages in `nito-zenin/web/`. They keep its behaviour except:

- **No in-page driving route.** The old planner fetched a street route from the public OSRM demo server. That needs `connect-src https://router.project-osrm.org`, which the CSP deliberately does not allow (`connect-src 'self'`). The "driving route" dialog now links to OpenStreetMap's directions page instead. No guide page describes the OSRM call any more (a test enforces it).
- **The in-browser replay is approximate.** When `/api/coordination/replay` is unreachable (502/503/504, refused, or no answer in 30 s) the lab runs a TypeScript port of the Python replay (`src/lib/replay.ts`). It is the same model but a different random stream, so its figures differ from the service and from every number quoted in the guide. The lab says so in a notice, inside the headline and beside the results table, and never writes such a result into the shareable link.
- **The static `lab.html` cannot keep a query string.** On a static host it is a meta-refresh page to `/lab/` (a static page cannot read the query without inline script). Only the Koa server's 301 for `/lab.html?...` preserves the query. There is no static `index.html` redirect, because that file is the guide's home page; `/index.html -> /planner/` exists only as the Koa 301.
- **No link to the project's code-hosting account.** The planner and lab headers link to the guide, the planner and the lab only, like the guide shell.
