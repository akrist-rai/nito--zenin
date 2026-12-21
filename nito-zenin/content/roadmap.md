---
title: Roadmap: built, next, not claimed
date: Dec 22, 2026
group: Why
order: 17
status: {tag:not-built}
decisions: D26, D28, D38, D45, D49, D50
---

::tldr What exists today is a simulated allocator, a simulated detector, forecasting models measured on Los Angeles data, a collector of real Indian bus speeds and a trip planner. What comes next is fixing the evaluation, filling the night hours of data, and testing the claims that are still unproven. Nothing is connected to a ride or map app, and that is not on the near-term list. Status of each item is in words beside it.

:::metrics
2 | of the design's moving parts exist in code: the allocator and the detector | simulated | /docs/program-map/ | = neither in a real deployment
3 | scheduled cloud collector runs, 21 December | measured | /docs/how-we-collect-city-data/#collectors | - far below 40 a day
0 | real riders, pilots or app integrations | not-built | #not-claimed |
:::

## Built {#built}

:::matrix What runs today
| Part | Status | Where |
|---|---|---|
| Marginal-cost allocator | simulated | the Route lab and the allocation endpoint |
| CUSUM sudden-dodge detector | simulated | in the code and compared in simulation; the Route lab still uses the old rule |
| Splitting helpers (seeded per-rider draw, damping, share floor, herding index) | simulated | written and tested; not called by the allocator endpoint |
| Forecasters (ST-Mamba, MLP with risk head) | measured | research checkpoints on Los Angeles data; the public forecast service uses a synthetic-data model |
| Indian bus-speed collector | measured | local collector running again since 00:18 IST on 22 December; the cloud schedule fired 3 times on 21 December |
| Trip planner | measured | real observed bus speeds for covered stop pairs |
| This guide | measured | static pages, every number pinned to its source |
:::

## Next {#next}

:::steps In order
Fair benchmark | One replay reporting savings against both baselines, over a range of rider temperatures and adoption levels. | not-built
Night data | Confirm the cloud schedule fires, or switch trigger, so 00:00 to 06:00 IST gets pairs. | not-built
72 pairs per city | Then the adaptive Indian forecasters may run and be scored against the typical day. | not-built
Signal-timing test | A simulator with known plans where the model never sees the waits. | not-built
Sealed test block | One frozen run on the held-out METR-LA block. | not-built
Detector in the lab | Replace the old rule in the Route lab replay. | not-built
:::

## Not claimed {#not-claimed}

:::compare
### Not claimed now
- Any reduction in real city traffic.
- That the model learns signal timing on its own.
- Any integration with Ola, Uber, Rapido or Google Maps.
- That a learned chooser between models helps.
- Any size for the multi-app herding penalty.
+++
### What would change that
- A randomised holdout in a real pilot, with consent.
- The simulator test above, then one real junction.
- A partner willing to share aggregate counts, and legal advice first.
- A chooser that beats a fixed blend on two datasets.
- A calibrated simulator with real rider behaviour.
:::

:::callout claim
- This roadmap is an order of work, not a schedule or a promise of results.
- Every "next" item may end with a negative result; that will be logged in the [decision log](/docs/decision-log/).
:::
