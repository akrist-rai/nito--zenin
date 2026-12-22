---
title: Why we built it this way
date: Dec 22, 2026
group: Why
order: 16
status: {tag:measured} {tag:simulated} {tag:assumed}
decisions: D03, D08, D10, D11, D22, D23, D26, D30, D31, D32, D36, D44, D45, D46, D47, D53, D54
---

::tldr Fourteen engineering choices shaped this project. Each card shows the problem, the options we weighed, what we chose, the evidence with its status, and what it costs if we are wrong. The short version: forecast with one strong model and blend rather than switch; split riders with an optimiser and per-rider sampling, never with a classifier; judge every saving against a fair baseline; tune detectors by false alarms; collect data with rules that cannot duplicate it; and publish only numbers the build can trace to a source. The full record is the [engineering journal](/docs/decision-log/).

:::matrix The fourteen choices at a glance
| Area | We chose | Strongest evidence |
|---|---|---|
| Forecasting | ST-Mamba as the primary model | measured: best at every horizon, 13 days |
| Alerts | a dedicated risk head | measured: calibration error 0.0012 |
| Choosing models | always ST-Mamba, blend if anything | measured: a chooser gains 1.5% at most |
| Splitting riders | the marginal-cost allocator | simulated: 33 / 67, not 100 / 0 |
| Herding | floor, damping and per-rider draws | simulated: herding index 0.96 against 10.0 |
| Baselines | softmax riders beside the herd | simulated: 9.09% shrinks to 0.18% |
| Detection | CUSUM, threshold 8, warm-up 20 | simulated: no misses, fewer false alarms |
| Training data | 60 to 80-minute pairs, 72 per city | measured: a rule in the code |
| Collection | a cloud job asked to run every 36 minutes | assumed: about 16 pairs a day if it fires on time; it fired 3 times in 10 hours |
| Idempotence | store only if newer | measured: repeat runs stored nothing twice |
| Data rights | keep the collected data private | measured: the feed grants no redistribution |
| Numbers | every number pinned to its source | measured: the build fails otherwise |
| Rendering | build-time SVG, MathML, no chart library | measured: no script, no request |
| Stack | framework-neutral content; Python service kept | not-built: the rewrite is in progress |
:::

## 1. One strong forecaster {#forecaster}

::chart mae-ci | The problem: several models, overlapping intervals. Paired on the same days, ST-Mamba beats the MLP by 0.135 mph.

:::compare Options we weighed
### ST-Mamba as primary (chosen) {tag:measured}
Lowest error at every horizon from 15 to 60 minutes on the real validation block.
+++
### A deep meta-network over all models
Rejected: 13 days of data cannot train it honestly.
+++
### The cheapest model everywhere
Kept as the fallback; 0.135 mph worse.
:::

