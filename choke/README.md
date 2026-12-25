# Choke Guard: less jam at the junctions where a city chokes

> **Superseded on 25 December 2026** by [green/](../green/README.md). In a harder simulated world this controller lost to a plain actuated signal. The fitting code here is still used.

**Question.** Can smarter signals shorten the time a choke point is jammed, and stay safe when something breaks?

**Not in scope.** Forecasting speeds. Speed is never a target or a score here.

Written 24 December 2026, before anything was scored.

## What "jammed" means

Bengaluru Traffic Police log every congested place every 15 minutes. We use their yardstick:

> A junction is **jammed** at a check when the queue on any approach is 250 m or longer.

Their shortest typical queue is 252 m, so 250 m is about where their log starts. The main score is **jam time**: the share of
15-minute checks, 06:00 to 23:00 on weekdays, that find a jam. We also report queue length, waiting (vehicle-hours),
vehicles through, and the longest red.

## What is real and what is not

| Part | Source | Tag |
|---|---|---|
| Hour-by-hour jam share, typical queue | Bengaluru Traffic Police log, 5,752 checks, 1 Aug to 7 Oct 2026, via reclaim.city | measured |
| Phases, greens, cycle by time of day | Bengaluru Traffic Police plans, via OpenCity and thetraffic.in. Almost all date from **2010** | published, old |
| Lanes, roads, signals | OpenStreetMap | mapped |
| Vehicles on each approach | set so that the police plan reproduces the measured jam share | fitted |
| How badly the old greens fit today's traffic | spread of 10%. Surveys at Raghuvanahalli, Kathipara and Panagal Park suggest 34 to 40%, the street test of Dixit et al. suggests 0 to 10%. We take the careful end and also report 0, 20 and 35% | assumed |
| Drivers avoid long queues | from 200 m on, all of them at 800 m | assumed |
| Flow at green: 525 PCU per hour per metre of width | Indian Roads Congress | standard |
| Everything a controller achieves | our simulator | **simulated** |

## Who competes

1. **Police plan**: the published plan. 2. **Retimed plan**: Webster's method, redone every hour from the daily pattern.
3. **Actuated**: extends a green while a queue remains. 4. **Delay-proportional**: tested on real streets by Dixit et al. 2020.
5. **Max pressure**: the standard in research. 6. **Choke Guard**: ours.

Tunable competitors get the same number of tuning tries as ours.

## Rules

1. Tune on the **practice** junctions only. The **exam** junctions are never used to choose anything.
2. Every controller sees the same traffic, second by second.
3. Choices are locked in `output/choke/frozen.json`. The exam runs once.
4. Ranges are 95% intervals over junctions, not over seconds.
5. A claim that fails is reported as failed.

## Claims

| # | Claim | How it is judged on the exam junctions |
|---|---|---|
| 1 | The simulator is believable | simulated queue while jammed, under the police plan, is within 30% of the police figure at two thirds of the junctions. The police queue was never used for fitting |
| 2 | It agrees with a real street test | the delay-proportional controller's cut on the best approach, median over junctions, lies in the 12 to 30% that Dixit et al. measured on streets |
| 3 | Choke Guard cuts jam time by at least 20% against the police plan | the whole 95% range is above 20% |
| 4 | Choke Guard beats every other controller on jam time | the 95% range of the lead over the best rival excludes zero |
| 5 | The fallback works | for each of six failures lasting 12 hours, the average jam time is at most 2 points above the police plan |
| 6 | It is fair | no approach ever waits longer than 240 s for green, failures included |
| 7 | Signals alone cannot clear the worst junctions | at the three most jammed junctions, at least a quarter of the jam time remains |

## What practice changed (24 December, before the exam)

- A bug: roads that stay green through two phases were cleared in neither.
- Green can now end early or go on for up to 12 s at a time. Fixing it at the start wasted time.
- The spread of the traffic went from 20% to 10%, because the street-tested controller did better in the simulator than on real streets.
- The stored plan must beat the police plan on past days, or the police plan stays in the box.
- In practice Choke Guard and a well-tuned actuated signal tie when nothing is broken, so claim 4 may well fail.

## Results (exam taken once, 24 December 2026, simulated)

25 junctions the controller had never seen. Ranges are 95% intervals over junctions.

| Controller | Jam time | Cut against the police plan | Longest red | Waiting, vehicle-hours a day |
|---|---:|---:|---:|---:|
| Police plan (2010) | 40.3% | | 215 s | 2,486 |
| Retimed plan | 29.9% | 26% [19, 32] | 236 s | 2,145 |
| Actuated, tuned | 15.3% | 62% [53, 71] | 516 s | 1,459 |
| Delay-proportional | 48.1% | -19% [-32, -9] | 553 s | 2,763 |
| Max pressure | 26.4% | 34% [22, 47] | 283 s | 2,107 |
| **Choke Guard** | **15.4%** | **62% [53, 71]** | **230 s** | 1,567 |

| Claim | Found | Verdict |
|---|---|---|
| 1 Believable queues | 25 of 25 within 30%, but correlation between junctions only 0.14 | Held |
| 2 Agrees with the street test | best approach -36%, streets 12 to 30% | **Failed**: the simulator is kinder than real streets |
| 3 At least 20% less jam time | 62% [53, 71] | Held |
| 4 Beats every other controller | -0.1 points [-1.3, 1.4] against Actuated | **Failed**: a tie |
| 5 Fallback works | worst failure still 12.4 points better than the police plan | Held |
| 6 Fair | longest red 235 s, failures included | Held |
| 7 Signals alone are not enough | 56% of the jam time stays at the three worst junctions | Held |

Jam time when a part fails for 12 hours:

| Failure | Police plan | Actuated | Choke Guard | Without fallback |
|---|---:|---:|---:|---:|
| One camera dark | 38.4% | 71.2% | 23.5% | 70.7% |
| One camera stuck on full | 38.4% | 19.0% | 25.1% | 64.8% |
| All cameras dark | 38.4% | 71.9% | 26.0% | 71.7% |
| Computer crash | 38.4% | not affected | 25.8% | 39.0% |

Know before you quote this:

- Say "simulated" every time. Expect less on real streets.
- With one bad camera, 3 of 25 junctions did worse than the police plan.
- The daily pattern does not speed anything up while the cameras work (15.6% without it, 15.5% with it). It carries the fallback.
- The street-tested method does worse than the police plan here unless the old greens fit the traffic badly.
- 10% fewer cars take Choke Guard from 14.6% to 4.2%.

The study page with named junctions is private and not in this repository.
