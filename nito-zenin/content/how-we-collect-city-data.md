---
title: How we collect data
date: Dec 22, 2026
group: Data
order: 9
status: {tag:measured} {tag:assumed}
decisions: D08, D27, D28, D30, D31, D32, D38, D58, D60, D61
---

::tldr The only Indian data the project has is a public bus-speed feed that keeps no history, so every hour we fail to collect is lost for good. A collector fetches each city, `observe()` validates the rows, `archive()` keeps a snapshot only if it is newer, and `temporal_pairs()` pairs snapshots 60 to 80 minutes apart. At 00:23 IST on 22 December each of five cities had 21 to 25 of the 72 usable pairs the adaptive models need. The first night frames arrived at 00:18 IST, but no night pair exists yet: a pair needs a second frame 60 to 80 minutes later. Counts are {tag:measured}; the cloud schedule's pair rate is {tag:assumed}.

:::metrics
21 to 25 | usable hourly pairs per city | measured | #pairs | - of 72 needed
49 to 52 | snapshots per city in the archive | measured | #pairs | = tiers 1 to 2
0 | pairs between 00:00 and 06:00 IST, any city | measured | #day-parts | = first night frames at 00:18
3 | scheduled cloud runs that fired, 21 December | measured | #collectors | = 16:41, 17:20, 18:56 IST
:::

## From feed to training pair {#pipeline}

:::walkthrough data-pipeline | The data pipeline: the public feed, a collector, observe, archive, temporal pairs, the coverage gate and the 72-pair threshold for adaptive models. | Every box is a real function in `india/`. The counts in box 6 come from `content/data/data-status.json`.
1. **The feed** returns, per city, the observed speed of up to 5,000 bus-covered links over the last hour, with a 7-day typical profile. It keeps no history.
2. **A collector** calls `collect(city, layer)`: the laptop watcher in local mode, or the cloud job, whose cron asks for a run about every 36 minutes {tag:assumed}; GitHub fired 3 scheduled runs in the first 10 hours {tag:measured}.
3. **`observe()`** builds one snapshot (schema 1). It refuses an update older than 1,800 s and drops rows with duplicate keys, links seen by fewer than 3 buses and speeds outside 0 to 130 km/h; it keeps the counts of what it rejected and a hash of the raw feed.
4. **`archive()`** stores `history/<source_updated>.json` only if its source time is newer than the latest one, so two collectors can never duplicate or reorder readings.
5. **`temporal_pairs()`** pairs each snapshot with the first one 60 to 80 minutes later, and never across a gap: a missing snapshot breaks the pairs on both sides.
6. **`gate.tier()`** grades coverage from tier 0 to 3 by windows, day-parts, days and weekday plus weekend. It reports; it does not block anything yet.
7. **72 pairs per city** unlock the adaptive models in `india/models.py` (ridge, trees, an MLP and a spatial Mamba), trained per city in a private CPU notebook. Until then the planner uses the feed's typical-hour profile.
:::

:::math The pair rule and the gate (`india/models.py`, `india/gate.py`)
3600 \le u_{new} - u_{old} \le 4800, \quad u_{new} \ge \mathrm{collected}_{old} + 3600 ;; u is the feed's source time in seconds; the first match wins
u_{old}^{(k+1)} \ge u_{new}^{(k)} ;; the next pair starts after the last target: pairs never overlap
:::

:::matrix Coverage tiers, each including the one below
| Tier | Windows (pairs) | Day-parts | Days | Weekday and weekend |
|---|---|---|---|---|
| 1 | 10 or more | 4 of 5 | any | both |
| 2 | 24 or more | 4 of 5 | 3 or more | both |
| 3 | 48 or more | all 5 | 3 or more | both |
:::

## The two collectors {#collectors}

