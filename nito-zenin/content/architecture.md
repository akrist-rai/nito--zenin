---
title: Proposed architecture
date: Dec 21, 2026
description: The design we would build next, drawn as a diagram. It is a proposal. The archive, the forecaster bank and the allocator exist today. The shared ledger, the sequential detector, the randomised holdout and the tiered gate do not.
group: The idea and the evidence
order: 5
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
| Collector | Takes the readings. The fix for sleeping laptops is on a review branch. | partly built |
| Forecaster bank | Typical-day profile, a small shrinkage model, trees, a graph model, with gates. | exists, locked for India until 72 pairs |
| Coverage report | Counts pairs by part of the day. It reports only and does not yet block anything. | partly built |
| Allocator | Greedy assignment by marginal cost within one call. | exists |
| Share detector | A fixed threshold exists. A sequential (CUSUM) detector with a stated false-alarm rate is proposed. | partly built, being evaluated |
| Shared load ledger | One record of expected load per route that all apps read, so they do not double-book. | {tag:not-built} |
| Ride and navigation apps | Opt-in advice. No live link exists. | {tag:not-built} |
| Randomised holdout log | A fraction of riders left uncoordinated so the effect can be measured. | {tag:not-built} |
| North-star benchmark | Paired replay with fair baselines. The softmax baseline is in. Adoption and rider-behaviour sweeps are not. | partly built |
| Static planner and lab | Run in the browser with no server, so no sleeping backend. | {tag:not-built} |

## Why a shared ledger

On a toy seven-link network, 8 apps that each optimised their own riders alone used 6,747 vehicle-minutes. When the same apps drew riders at random from a shared record of expected load, the total was 6,092. One central allocator used 6,065. {tag:simulated} It is a toy: it shows the failure mode, not how large it would be in a city.

## What would change this design

The first thing to settle is the product question the review left to the owner: is the product **one coordinator** (a venue, an employer, a city, where the existing allocator is the right design) or **competing apps** (the original framing, where the shared ledger is the research problem)? Event exits, closure planning and staggered departures are all one-coordinator settings.

See also the [decision log](/docs/decision-log/) and [evidence](/docs/evidence/).
