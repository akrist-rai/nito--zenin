---
title: The big picture
date: Dec 21, 2026
group: Start here
order: 1
status: {tag:simulated} {tag:unproven} {tag:not-built}
decisions: D09, D11, D26, D48, D49
---

::tldr The idea is a chain: a city full of riders, the apps they already use, a coordinator that sees how many people are heading where, an allocator that spreads them so no road jams, and a detector that notices when riders suddenly avoid a road. A small nudge upstream can change many trips downstream, the butterfly effect. Every link in the chain is drawn here with its status: the allocator and the detector exist and are {tag:simulated}; learning signal timing is {tag:unproven}; the apps are examples and are {tag:not-built} into anything.

:::metrics
0% | of sudden drops missed by the new detector, against 34.5% for the old rule | simulated | /docs/detector/ | + 20 choices per window
9.09% | saved against a herd on the fastest route | simulated | /docs/scoreboard/#coordination | + 40 of 40 runs
0.18% | saved against softmax riders at an assumed 30 s | simulated | /docs/scoreboard/#sensitivity | = a tie, not a win
0 | apps connected | not-built | /docs/roadmap/ |
:::

## The chain {#chain}

::figure big-picture | The idea as a chain of boxes: the city feeds riders; riders use ride apps and a map app (examples, none connected); the apps would send counts to a coordinator, which runs an allocator that splits riders and a detector that notices sudden avoidance; advice flows back to the riders. | Drawn by hand. Dashed boxes are not connected to anything.

:::steps What happens in one half-minute window (the Route lab's unit)
Riders ask | A group of riders, each choosing a route. In the lab, 36 opted-in trips per window. | simulated
Apps report counts | Each app would pass how many riders head where, never who. No app does this today. | not-built
Coordinator adds up | It sees the load each route will carry. | simulated
Allocator splits | Each trip goes where it adds the least delay for everyone, within a 20% detour cap. | simulated
Detector watches | If the share choosing a route drops suddenly, it raises a warning before slow speed reports arrive. | simulated
Advice goes back | Riders get a route. The next window starts from the new load. | simulated
:::

## The butterfly effect {#butterfly}

::figure butterfly | Illustration, not data: one car nudged onto a side road keeps junction J under capacity, so every car that passes J later moves faster. | One nudge, many trips. A drawing of the mechanism, not a measurement.

A junction near capacity is where a small change matters most: travel time rises steeply as load approaches capacity, so taking a few trips away saves time for everyone queued behind. That is why the allocator prices **the delay each extra trip adds for others**, not only its own travel time.

:::compare How big is the effect? It depends on what you compare with
### Against a herd {tag:simulated}
Everyone in a group takes the single fastest route, so the whole group lands on one road.

- **9.09%** fewer vehicle-minutes, better in 40 of 40 runs.
- A herd is the easy baseline: it is jammed by construction.
+++
### Against riders who choose for themselves {tag:simulated} {tag:assumed}
Each rider picks a route at random, less often the slower it is (a softmax with an assumed 30 s temperature).

- **0.18%**, better in 35 of 40 runs: essentially tied.
- Large only if riders react very sharply to travel time (5.22% at 5 s).
:::

::chart sensitivity-delay | The saving collapses from 9.09% to about zero once the baseline stops herding.

## The bottleneck problem {#bottleneck}

::figure bottleneck | Three rows with a start, junctions N1 and N2, and an end. Doing nothing sends every car through N1, which jams. Telling everyone to avoid N1 sends every car through N2, which jams instead. Splitting keeps both under capacity. | The trap in "send everyone to the less busy node": the jam moves. The allocator splits instead.

The hard part is not finding the free node. It is not over-optimising: if every app tells every rider the same thing, they all pile onto that node. One allocator that sees the whole load avoids this; several apps that each optimise alone do not.

::chart herding-fast-trips | With more blind apps, more of the 100 trips pile onto the fast road; a shared record of who was sent where keeps it near the central split. Toy network.

More on the [herding page](/docs/herding/).

## "It learns the city without being told" {#learning}

:::compare What is claimed, and what has been shown
### The claim {tag:unproven}
The model reverse-engineers the city: it learns when signals turn green and red without being trained or told, just from how riders and traffic move.
+++
### What the code does today {tag:simulated}
A supervised fit: it is given (arrival time, seconds waited) pairs on synthetic data and fits a repeating cycle. It found an 85 s cycle that sat inside its 40 to 150 s search range, and failed on 87 s and on cycles above 150 s.
:::

:::callout note | What experiment would show it
1. A traffic simulator with **known** signal plans, where the model sees only rider choices and travel times, never the waits. Score: does it recover the cycle length and phase, and does that beat a model with no signal term?
2. Then one real junction with a stopwatch, about two hours of fieldwork, against the same model.
3. The Indian bus feed cannot do it: one speed per link per hour, while a signal cycle lasts one to three minutes.
:::

## What "AI" does in this design {#ai}

:::matrix Which part is learned, which is not, and its status
| Job | Tool | Status |
|---|---|---|
| Forecast speeds | ST-Mamba and an MLP risk head | measured: on Los Angeles sensors, not India |
| Decide how many riders go where | the allocator (an optimiser, not a classifier) | simulated |
| Notice a sudden dodge | a CUSUM change detector | simulated |
| Learn signal timing unsupervised | none yet | unproven |
| Choose which forecaster to trust | an XGBoost gate | measured: no better than a clock |
:::

:::callout claim
- We do not claim any of this reduces traffic in a real city. Every coordination number comes from simulations we wrote.
- Ola, Uber, Rapido and Google Maps are examples of the apps the idea targets. There is no integration, partnership or data exchange with any of them.
- We do not claim the model learns signal timing on its own. No experiment has shown it.
- The butterfly picture is an illustration of a mechanism, not a measured effect.
:::
