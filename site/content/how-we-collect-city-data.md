---
title: How we collect city data
date: Dec 21, 2026
group: Essays
order: 9
kind: essay
written: 2026-12-21
status: {tag:measured} {tag:assumed}
decisions: D08, D13, D27, D28, D30, D31, D32, D38, D50
---

::tldr The only Indian data the project has is a public bus-speed feed that keeps no history, so every hour we fail to collect is lost for good. After five calendar days, each of five cities has 16 to 20 of the 72 usable hourly pairs the forecasting models need, and nothing from midnight to 6 a.m. A cloud collector was built to fill the night; by 14:40 IST on 21 December it had run only when started by hand.

:::metrics
16 to 20 | usable hourly pairs per city | measured | #record | - of 72 needed
0 | pairs from 00:00 to 06:00 India time, any city | measured | #record | - the night is unseen
36 minutes | between cloud collector visits, if the schedule fires | assumed | #cloud | = 40 runs a day
3 | cloud runs so far, all started by hand | measured | #proven | - no scheduled run yet
:::

## The problem in one picture {#problem}

India's real-time bus speeds are published by a public feed for five cities we collect: Bengaluru, Chennai, Delhi, Hyderabad and Mumbai. The feed shows **now**. It does not keep a record, and the new readings arrive about every 10 minutes. If we want to know how bus speeds in a city change from hour to hour, we have to be there to write them down.

A **snapshot** is one saved reading of a city's speeds. To learn how good a forecast was, we need two snapshots about an hour apart, so that the earlier one can be used to predict the later one. We call this a **usable pair**: two snapshots 60 to 80 minutes apart, with no gap between. The adaptive forecasting models are not allowed to run until a city has **72** pairs.

::figure collection-pipeline | Four boxes joined by arrows: the public bus-speed feed, which has new data about every 10 minutes; a collector that visits every 36 minutes; saved snapshots; and usable pairs, two snapshots 60 to 80 minutes apart. Below, a wide box: 72 pairs per city, day and night, are needed before the adaptive forecasting models switch on. | Drawn by hand. The 72 and the 60 to 80 minutes come from the code (`india/models.py`).

## What a record looks like {#record}

The status page is built from a small committed file, one record per city. Here is Bengaluru's, exactly as saved on 21 December 2026 at 14:40 IST (it holds counts and times only, no locations or speeds):

:::annotated Bengaluru, from content/data/data-status.json | json
{
  "city": "bengaluru",
  "snapshots": 38, ;; saved readings so far
  "first_source": "2026-12-17T11:12+05:30", ;; the feed's own time stamp on the oldest reading
  "last_source": "2026-12-21T14:35+05:30", ;; and on the newest
  "usable_pairs": 16, ;; the models need 72
  "pairs_by_day_part": [0, 4, 3, 3, 6], ;; pairs starting 00-06, 06-11, 11-16, 16-21, 21-24 India time
  "days": 5, ;; distinct calendar days covered
  "has_weekday": true,
  "has_weekend": true,
  "tier": 1 ;; a coverage score from 0 to 3, not a model result
}
:::

{tag:measured} These are counts of what is in the saved archive. The first number to notice is the zero: there is not one usable pair starting between midnight and 6 a.m.

::figure day-parts | Bar chart of usable hourly pairs for Bengaluru by part of the Indian day: 0 pairs from midnight to 6 a.m., 4 from 6 to 11, 3 from 11 to 16, 3 from 16 to 21 and 6 from 21 to 24. The night bar is empty. | Bengaluru, snapshot of 21 December 2026, 14:40 IST.

::chart data-dayparts | All five cities, same snapshot: the night column is empty everywhere.

Across the five cities there are 16 to 20 usable pairs each (38 or 39 snapshots) against the 72 needed, over five distinct days, with weekdays and weekends both present. Five days is less than one week, so a weekly pattern cannot yet be learned.

## Why the first days were so thin {#thin}

:::steps What broke the hourly chain
Laptop sleeps | Wall-clock scheduling and retries fixed the sleeping part. | measured
No night | A laptop cannot cover 00:00 to 06:00 reliably. | measured
DNS outage | 21 December, about 09:55 to 14:35 IST: the feed's name would not resolve, so no snapshot and no pair. | measured
Cloud schedule silent | Only the three manual runs exist. | measured
:::

The collector ran on a laptop. When the laptop slept or was switched off, the hourly chain broke, and a break destroys more than one reading, because a pair needs both ends. A lot of data was lost that way: about a fifth of the pairs that continuous collection would have produced exist. Two fixes were reviewed and merged: scheduling by wall-clock time instead of by sleeping, and retrying a failed fetch. The local collector was restarted from that fixed code, with the laptop told not to sleep while it runs ([D27](/docs/decision-log/#D27)). Closing the lid still suspends it.

### The cloud collector {#cloud}

A laptop also cannot cover the night. So a second collector was built in the cloud ([D28](/docs/decision-log/#D28)):

- **It runs on a free scheduler and stores snapshots in a private repository**, only the code the collector needs, with no secrets. The collected data stays private because the feed's pages grant no right to redistribute it ([D32](/docs/decision-log/#D32)).
- **It visits every 36 minutes**, 40 times a day ([D30](/docs/decision-log/#D30)). That spacing was chosen by simulation: with late and dropped runs, 36-minute spacing gave about 18, 16 and 14 usable pairs a day at average delays of 3, 6 and 12 minutes, against 12, 12 and 9 for a single 70-minute chain. Each run takes 35 to 50 seconds, billed as one minute, so 40 runs a day is about 1,216 minutes a month against 2,000 free. {tag:assumed} The delay model is an assumption, not a measurement.
- **It is idempotent**: a snapshot is stored only if its source time is newer than the latest already stored for that city, so repeated or overlapping runs cannot create duplicates or older readings ([D31](/docs/decision-log/#D31)). A second manual run showed four cities unchanged and one new snapshot.

## What is proven and what is not {#proven}

Only manual runs of the cloud collector are proven. No scheduled run had started 54 minutes after the schedule was pushed, and the run list checked at 14:40 IST, about five hours later, still showed only the three manual runs. The scheduler's documentation says scheduled runs can be delayed or dropped, and a new schedule often waits before its first run, so this is not alarming, but "collecting every 36 minutes" should wait for evidence ([D38](/docs/decision-log/#D38)). The local collector keeps running meanwhile, so nothing is lost by waiting.

If the cloud schedule works, the estimates in the data report are: the second coverage tier in about half a day, the third in about 1.7 to 2.3 days (the night filled from midnight), and 72 pairs in about 3.1 to 4.1 days. {tag:assumed} Those estimates assume 14 to 18 pairs a day from a simulated delay model. They are conditional on the schedule firing and are not results.

Two further limits are worth stating. The scheduler's terms exclude activity unrelated to software projects, so a data collector is a grey area and the scheduler may restrict it. And a search for a public history of Indian bus or road speeds that could stand in for the lost days found none that is free of credentials and per-link.

:::callout claim
- We do not claim the forecasting models are trained or tested on India. With 16 to 20 of 72 pairs and no night coverage, they are not.
- We do not claim the cloud collector is running on schedule. Only manual runs exist; check the status page for newer counts.
- We do not claim the ETAs (3 to 4 days) are a forecast of fact; they assume a simulated delay model.
- We do not publish the data. The feed gives no permission to redistribute it.
- The counts above are as of 21 December 2026, 14:40 IST. Later numbers will be higher.
:::
