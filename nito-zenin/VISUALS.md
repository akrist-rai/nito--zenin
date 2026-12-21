# Writing visual pages for the guide

The guide is markdown in `content/*.md`, rendered by `src/lib/markdown.ts` at build time. Visual blocks are plain-text
directives that become HTML and inline SVG strings, so they need no framework and move to any renderer unchanged.
Tests: `tests/visuals.test.mjs` (toolkit, registry, new pages), `tests/essays.test.mjs`, `tests/generated.test.mjs`.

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
`src/app/globals.css` (`--viz-main`, `--viz-accent`, `--viz-muted`, `--viz-*`), never in the JSON.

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
text claims.

### The text-light rule

`proseRuns(html)` in `src/lib/content.ts` counts words of consecutive paragraphs and lists between two visual blocks
(code blocks and multi-line visual blocks such as callouts are skipped whole);
`tests/technical.test.mjs` keeps every run at or under `PROSE_LIMIT` (120) on every page. Replace a long paragraph with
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
now holds their content; `src/app/docs/[slug]/page.tsx` builds each old address as a short page that links and
refreshes to the new one. Port: keep both maps and generate the same redirect pages.

### Decision kinds and the engineering journal

`content/data/decision-kinds.json` marks every decision in `decision.md` as `design` or `process`, keyed by D-number.
`decisionListHtml()` (`src/lib/generated.ts`) lists design entries in the journal table and folds process entries
into a `<details>`; an entry without a kind fails the build. Never edit old entries in `decision.md` to change a kind.

### Existing blocks (unchanged)

`::tldr`, `:::callout note|warning|pointer|claim | Title`, `::figure name-or-/path | alt text | caption` (hand-drawn
SVGs in `src/diagrams/`, generated by `node scripts/make-diagrams.mjs`), `:::annotated`, `::decisionlog`,
`::generated decisions|data-status`, `::image`, `::frame`, `:::aside`, tables, footnotes, `{tag:…}`.

## The pinned-numbers registry (`content/data/numbers.json`)

```
{"id": "sweep-delay", "values": ["5.22", "2.76"], "source": "research/2026-12-20/22-logit-sensitivity.md",
 "needles": ["| 5 | +5.22 [+5.12, +5.33]"], "untracked": false}
```

`source` is a path from the repository root. Every needle must appear verbatim in the source; every value must appear
inside a needle. A value `0.32=0.61-0.29` is derived and checked as arithmetic. `untracked: true` marks sources that live
only in the main checkout's research folder; run `NUMBERS_SOURCE_ROOT=<main checkout> npm test` to check them too.

At 1000 px and wider a `:::walkthrough` lays the diagram (left, sticky) beside its numbered list (right); below that
it stacks. Pure CSS in the toolkit block of `globals.css` (`figure.walk` grid); the markup is unchanged.
