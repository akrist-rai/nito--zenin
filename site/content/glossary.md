---
title: Glossary
date: Dec 21, 2026
group: Reference
order: 20
---

::tldr Each term the guide uses, defined once, in plain words. Terms are listed alphabetically.

:::matrix The status labels used on every page
| Label | Means |
|---|---|
| measured | measured on real data |
| simulated | produced by a simulation we wrote |
| assumed | an input we chose |
| unproven | claimed, with no valid test yet |
| not-built | does not exist |
:::

## Terms {#terms}

### A to C

| Term | Meaning |
|---|---|
| **Adoption** | The share of drivers who follow a coordinator's advice. Results change a lot with adoption, and the simulation here assumes that everyone in the participating group follows it. |
| **Allocator** | The part that decides how many trips go down each route. Ours assigns trips one at a time, each to the route where it adds the least total delay for everyone, within a 20% detour limit. |
| **Baseline** | What a result is compared against. A saving has no meaning without one. See [Route lab](/docs/route-lab/). |
| **Bus link** | The stretch of road between two consecutive bus stops, in one direction. All planner speeds are for links. |
| **Capacity** | How many trips a route can take before it slows sharply. In the lab the capacities are invented. In the planner's group test every link is given the same invented budget. |
| **Classifier** | A model that picks a label (here: which route is faster). Given the same inputs it gives the same label, which is why it cannot split a crowd. See [why not let one model pick the route](/docs/allocator/#classifier). |
| **CUSUM** | A cumulative-sum test: it adds up small signs of a change over time and warns when the total crosses a threshold. The threshold sets how often it cries wolf. See the [detector page](/docs/detector/). |

### D to L

| Term | Meaning |
|---|---|
| **Herding** | Many riders being sent to the same route at once, so the "best" route jams. It happens when everyone receives the same advice, or several apps each advise alone. |
| **Hourly pair** | Two saved snapshots whose source times are 60 to 80 minutes apart, with no gap. Used to check how good an hour-ahead forecast was. See [how we collect data](/docs/how-we-collect-city-data/). |
| **Hourly profile** | The typical speed of a link at each clock hour, taken as a median over the days we have. It needs several days, so for now it rests on five. |

### M to R

| Term | Meaning |
|---|---|
| **Propensity** | The chance with which a rider was given the route they were given. Logging it lets a later study tell the effect of advice from what would have happened anyway. |
| **Opt-in** | A rider who has chosen to receive coordinated advice. The design intends participation to be voluntary. |
| **MAE** | Mean absolute error: the average size of a forecast's miss, in the same unit as the speed (here miles per hour). If it misses by 2 and by 6, the MAE is 4. |
| **METR-LA** | A public set of speeds from 207 road sensors in Los Angeles in 2012. It is the real data behind the project's deep-forecaster results. It is not India. |
| **Persistence** | The forecast "the speed an hour from now equals the speed now". It is the simple method a learned model must beat. |
| **ROC area** | A score from 0.5 (a coin flip) to 1 (perfect) for how well an alert ranks the events above the non-events. It says nothing about how often the alert is right at a given threshold, which is why we also look at precision. |

### S to Z

| Term | Meaning |
|---|---|
| **Seed** | A number that fixes the random draws in a simulation, so a run can be repeated exactly. Running many seeds shows how much a result depends on luck. |
| **Selector** | A model that picks which of several forecasters to trust for a link or window. The measured gain on real data is small. See [what we found](/docs/scoreboard/). |
| **Softmax rider** | A simulated rider who picks a route at random, with the chance falling as the route gets slower. A temperature sets how sharply: at 30 seconds, a route 30 seconds slower is about 2.7 times less likely. |
| **ST-Mamba** | A deep forecasting model for sensor networks (a state-space model over space and time). Used on the Los Angeles data. Not connected to the coordination code. |
| **Support** | How many readings a link's speed rests on. A speed with low support is shaky. |
| **Synthetic** | Made up by our own code. Synthetic results tell us how a method behaves under conditions we chose. They do not describe a real city. |
| **Temperature** | See softmax rider. It is an assumed number here, not measured, and the saving of coordination over softmax riders depends on it: see the table in [what we found](/docs/scoreboard/). |
| **Tier** | A coverage score from 0 to 3 for how much of the day and week the archive covers. See [how we collect data](/docs/how-we-collect-city-data/). |
| **Typical speed** | What a link usually does at that hour. A slowdown is judged against it. |
| **Vehicle-minutes** | Total travel time added up over every vehicle: 100 vehicles each travelling 10 minutes is 1,000 vehicle-minutes. It counts what the whole network spends, not what one driver sees. |
| **Window** | A short slice of time. In the lab, a 30-second slice of departures. |
