---
title: Nito Zenin: what has been shown, and what has not
date: Dec 21, 2026
description: Nito Zenin asks whether ride and navigation apps that coordinate their route advice could reduce city traffic. Here we say plainly what is measured, what is only simulated, and what is not built. Start with [what we found](/docs/findings/) or go straight to the [evidence table](/docs/evidence/).
group: Start here
order: 0
---

## The short version

- Coordinating routes cuts total travel time by **9.09%** in a simulation, against riders who all take the single fastest route. {tag:simulated}
- Against riders who choose a route with a bit of randomness, the saving depends on how sharply they react to travel time, which nobody has measured. At the 30 second setting we assumed it is **0.18%** (35 of 40 runs), in a flat region where the two are essentially tied; it is large (3% to 5%) only if riders react very sharply. {tag:simulated} {tag:assumed} [The sweep is in what we found.](/docs/findings/)
- Nobody has shown that the model learns traffic-signal timing from rider behaviour. The code that does it is a supervised fit on synthetic data. {tag:unproven}
- A sequential detector for sudden route avoidance beats the old rule in a binomial simulation (it missed 0% of drops against 34.5% for the old rule at 20 choices per window), but it has not met real riders. {tag:simulated}
- On real Los Angeles traffic, ST-Mamba is the best single forecaster (2.816 mph error against 3.850 for persistence), but one 13-day window and one training run support that, and a learned "model chooser" adds almost nothing. {tag:measured}
- No app (Ola, Uber, Rapido, Google Maps) is connected. There is no field evidence of any city-wide effect. {tag:not-built}
- The Indian bus-speed data are real, but thin: after about four days of collecting, each of five cities has 15 to 19 usable hourly pairs against the 72 needed to train the adaptive forecasting models. {tag:measured}

Every number on this site has its scope next to it: whether it is simulated or real, which data, how many runs, which assumption. If you find one without, that is a bug in the site.

## What this project is

Two things share one repository.

1. **A coordination experiment.** If many drivers get route advice from different apps, they can all be sent to the same "best" road and jam it. A coordinator that knows how many people are going where could spread them out. We built a small allocator and a synthetic test network, and we are measuring honestly how much that helps.
2. **A bus-corridor trip planner.** It reads saved, real bus speeds for five Indian cities, finds routes between bus stops and shows how the time changes through the day. It is useful by itself and does not depend on the experiment.

::diagram city-vs-link

## What you can do on this website

This site is documentation. It is a static page set: it has no map, no planner and no data. The [planner and the Route lab]({{planner}}) are separate programs that run on your own computer from the repository, so those links only work if you have started them. The [Route lab guide](/docs/route-lab/) describes what the lab shows and gives its numbers, so you can read it without running anything.

## Where to start

- **If you like to read one idea at a time**, start with the [essays](/docs/essays/): each opens with a summary, shows a drawn picture and the real record or code, and ends with what we are not claiming.
- **If you are an engineer**, read [what we found](/docs/findings/), then the [evidence table](/docs/evidence/), the [forecasting evidence](/docs/forecasting-evidence/), the [detector comparison](/docs/detector/) and the [proposed architecture](/docs/architecture/), which is a design and not built.
- **If you work on city transport**, read [what we found](/docs/findings/) first, then [data status](/docs/data-status/) to see what real data exist, and [export and privacy](/docs/privacy/).
- **If you are a student**, read the [glossary](/docs/glossary/), then the [Route lab](/docs/route-lab/): the herding problem is the interesting part.
- **If you want to use the planner**, start with [planning your first trip](/docs/trip-planner/).

## Every page

**Start here**

- [What we found](/docs/findings/): the review verdict in plain language.
- [Evidence](/docs/evidence/): every claim with its status, number and scope.

**Essays**

- [Essays: the reasoning behind the numbers](/docs/essays/): the four essays below, in one place.
- [Why not let one model pick the route?](/docs/why-not-one-model/): a classifier herds; an allocator splits.
- [Why the first number was too good](/docs/why-the-first-number-was-too-good/): 9.09%, 0.18% and a table across rider sensitivity.
- [Catching the sudden dodge](/docs/catching-the-sudden-dodge/): a running tally against a threshold, in simulation.
- [How we collect city data](/docs/how-we-collect-city-data/): a feed with no history, and the real counts.

**The idea and the evidence**

- [Route lab](/docs/route-lab/): the coordination simulation, against two baselines.
- [Catching sudden avoidance](/docs/detector/): the new detector against the old rule, in simulation.
- [Forecasting evidence](/docs/forecasting-evidence/): what was measured on real Los Angeles traffic, with plots.
- [Data status](/docs/data-status/): how much real Indian data we have, per city, with a date.
- [Proposed architecture](/docs/architecture/): the design we would build next. Not built.
- [Decision log](/docs/decision-log/): every decision, when, why and what it costs if wrong.

**Using the planner**

- [Planning your first trip](/docs/trip-planner/): pick two stops, or tap two points on the map.
- [Comparing routes](/docs/routes/): time, distance and petrol cost across departure hours.
- [Reading the traffic map](/docs/explorer/): what the colours and the street details are telling us.
- [Signals and bumps](/docs/signals/): the junction and speed-hump layers, and why they are hints.
- [Understanding forecasts](/docs/forecasts/): typical speed, the next hour, and what is not yet running.

**Help**

- [Export and privacy](/docs/privacy/): where coordinates go, and the design intent for rider data.
- [Troubleshooting](/docs/errors/): missing stops, broken connections and old readings.
- [Glossary](/docs/glossary/): each term defined once.

## How to read the status labels

- {tag:measured} was measured on real data.
- {tag:simulated} was produced by a simulation we wrote.
- {tag:assumed} is an input we chose, not something measured.
- {tag:unproven} is claimed or hoped for, with no valid test yet.
- {tag:not-built} does not exist.

The words carry the meaning. The outlines only make them easier to spot.
