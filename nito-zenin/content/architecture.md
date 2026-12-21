---
title: Proposed architecture
date: Dec 21, 2026
description: The design we would build next, drawn as a diagram. It is a proposal. The archive, the forecaster bank and the allocator exist today. The shared ledger, the sequential detector, the randomised holdout and the tiered gate do not.
group: The idea and the evidence
order: 12
status: {tag:not-built}
decisions: D26, D35
---

:::aside
**Proposed design, not built.** This page shows where the review's recommendations lead. Do not read it as a description of what runs today.
:::

## The diagram

::frame /architecture/target-architecture.html?embed=1&theme=light | Proposed target architecture of Nito Zenin (interactive diagram)

The diagram is interactive: you can search nodes, trace a path between two boxes and change the theme. If it does not display in your browser, use the "Open full page" link under it.

## What exists and what does not

| Part | What it is | Status |
|---|---|---|
| Bus-speed feed | A public feed that refreshes every 10 minutes. | {tag:measured} exists |
| Snapshot archive | One saved JSON file per city and update. | exists, thin: see [data status](/docs/data-status/) |
| Collector | Takes the readings. The fix for sleeping laptops (wall-clock scheduling, retries) is merged. A cloud collector exists, proven only by manual runs. See [how we collect city data](/docs/how-we-collect-city-data/). | partly built |
| Forecaster bank | Typical-day profile, a small shrinkage model, trees, a graph model, with gates. | exists, locked for India until 72 pairs |
| Coverage report | Counts pairs by part of the day. It reports only and does not yet block anything. | partly built |
| Allocator | Greedy assignment by marginal cost within one call. | exists |
| Share detector | A fixed threshold exists in the lab. A sequential (CUSUM) detector with a false-alarm rate set by threshold is written, tested and compared in simulation; the lab does not use it. See the [detector page](/docs/detector/). | partly built, not in the lab |
| Shared load ledger | One record of expected load per route that all apps read, so they do not double-book. | {tag:not-built} |
| Ride and navigation apps | Opt-in advice. No live link exists. | {tag:not-built} |
| Randomised holdout log | A fraction of riders left uncoordinated so the effect can be measured. | {tag:not-built} |
| North-star benchmark | Paired replay with fair baselines. The softmax baseline is in, and its temperature has been swept (simulated; the saving is tied with softmax riders at 30 s to 300 s and large only at 5 to 10 s; code in `experiments/`). Adoption sweeps and any calibration of rider behaviour on real data are not. | partly built |
| Static planner and lab | Run in the browser with no server, so no sleeping backend. | {tag:not-built} |

## The flagship design: what replaces "XGBoost chooses the route"

::figure layered-stack | A stack of layers. From the top: safety and evaluation, proposed; splitter, the allocator, which is built; routes and ETA correction, proposed; combiner, proposed; at the bottom, forecasters and a risk head, both proposed. Only the allocator exists. | The proposed design in one picture. Only the allocator exists. The reasoning is in [an essay](/docs/why-not-one-model/).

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

On a toy seven-link network, 8 apps that each optimised their own riders alone used 6,747 vehicle-minutes. When the same apps drew riders at random from a shared record of expected load, the total was 6,092. One central allocator used 6,065. {tag:simulated} It is a toy: it shows the failure mode, not how large it would be in a city.

## What would change this design

The first thing to settle is the product question the review left to the owner: is the product **one coordinator** (a venue, an employer, a city, where the existing allocator is the right design) or **competing apps** (the original framing, where the shared ledger is the research problem)? Event exits, closure planning and staggered departures are all one-coordinator settings.

See also the [decision log](/docs/decision-log/) and [evidence](/docs/evidence/).
