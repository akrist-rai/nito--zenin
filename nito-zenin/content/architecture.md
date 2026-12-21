---
title: Proposed architecture
date: Dec 21, 2026
group: The idea and the evidence
order: 16
status: {tag:not-built}
decisions: D26, D35
---

::tldr The design we would build next, drawn as a stack. It is a proposal: of the moving parts only the allocator runs (in simulation), and the detector and splitting helpers exist in code without being wired in. The shared ledger, the randomised holdout and every app connection are {tag:not-built}.

:::callout warning | Proposed design, not built
This page shows where the review's recommendations lead. Do not read it as a description of what runs today.
:::

:::metrics
1 | layer of the six-layer flagship stack that exists: the splitter (allocator) | simulated | #the-flagship-design-what-replaces-xgboost-chooses-the-route | - five proposed
0 | apps, ledgers or holdouts built | not-built | #what-exists-and-what-does-not |
:::

## The diagram {#diagram}

::figure layered-stack | A stack of layers. From the top: safety and evaluation, proposed; splitter, the allocator, which is built; routes and ETA correction, proposed; combiner, proposed; at the bottom, forecasters and a risk head, both proposed. Only the allocator exists. | The proposed design in one picture. Only the allocator exists. The reasoning is in [an essay](/docs/why-not-one-model/).

::frame /architecture/target-architecture.html?embed=1&theme=light | Proposed target architecture of Nito Zenin (interactive diagram)

The interactive diagram lets you search nodes and trace a path. If it does not display, use "Open full page".

## What exists and what does not {#what-exists-and-what-does-not}

:::matrix Parts of the system, and their status today
| Part | Status | What it is |
|---|---|---|
| Bus-speed feed | measured: exists | a public feed that refreshes about every 10 minutes |
| Snapshot archive | measured: exists, thin | one saved JSON file per city and update, see [data status](/docs/data-status/) |
| Collector | measured: partly built | local collector running with the sleep fix; cloud collector proven by manual runs only |
| Forecaster bank | measured: exists, locked for India | typical-day profile, shrinkage model, trees, a graph model, gated at 72 pairs |
| Coverage report | measured: partly built | counts pairs by part of the day; reports, blocks nothing yet |
| Allocator | simulated: exists | greedy assignment by marginal cost within one call |
| Share detector | simulated: not in the lab | CUSUM written, tested and compared; the lab runs the old threshold rule, see [detector](/docs/detector/) |
| North-star benchmark | simulated: partly built | softmax baseline and its temperature sweep exist; adoption sweeps and real calibration do not |
| Shared load ledger | not-built | one record of expected load per route that all apps read |
| Ride and navigation apps | not-built | opt-in advice; no live link exists |
| Randomised holdout log | not-built | a share of riders left uncoordinated to measure the effect |
| Static planner and lab | not-built | browser-only versions with no server |
:::

## The flagship design: what replaces "XGBoost chooses the route"

The project's flagship idea was a stack in which a fast model forecasts traffic and a learned "chooser" (XGBoost) decides which model to trust and which route each rider takes. The measurements say that the part that chooses is the wrong part (report 18, using the evidence on the [forecasting page](/docs/forecasting-evidence/)):

- A model chooser is mostly a clock and gains at most about 1.5 to 3%.
- A per-request route chooser gives identical advice to identical requests, so it sends everyone the same way. A toy simulation shows an excellent offline score collapsing once riders follow it. The allocator, not a classifier, should split the traffic.

The replacement design keeps ST-Mamba as the forecaster, takes the slow-speed alert from the risk head, adds a soft combiner only if it earns its place, and leaves splitting to the allocator with randomised assignment and a shared ledger. **All of it is proposed, not built.** The only part that exists as a running component is the allocator.

| Layer | What it would do | Status |
|---|---|---|
| Data contract | One feature path for training and serving: calendar, weather, static road attributes | proposed, not built |
| Expert bank | Weekly profile, seasonal model, MLP with risk head, ST-Mamba and per-link trees, run every 5 minutes and cached | proposed, not built as a served system (the models exist as research checkpoints on Los Angeles data) |
| Combiner | Equal average, then a fixed blend, then learned soft weights. A step is adopted only if it beats the previous one by more than twice the seed spread with an interval that excludes zero, on two datasets. If a simple average captures the gain, the chooser is deleted. | proposed, not built |
| Corrections | A running residual correction, a calibrated risk and onset head, and prediction intervals reported by traffic regime | proposed, not built |
| Route layer | Candidate routes from a shortest-path search on forecast mean plus spread. A route-time correction that is monotone in assigned flow. | proposed, not built |
| Splitter | The existing marginal-cost allocator, plus damping, a minimum share per route, seeded per-rider sampling and a shared ledger | the allocator exists. Damping, share floor, seeded sampling and a herding index are written and tested in `controllers/splitting.py` but not called by the allocator endpoint or the lab. Nothing else built. |
| Safety and evaluation | Herding index, rider regret, vehicle-minutes against softmax riders, a circuit breaker, shadow mode, a randomised holdout | proposed, not built |

**What plan 19 would add** (planned, none with a real-data result yet): the splitting primitives and herding index (written and tested, not yet called by the allocator endpoint), a multi-app herding experiment (a first toy version has been run, see [why not let one model pick the route](/docs/why-not-one-model/)), a tested metrics module, and the first combiner steps on real METR-LA data. One planned item is already done in simulation: the sensitivity sweep of the softmax riders' temperature, the one assumed constant in the lab (see [what we found](/docs/findings/)). The temperature itself still has no real-data calibration.

**Not claimed:** class-wise speed and road slope as forecasting features have no evidence behind them and the Indian feed cannot supply them. Google's route-choice logic is not public and its terms bar combining it with another map.

## Why a shared ledger

::chart herding-fast-trips | In the repository's two-road toy, blind apps pile onto the fast road; a shared record keeps them near the central split. Sizes are toy-specific: see [herding](/docs/herding/). {tag:simulated}

## What would change this design

The first thing to settle is the product question the review left to the owner: is the product **one coordinator** (a venue, an employer, a city, where the existing allocator is the right design) or **competing apps** (the original framing, where the shared ledger is the research problem)? Event exits, closure planning and staggered departures are all one-coordinator settings.

See also the [decision log](/docs/decision-log/) and [evidence](/docs/evidence/).