**Cost if wrong:** one 13-day block and one seed per model; a second block could reorder them. [D26](/docs/decision-log/#D26), [D34](/docs/decision-log/#D34)

## 2. A dedicated risk head for alerts {#risk}

::chart calibration-ece | The problem: a forecaster's spread is not a trustworthy probability of a slowdown.

:::metrics
0.0012 | calibration error of the risk head at +60 min (ST-Mamba 0.0115) | measured | /docs/model-ladder/#alerts | + about ten times better
:::

**Choice:** take "will speed fall below 35 mph?" from the MLP's risk head, not from ST-Mamba's Laplace tail. **Cost if wrong:** a second model to serve; the onset case stays poor for every model. [D26](/docs/decision-log/#D26)

## 3. No learned chooser between models {#chooser}

::chart gate-features | The problem: an XGBoost gate that picks the model per window. Its best signal is the clock.

:::compare Options we weighed
### Always ST-Mamba, blend if anything (chosen) {tag:measured}
A fixed 80/20 blend gains 0.012 mph; learned weights add nothing more.
+++
### XGBoost picks the model per request
A perfect chooser gains 1.5% at most; the real gate scores 0.837 from the time of day alone, 0.839 with all features.
:::

**Cost if wrong:** if a chooser beats the ladder on more days, the design keeps a slot for it. [D26](/docs/decision-log/#D26)

## 4. Split riders with an optimiser, not a classifier {#allocator}

::figure bottleneck | Three rows with a start, junctions N1 and N2, and an end. Doing nothing sends every car through N1, which jams. Telling everyone to avoid N1 sends every car through N2, which jams instead. Splitting keeps both under capacity. | The problem: "send everyone to the free node" moves the jam.

:::compare Options we weighed
### Marginal-cost allocator (chosen) {tag:simulated}
Prices the delay each trip adds for everyone; the two-road toy settles at 33 fast and 67 slow.
+++
### A route classifier
Identical riders get identical answers. Its ROC area falls from 0.986 offline to 0.004 once 80% follow it.
:::

**Cost if wrong:** the allocator is greedy and unproven as optimal. [D26](/docs/decision-log/#D26), [allocator](/docs/allocator/)

## 5. Floor, damping and per-rider draws {#sampling}

::figure herd-vs-spread | Two panels with a start, an end and two roads. Left: every car on route B and route C empty. Right: cars shared between both roads. | The problem: a whole group that moves together is a herd, even when the split is right on average.

:::metrics
0.96 | herding index with per-rider sampling (whole group swinging: 10.0) | simulated | /docs/allocator/#herding | + at the binomial floor
:::

**Choice:** `floor_shares`, `damp` and `assign_riders` with a seeded draw per rider and a logged propensity, which a randomised evaluation will need. **Cost if wrong:** some riders get a slower route on purpose; the floor bounds how many. [D26](/docs/decision-log/#D26)

## 6. A fair baseline next to every saving {#baseline}

::chart sensitivity-spark | The problem: the saving depends on who you compare with, and on an assumed rider temperature.

:::compare Options we weighed
### Herd and softmax side by side (chosen) {tag:simulated}
9.09% against the herd, 0.18% against softmax riders, with the six-temperature sweep.
+++
### Quote 9.09% alone
Rejected: a herd jams by construction.
+++
### Quote 0.18% alone
Rejected: it is the low point of a curve that changes sign.
:::

**Cost if wrong:** the real temperature is unmeasured, so the real saving could be larger or smaller. [D03](/docs/decision-log/#D03), [D09](/docs/decision-log/#D09), [D36](/docs/decision-log/#D36)

## 7. Tune the detector by false alarms {#detector}

::chart cusum-sweep | The problem: a lower threshold alarms sooner and more often. We picked the smallest threshold under one false alarm per 2,000 windows.

:::metrics
10.6 | false-alarm onsets per block at threshold 8 (20.7 at 7) | simulated | /docs/detector/#threshold | + under the budget
:::

**Choice:** threshold 8 and a 20-window warm-up. **Cost if wrong:** one extra window of delay, about 30 s. Threshold 7 had been tuned and judged on the same block, and failed out of sample. [D10](/docs/decision-log/#D10), [D11](/docs/decision-log/#D11)

## 8. Pairs an hour apart, and a gate at 72 {#pairs}

::figure collection-pipeline | Four boxes joined by arrows: the public bus-speed feed, a collector, saved snapshots, and usable pairs, two snapshots 60 to 80 minutes apart. Below: 72 pairs per city, day and night, are needed before the adaptive models switch on. | The problem: a forecast an hour ahead can only be checked against a reading an hour later.

**Choice:** pair each snapshot with the first one 60 to 80 minutes later, never across a gap, and train adaptive models only after 72 pairs with day and night coverage. **Cost if wrong:** the gate delays learned models; until then the planner uses the typical profile. [D08](/docs/decision-log/#D08), [data pipeline](/docs/how-we-collect-city-data/#pipeline)

## 9. A cloud collector asked to run every 36 minutes {#collector}

:::metrics
36 | minutes between cloud runs that the cron asks for, 40 a day | assumed | /docs/how-we-collect-city-data/#collectors | = about 1,216 of 2,000 free minutes
3 | scheduled runs GitHub fired in the first 10 hours | measured | /docs/how-we-collect-city-data/#collectors | - gaps of 39 and 96 min
:::

:::compare Options we weighed
### Every 36 minutes (chosen) {tag:assumed}
If runs fire on time: about 18, 16 and 14 pairs a day at 3, 6 and 12 minutes of delay, in simulation. Not what it delivered.
+++
### Every 10 minutes
About 4,400 minutes a month: over the free allowance.
+++
### One 70-minute chain
Loses pairs whenever a run is late: 12, 12 and 9.
:::

**Cost if wrong:** already partly wrong: GitHub fired 3 scheduled runs in the first 10 hours (16:41, 17:20, 18:56 IST), not about 16; gaps of 39 and 96 minutes make no pair from the cloud alone. The laptop collector still carries the pairs. [D28](/docs/decision-log/#D28), [D30](/docs/decision-log/#D30)

## 10. Store only if newer {#idempotent}

::figure collectors | Two collectors, the laptop watcher and the cloud job, feeding one archive rule that stores a snapshot only when its source time is newer. | The problem: two collectors, retries and overlapping runs must never duplicate or reorder readings.

**Choice:** `archive()` compares source times under a lock; nothing is overwritten or deleted. **Cost if wrong:** at worst a duplicate file, never corrupt data. [D31](/docs/decision-log/#D31)

## 11. Keep the collected data private {#private}

**Choice:** publish counts and the schema, never the feed data; the feed's pages grant no licence to redistribute. **Cost if wrong:** others cannot audit the archive directly; they can rerun the collector. [D32](/docs/decision-log/#D32)

## 12. Every number pinned to its source {#pinned}

:::steps What happens to a number on this site
Typed in a card or chart | the build looks it up in `content/data/numbers.json`. | measured
Not listed | the build fails with the page and the number. | measured
Listed | a test finds the exact text in the source file. | measured
Generated | curves come from `export_technical_data.py`, re-checked against the notes. | measured
:::

**Cost if wrong:** one more step per number; untracked research notes are checked only where they exist. [D47](/docs/decision-log/#D47), [D54](/docs/decision-log/#D54)

## 13. Build-time pictures, words beside colours {#rendering}

:::compare Options we weighed
### Build-time SVG and MathML (chosen) {tag:measured}
No script, font or request; every chart has a table view and a text alternative.
+++
### A chart or maths library
Rejected: a runtime dependency for a few static figures.
+++
### Raster plots
Rejected: no text alternative, blurry on phones.
:::

**Cost if wrong:** a new kind of chart needs code. Status is always a word, never colour alone. [D46](/docs/decision-log/#D46), [D53](/docs/decision-log/#D53), [D23](/docs/decision-log/#D23)

## 14. Content that survives a rewrite {#stack}

::figure serving | Serving: the browser, the Koa on Bun front end that proxies to the Python planner server, the forecast service and GitHub Pages. | The problem: the website was rewritten on Bun, Svelte and Koa; the Python code was not.

**Choice:** markdown directives, JSON data and standalone SVG files that moved unchanged; Koa fronts the Python service instead of replacing it. **Cost if wrong:** two languages in one repository, and the planner and the lab's Python mode need a Python host that GitHub Pages does not provide. {tag:measured} [D44](/docs/decision-log/#D44), [D45](/docs/decision-log/#D45)

:::callout claim
- These are the reasons we had; several rest on simulations or on one 13-day block, and each card says which.
- The cards are a curated view; the [engineering journal](/docs/decision-log/) has every entry.
:::