:::walkthrough collectors | Two collectors, the laptop watcher and the cloud job, feeding the same archive rule, with the failures each one hit. | The archive holds both collectors' snapshots since the 19:20 IST merge; the raw cloud data stay private.
1. **The laptop collector** runs `kaggle_resume_watch.py --mode local` under `systemd-inhibit`, scheduled by wall-clock time with retries, 168 cycles of 4,200 s.
2. **What broke it:** closing the lid still suspends the laptop, it is off at night, and on 21 December a DNS outage stopped it from about 09:55 to 14:35 IST. It was restarted at 00:18 IST on 22 December and collected the first night-window frames. {tag:measured}
3. **The cloud collector**'s cron asks for a run about every 36 minutes on a free scheduler {tag:assumed}, all five cities per run in 35 to 50 s, with a `latest.txt` per city so it never downloads the growing archive.
4. **What happened:** the schedule first fired at 16:41 IST on 21 December, then at 17:20 and 18:56: three scheduled runs in the first 10 hours, not the 40 a day the cron asks for. The gaps, 39 and 96 minutes, give no 60 to 80 minute pair from the cloud alone. Its 22 frames were merged into the local archive at 19:20 IST; the raw cloud data stay private because the feed grants no right to redistribute them ([D32](/docs/decision-log/#D32)). {tag:measured}
5. **One rule for both:** `archive()` keeps a snapshot only if its source time is newer, so running both collectors does no harm.
:::

:::matrix Why the cron asks for 36 minutes ([D30](/docs/decision-log/#D30)): simulated pairs a day IF runs fire on time, by average delay
| Spacing | 3 min late | 6 min late | 12 min late | Free-tier minutes a month |
|---|---|---|---|---|
| every 36 min | about 18 | about 16 | about 14 | about 1,216 of 2,000 |
| one 70-minute chain | 12 | 12 | 9 | fewer |
| hourly | under 6 | under 6 | under 6 | fewer |
| every 10 min | not simulated | | | about 4,400: over the limit |
:::

These are what the schedule would give if it fired on time, not what it delivered: 3 runs in the first 10 hours and no cloud-only pair. {tag:assumed}

## When each city was actually collected {#timeline}

::chart collection-timeline | Spans are unbroken runs of snapshots; a new span starts where two snapshots are more than 80 minutes apart. The marks are gaps of 8 hours or more: every night.

::generated data-status

::chart data-pairs | Pairs per city against the 72-pair gate, generated from the same record as the tables.

::chart data-dayparts | The same pairs by part of the Indian day. The hatched column is the night: frames since 00:18 IST, no pairs yet.

:::annotated Bengaluru, from content/data/data-status.json | json
{
  "city": "bengaluru",
  "snapshots": 49, ;; saved feed updates
  "first_source": "2026-12-17T11:12+05:30",
  "last_source": "2026-12-22T00:18+05:30", ;; the first night frame
  "usable_pairs": 21, ;; of 72 needed
  "pairs_by_day_part": [0, 4, 5, 6, 6], ;; 00–06, 06–11, 11–16, 16–21, 21–24 IST; no night pair yet
  "days": 5,
  "has_weekday": true,
  "has_weekend": true,
  "tier": 1 ;; enough day-parts, not yet 3 days of 24 windows
}
:::

## What is proven and what is not {#proven}

:::matrix Collection, 22 December 2026, 00:23 IST
| Part | Status | What we know |
|---|---|---|
| Local collector | measured | lost about 09:55 to 14:35 IST to a DNS outage on 21 December; restarted at 00:18 IST on 22 December |
| Cloud collector, manual runs | measured | three runs, all successful; repeat runs stored nothing twice |
| Merge | measured | 22 cloud frames merged into the local archive at 19:20 IST, 21 December |
| Cloud collector, scheduled runs | measured | fired 3 times (16:41, 17:20, 18:56 IST, 21 December); far fewer than the 40 a day planned |
| Night coverage, 00:00 to 06:00 | unproven | first frames at 00:18 IST, 22 December; no night pair yet |
| A forecast better than the typical profile on Indian data | unproven | the adaptive models are locked until 72 pairs |
| Pune | not-built | not collected: its feed was not fresh enough |
:::

Refresh the counts with `python -m india.status_snapshot --out nito-zenin/content/data/data-status.json`, and the timeline with `python nito-zenin/tools/export_technical_data.py status`. The record format is on the [data schema](/docs/data-schema/) page.

:::callout claim
- The counts are a snapshot at one time; they grow while the collector runs.
- No Indian data has trained or tested a model on this site yet.
:::
