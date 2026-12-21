---
title: Data status
date: Dec 21, 2026
description: How much real Indian bus-speed data do we have? A per-city table of snapshots, usable hourly pairs and which hours of the day are covered, from a dated snapshot of the saved archive.
group: The idea and the evidence
order: 11
status: {tag:measured}
decisions: D08, D13, D28, D38
---

## Why this page exists

The planner and its forecasts rest on one real data source: the public bus-speed feed for five Indian cities (Bengaluru, Chennai, Delhi, Hyderabad, Mumbai). The feed has no history, so every hour we are not collecting is lost for good. Whether a learned forecast can be trusted depends on how much of the day and the week we have seen. This page counts that, as of the date shown, and nothing else.

{tag:measured} Everything in the tables is a count of what is in the saved archive. It is not a model result.

## What the columns mean

A **snapshot** is one saved reading of a city's bus speeds, taken from the feed. A **usable hourly pair** joins two snapshots whose source times are 60 to 80 minutes apart, with no gap in between, so we can ask "how good was the forecast made an hour earlier?". The adaptive forecasting models need **72** such pairs per city before they are allowed to run. A **tier** is a coverage score from 0 to 3 that asks whether enough of the day, and both weekdays and weekends, are seen. Tier 1 is the lowest tier that passes the basic checks (at least 10 pairs, four of the five parts of the day, a weekday and a weekend). It reports coverage only and unlocks no model.

::generated data-status

## How to read the result

- Every city is about a fifth to a quarter of the way to 72 pairs (15 to 19 of 72). The archive is about four days old.
- The first column of the second table is the point: **no city has a single usable pair in the hours from midnight to 6 a.m. India time.** Any forecast for those hours has never been tested.
- Four distinct days is less than one week, so a weekly pattern cannot be learned from it.

Pune is not collected, because its feed was not fresh enough.

## Why it has been slow

Most of the hourly pairs that continuous collection would have produced were lost: only about a fifth of the ideal chain exists. The main cause was that the laptop doing the collecting went to sleep or was switched off, which broke the hourly chain. The feed itself refreshes every 10 minutes. A fix (wall-clock scheduling and retries on a failed fetch) has been merged, and a cloud collector that does not sleep has been built; its scheduled runs were not yet confirmed when this was written. See [how we collect city data](/docs/how-we-collect-city-data/). See [what we found](/docs/findings/#data) and the [decision log](/docs/decision-log/#D13).

## Refreshing this page

The tables are generated from `content/data/data-status.json`. To refresh them, run from the repository root:

```bash
python -m india.status_snapshot --out nito-zenin/content/data/data-status.json
```

then rebuild the site. The script reads only the timestamps of the saved snapshots. It never writes to the archive and keeps no locations or speeds. The site build never reads the archive itself, so the date above is always the date of the last time someone ran this.
