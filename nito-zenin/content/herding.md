---
title: Herding and the bottleneck problem
date: Dec 21, 2026
group: The idea and the evidence
order: 11
status: {tag:simulated} {tag:assumed} {tag:not-built}
decisions: D09, D26, D43, D49
---

::tldr Sending everyone to the least busy node just moves the jam there. One central allocator avoids that by splitting riders. Several apps that each optimise their own riders without seeing the others do not: in a two-road toy, 8 blind apps put all 100 trips on the fast road. A shared record of who was sent where brought them back to within 0.19% of the central split. All of it is a {tag:simulated} toy with {tag:assumed} parameters; the shared record is {tag:not-built}.

:::metrics
100 of 100 | trips on the fast road with 8 blind apps (central: 33) | simulated | #toy | - the whole herd
201.78% | extra network seconds, 8 blind apps against central | simulated | #toy | - toy-specific: do not quote as a size
0.19% | extra with an ideal shared ledger, 8 apps | simulated | #toy | + interval 0.03 to 0.35
0.986 to 0.004 | a route classifier's ROC area offline, then after 80% of riders follow it | simulated | /docs/why-not-one-model/ | - advice changes the outcome it predicts
:::

## The trap {#trap}

::figure bottleneck | Three rows with a start, junctions N1 and N2, and an end. Doing nothing sends every car through N1, which jams. Telling everyone to avoid N1 sends every car through N2, which jams instead. Splitting keeps both under capacity. | Over-optimising moves the jam. Drawn by hand, not data.

:::compare Three ways to give advice
### Central allocator {tag:simulated}
One optimiser sees every trip and assigns each to the route where it adds the least delay for everyone. Exists in the code and the Route lab.
+++
### Blind apps {tag:simulated}
Each app runs the same optimiser on its own riders only. Every app makes the same locally sensible choice, and together they overload the fast road.
+++
### Shared ledger {tag:not-built}
Apps take turns; each sees how many riders the earlier apps sent where, then splits its own riders by a seeded draw. A proposal, tested only as an ideal in the toy.
:::

## The toy {#toy}

:::steps How the toy was set up (fixed before any result was seen)
Two roads | fast: 600 s free flow, capacity 30; slow: 780 s, capacity 70 | assumed
One batch | 100 trips, split evenly over k = 1, 2, 4 or 8 apps | assumed
Same optimiser | the repository's own allocator and travel-time curve for every mode | simulated
40 seeds | gap to central as a paired percentage, mean ± 1.96 standard errors | simulated
:::

::chart herding-fast-trips | The central allocator always sends 33 of 100 trips to the fast road; blind apps send more as there are more of them.

::chart herding-blind | Blind apps have no randomness here, so these gaps have no sampling error; they are a property of the toy, and on a second toy they were +3.04%, +47.28% and +47.28%.

::chart herding-shared | Only the ledger has seed variance. One to four apps are indistinguishable from each other.

## What the toy assumes {#assumptions}

:::matrix Assumptions, and what would break them
| Assumption | Status | In reality |
|---|---|---|
| The ledger is instant, complete and noise-free | assumed | apps would report late, partly, or not at all |
| Every rider follows the advice | assumed | adoption is partial and unmeasured |
| Two roads, one batch, no background traffic noise | assumed | a city has many paths and continuous demand |
| The +11% an earlier report gave for 8 apps | unproven | a different toy, not in this repository; the re-run did not reproduce it |
| A multi-app protocol exists | not-built | proposed in the architecture only |
:::

## Why a classifier cannot split {#classifier}

A model that answers "is route A faster?" gives identical answers to identical requests, so everyone who asks gets the same route: a herd. In report 13's toy, a classifier that scored 0.986 on ROC area offline fell to 0.11 at 50% adoption and 0.004 at 80%, because its advice moved the outcome it predicted. The [essay](/docs/why-not-one-model/) walks through it with the real splitting code.

:::callout claim
- We do not claim any size for the multi-app penalty. The direction held on two toys; the sizes (+1.44% to +201.78%) depend on the detour rule, the travel-time curve and the demand.
- We do not claim a shared ledger works. The toy's ledger is ideal; no protocol exists and no app takes part.
- We do not claim moving riders helps every rider. A better total can leave some riders worse off, so a real design needs a cap on any one rider's extra time.
:::
