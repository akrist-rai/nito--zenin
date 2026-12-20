---
title: Understanding forecasts
date: Dec 20, 2026
description: How can we guess the next hour on a road we’ve only watched for a few days? In this guide, we’ll see how a typical day, the latest reading and a learned model compete, and when each one wins.
group: Traffic map
order: 6
---

## The simple guess

Start with the cheapest idea that could possibly work: tomorrow’s four o’clock looks like the last few days’ four o’clocks. That’s the **hourly profile**, the seven-day median for each link at each clock hour. It’s easy to explain, it works from the first week, and it’s what we fall back on whenever we’re short of evidence.

Its weakness is just as easy to see. A profile can’t know that today is a rainy Friday, or that a junction is already backed up.

## Competing guesses

So we let several guesses compete. Each link keeps the cheap reference, and a learned **selector** decides whether it’s worth spending more effort on that link: a local MLP, a graph network that can see slowdowns upstream, trees, or a spatial Mamba. The simple alternatives stay in the contest too, including “just repeat the latest reading”.

::diagram forecast-strip

The selector needs several days of observations and a validation check *within each city* before it’s allowed to override the profile. A quiet street will usually keep the simple answer, while a connected corridor can earn a graph model.

## How we check

A model with the lowest overall error can still miss the hours people care about, so we score ordinary hours and unusual ones separately. The hourly experiments run on a separate US archive, because we can’t grade a model on the same days it learned from.[^1]

[^1]: Errors from that archive and from the Indian bus data are different tasks, so the two sets of numbers can’t be compared directly.

When you read a forecast on the map, check which source produced it. [The traffic map page](/docs/explorer/) shows where.

## How much history is enough?

The information button shows a count of hourly pairs. A pair connects one snapshot to another whose source time is 60 to 80 minutes later. At least an hour must also pass between the first collection and the later source time. Saving the same reading twice cannot create another pair.

| Eligible pairs | What the city can use |
|---|---|
| Fewer than 24 | The next clock hour’s profile where the link has enough data |
| 24 to 71 | The profile, the latest observation or a tree model that corrects the profile |
| 72 or more | A broader comparison including graph models and a per-link selector |

These are entry thresholds. A city can keep the profile at any stage. For example, if a link’s length changes between snapshots, that pair cannot tell us how well the earlier estimate worked for that link.

## Reading the last comparison

In the explorer, **Last comparison** reports the mean absolute difference between previously issued speeds and later readings for matching links. If two estimates miss by 2 and 6 km/h, the average error is 4 km/h, even if one was too fast and the other too slow. Always check the number of matched links.

## Why probabilities can be missing

The next-hour speed and the chance of an unusual event are separate estimates. An event requires a change from the typical speed of at least 25% and at least 3 km/h in the same direction. The probability model has to improve on historical frequencies on later observations, both overall and separately for unusually slow and fast travel.

A missing probability means there is no validated estimate for that link. A zero is a numerical estimate. The distinction also matters when you [export a route](/docs/privacy/).
