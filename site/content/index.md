---
title: Nito Zenin: what has been shown, and what has not
date: Dec 21, 2026
group: Start here
order: 0
---

::tldr Nito Zenin is about ride services like Ola, Uber and Rapido and maps like Google Maps: these are examples of the apps the idea is for, and none of them is connected {tag:not-built}. We nudge riders so that the overall traffic of the city drops, like a butterfly effect: a small change for a few riders spreads to everyone behind them {tag:simulated}. The model has, in a way, reverse-engineered the city: the goal is that it picks up patterns nobody trained it on or told it about, such as when the signals turn green and red {tag:unproven}, so that when suddenly everyone avoids path B, it notices {tag:simulated}. Usual methods are slow to spot that; our detector caught every simulated drop that our older rule missed a third of, in simulation and not yet in production {tag:simulated}. There is also a bottleneck problem: choosing which node to send riders through to avoid congestion, without over-optimising so that everyone piles onto that node and jams it. We use AI for this: an allocator that splits riders instead of sending them all one way {tag:simulated}. [What we found](/docs/findings/) says how much of this is shown.

:::metrics | The headline numbers, each with its status
9.09% | less travel time than everyone taking the fastest route (a herd) | simulated | /docs/findings/#baseline | + better in 40 of 40 runs
0.18% | less than riders who choose with a little randomness, at an assumed 30 s | simulated | /docs/scoreboard/#sensitivity | = essentially tied from 30 s to 300 s
0% | of sudden route drops missed by the new detector (old rule: 34.5%) | simulated | /docs/detector/ | + 20 choices per window
2.53 mph | forecast error of ST-Mamba at +15 min on real Los Angeles sensors | measured | /docs/model-ladder/ | + best single model
16 to 20 | usable hourly pairs per Indian city, of 72 needed | measured | /docs/data-status/ | - no night pairs yet
0 | apps connected; no rider has received advice | not-built | /docs/roadmap/ |
:::

## The idea in one picture {#picture}

::figure big-picture | The idea as a chain: the city feeds riders, riders use apps they already have (examples, none connected), the apps would tell a coordinator how many riders go where, and the coordinator runs an allocator that splits riders and a detector that notices sudden avoidance; advice flows back to the riders. | The owner's idea, drawn. Dashed boxes are not connected. The full story is on [the big picture](/docs/big-picture/).

## What each claim rests on {#status}

:::matrix Every part of the idea and the strongest evidence it has today
| Part of the idea | Status | In one line |
|---|---|---|
| Nudging riders cuts city traffic | simulated | 9.09% against a herd; against softmax riders the two are essentially tied at 30 s and above |
| The butterfly effect (small nudge, wide effect) | simulated | only inside one small synthetic network |
| Learning signal timing without being told | unproven | the code fits labelled waits on synthetic data; no test shows unsupervised learning |
| Noticing "everyone suddenly avoids path B" | simulated | new detector missed 0% of drops, old rule 34.5% (binomial simulation) |
| Choosing a node without piling everyone onto it | simulated | the allocator splits; several blind apps still herd in a toy |
| Forecasting traffic with ST-Mamba | measured | best single model on METR-LA, one 13-day window |
| "XGBoost chooses between models" | measured: no | a time-of-day rule does as well; a perfect chooser gains 1.5 to 3% |
| Ola, Uber, Rapido or Google Maps integration | not-built | no link, no partnership, no pilot |
:::

## Where to go next {#next}

:::steps Pick a path
Big picture | The idea drawn as a chain, with the butterfly effect and the bottleneck. [Open](/docs/big-picture/)
Scoreboard | Every headline metric with its status and interval. [Open](/docs/scoreboard/)
Findings | The review verdict and the sensitivity sweep. [Open](/docs/findings/)
Evidence | One row per claim, with source. [Open](/docs/evidence/)
Roadmap | Built, next, and not claimed. [Open](/docs/roadmap/)
:::

## Every page {#pages}

:::compare
### Start here
- [The big picture](/docs/big-picture/): the idea, drawn.
- [Scoreboard](/docs/scoreboard/): every number, one place.
- [What we found](/docs/findings/): the verdict.
- [Evidence](/docs/evidence/): the claims ledger.

**Essays**

- [Essays hub](/docs/essays/)
- [Why not let one model pick the route?](/docs/why-not-one-model/)
- [Why the first number was too good](/docs/why-the-first-number-was-too-good/)
- [Catching the sudden dodge](/docs/catching-the-sudden-dodge/)
- [How we collect city data](/docs/how-we-collect-city-data/)
+++
### The idea and the evidence
- [Route lab](/docs/route-lab/): the coordination simulation.
- [Herding and the bottleneck problem](/docs/herding/): blind, shared, central.
- [Catching sudden avoidance](/docs/detector/): the detector comparison.
- [Model ladder](/docs/model-ladder/): which model for which job.
- [Forecasting evidence](/docs/forecasting-evidence/): the plots.
- [Data status](/docs/data-status/): real Indian data, per city.
- [Proposed architecture](/docs/architecture/): not built.
- [Roadmap](/docs/roadmap/): built, next, not claimed.
- [Decision log](/docs/decision-log/): every decision.
+++
### Using the planner, and help
- [Planning your first trip](/docs/trip-planner/)
- [Comparing routes](/docs/routes/)
- [Reading the traffic map](/docs/explorer/)
- [Signals and bumps](/docs/signals/)
- [Understanding forecasts](/docs/forecasts/)
- [Export and privacy](/docs/privacy/)
- [Troubleshooting](/docs/errors/)
- [Glossary](/docs/glossary/)
:::

This site is documentation only: the [planner and the Route lab]({{planner}}) run on your own computer from the repository, so those links work only after you start them.

## How to read the status labels {#labels}

:::matrix The five labels, strongest evidence first
| Label | Means |
|---|---|
| measured | measured on real data |
| simulated | produced by a simulation we wrote: how a method behaves, not how a city behaves |
| assumed | an input we chose, not something measured |
| unproven | claimed or hoped for, with no valid test yet |
| not-built | does not exist |
:::

The words carry the meaning; the colours only make them easier to spot. Every number on this site has its scope beside it. One without is a bug.
