---
title: Data status
date: Dec 21, 2026
group: The idea and the evidence
order: 15
status: {tag:measured}
decisions: D08, D13, D28, D38, D50
---

::tldr How much real Indian bus-speed data do we have? Counted from the saved archive on 21 December 2026 at 14:40 IST: each of five cities has 16 to 20 usable hourly pairs of the 72 the adaptive forecasting models need, all five have reached coverage tier 1, and not one pair falls between midnight and 6 a.m. The local collector lost about five hours to a DNS outage that day, and the cloud collector has not yet run on its schedule. Counts only, {tag:measured}; no model result.

:::metrics
16 to 20 | usable hourly pairs per city, of 72 needed | measured | #pairs | - about a quarter of the way
72 | pairs per city before the adaptive models may run | measured | #what-the-columns-mean | = a gate in the code
0 | pairs from 00:00 to 06:00 India time, in any city | measured | #day-parts | - the night is unseen
5 | distinct calendar days covered | measured | #window | - less than one week
3 | cloud collector runs, all started by hand | measured | #collector | - no scheduled run yet
:::

## Pairs against the gate {#gate}

::chart data-pairs | Generated from the committed snapshot, so the bars always match the tables below.

## Which hours of the day are seen {#heat}

::chart data-dayparts | One row per city, one column per part of the India day. The hatched column is the night: no pairs anywhere.

## What the columns mean {#what-the-columns-mean}

:::steps From feed to forecast
Snapshot | One saved reading of a city's bus speeds from the public feed, which refreshes about every 10 minutes.
Usable pair | Two snapshots 60 to 80 minutes apart with nothing missing between them: "how good was the forecast made an hour earlier?"
72 pairs | The adaptive forecasting models may run only after a city has 72.
Tier 0 to 3 | A coverage score: tier 1 needs at least 10 pairs, four of five parts of the day, a weekday and a weekend. It unlocks no model.
:::

::generated data-status

## What happened to the collector {#collector}

:::matrix State of collection, 21 December 2026, 14:40 IST
| Part | Status | What we know |
|---|---|---|
| Local collector | measured | running; restarted from fixed code at 08:50 IST; no snapshot between about 09:55 and 14:35 IST because the feed's name would not resolve (a DNS outage); all five cities collected again from 14:35 |
| Cloud collector, manual runs | measured | three runs on the morning of 21 December, all successful, repeat runs stored nothing twice |
| Cloud collector, scheduled runs | unproven | the run list at 14:40 IST shows none, about five hours after the schedule was pushed |
| Night coverage, 00:00 to 06:00 | not-built | depends on the cloud schedule firing |
| Pune | not-built | not collected: its feed was not fresh enough |
:::

A gap costs more than its own hours: a pair needs both ends, so one missing snapshot breaks the pairs on either side of it. See [how we collect city data](/docs/how-we-collect-city-data/), [what we found](/docs/findings/#data) and decision [D50](/docs/decision-log/#D50).

## Refreshing this page {#refresh}

The tables and both charts are generated from `content/data/data-status.json`. From the repository root:

```bash
python -m india.status_snapshot --out nito-zenin/content/data/data-status.json
```

then rebuild. The script reads only the timestamps of saved snapshots, never writes to the archive and keeps no locations or speeds. The essay's Bengaluru record and figure are pinned to this file by a test, so update them together.
