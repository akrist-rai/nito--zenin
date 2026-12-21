---
title: Understanding forecasts
date: Dec 21, 2026
group: Using the planner
order: 23
---

::tldr What does the planner's "next hour" actually rest on today? For Indian cities, mostly the typical day. A learned model is locked until a city has 72 hourly pairs, and none has. Here is what is running, what is locked, and what the real-data tests on Los Angeles show.

:::metrics
16 to 20 | usable hourly pairs per Indian city | measured | /docs/data-status/ | - of 72 needed
72 | pairs before a learned model may override the profile | measured | #what-is-locked |
2.816 mph | ST-Mamba error on real Los Angeles sensors | measured | /docs/model-ladder/ | + not India
:::

:::steps What the next hour rests on, by pairs collected
Fewer than 24 | The next clock hour's typical profile. All five cities are here. | measured
24 to 71 | Profile, last observation, or a tree model correcting the profile. | not-built
72 or more | Graph models and a per-link selector join the comparison. | not-built
:::

## What is running today

For every Indian city the planner currently relies on two things.

1. **The hourly profile.** The typical speed of each link at each clock hour: a median over the days collected so far. It is easy to explain, and it is what we fall back on whenever evidence is short. {tag:measured} The archive covers five days, so "typical" currently means five days, not a full week. A Tuesday and a Sunday are not yet separated.
2. **The last observation.** The latest speed carried forward. It is a good bet while a disruption lasts.

The profile cannot know that today is a rainy Friday, or that a junction is already backed up. That is the reason to want a learned model, and it is the reason the rest of this page exists.

## What is locked

The project contains a bank of learned forecasters: a small model that shrinks each link towards its typical value, decision trees, a multilayer perceptron (MLP, a small neural network), a graph network that can see slowdowns upstream, and a spatial state-space model called Mamba. A per-link **selector** would choose among them and the simple guesses.

None of these is allowed to override the profile for an Indian city yet. A city must first have **72 usable hourly pairs**. Today each of the five has 16 to 20, and none has a pair in the hours from midnight to 6 a.m. See [data status](/docs/data-status/).

| Usable hourly pairs | What the city can use |
|---|---|
| Fewer than 24 | The next clock hour's profile where the link has enough data. **All five cities are here.** |
| 24 to 71 | The profile, the latest observation, or a tree model that corrects the profile |
| 72 or more | A broader comparison including graph models and a per-link selector |

These are entry thresholds. A city can keep the profile at any stage. If a link's length changes between snapshots, that pair cannot tell us how well the earlier estimate worked for that link.

A **pair** connects one snapshot to another whose source time is 60 to 80 minutes later. At least an hour must also pass between the first collection and the later source time. Saving the same reading twice cannot create another pair.

## What the real-data tests show

The one place where learned forecasters have been tested on real traffic is METR-LA: 207 road sensors in Los Angeles in 2012, which is not India and not buses.

- ST-Mamba reached a **validation error of 2.816 mph**, against 3.850 mph for "the speed stays what it is now". {tag:measured} It is one training run, scored on one 13-day validation window. The final test block has not been opened.
- A selector that chooses between forecasters can gain at most about **1.5 to 3%** of the error even with a perfect oracle, and the learned selector never beat always using ST-Mamba. {tag:measured} It is mostly a clock: time of day alone does as well as 13 features. Its value is saving compute, not accuracy.
- The full results, with caveats and plots, are on the [forecasting evidence page](/docs/forecasting-evidence/).
- A boosted-tree model on 12 recent lags is already a strong control for slow-speed alerts. Slow-speed alerts and jam-onset alerts are separate problems: the first is easy (ROC area 0.97 to 0.99), the second is hard because onsets are rare.

The public forecast service serves a model trained on synthetic data, not on either of these datasets. This means no real-data model is deployed. {tag:not-built}

## How a forecast is checked

A model with the lowest overall error can still miss the hours people care about, so ordinary hours and unusual ones are scored separately. The hourly experiments run on a separate archive, because we cannot grade a model on the same days it learned from.[^1]

[^1]: Errors on the Los Angeles data and on the Indian bus data are different tasks, so the two sets of numbers cannot be compared directly.

In the explorer, **Last comparison** reports the mean absolute difference between previously issued speeds and later readings for matching links. If two estimates miss by 2 and 6 km/h, the average error is 4 km/h, even if one was too fast and the other too slow. Always check the number of matched links.

When you read a forecast on the map, check which source produced it. [The traffic map page](/docs/explorer/) shows where.

## Why probabilities can be missing

The next-hour speed and the chance of an unusual event are separate estimates. An event requires a change from the typical speed of at least 25% and at least 3 km/h in the same direction. The probability model has to improve on historical frequencies on later observations, both overall and separately for unusually slow and fast travel.

A missing probability means there is no validated estimate for that link. A zero is a numerical estimate. The distinction also matters when you [export a route](/docs/privacy/).

## What we do not know

- Whether a learned model beats the provider's typical profile on Indian buses at all hours of the day. A small test on the first windows says yes by 7 to 16% in the covered hours, but those hours exclude 01:00 to 10:00. {tag:unproven}
- Whether forecasts help routing. In the project's earlier simulations, even a perfect forecast did not beat simply reacting to current load.
