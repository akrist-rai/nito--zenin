---
title: Data schema
date: Dec 21, 2026
group: Data
order: 10
status: {tag:measured}
decisions: D08, D31, D32, D58
---

::tldr Three record types carry the Indian data: the full snapshot that `observe()` writes (schema 1), one row per stop-to-stop link inside it, and the compact frame that `archive()` keeps in each city's history, keyed by the feed's source time. Training pairs and coverage tiers are computed from the history, never stored. Field names below are the ones in `india/observe.py`, `india/pipeline.py` and `india/models.py`. {tag:measured}

:::metrics
1 | snapshot schema version, checked on read | measured | #records |
1800 s | the oldest row `observe()` accepts | measured | #validation | = 30 minutes
3 | buses a link needs before its speed is kept | measured | #validation |
167 | history frames read into memory per city, newest first | measured | #archive | - about 67 hours
:::

## Three records, one chain {#records}

:::walkthrough snapshot-schema | The snapshot record, its row record and the compact history frame, with their fields. | Field names from the code. Values are descriptions, not data.
1. **`snapshot.json`** is one full feed update for one city: when the feed measured it (`source_updated`), when we fetched it (`collected`), the hash of the raw feed, what was rejected and why, the optional map-layer hash, and the rows.
2. **A row** is one stop-to-stop link: its length, observed speed and bus count, free-flow and typical speeds, a 24-hour profile, the matched signals and bumps, and values derived from them; `analyze()` later adds the next-hour forecast, the probability of a slowdown and the model that made it.
3. **`history/<source_updated>.json`** is the compact frame kept forever: six numbers per link, the forecasts issued at that time, the policy used and, later, how those forecasts scored.
:::

## Validation in `observe()` {#validation}

:::matrix What a feed update must pass, and what a row must pass
| Check | Rule | On failure |
|---|---|---|
| Feed shape | city matches, `when` is "now", 60-minute window, 7-day profile, count equals the features | the whole update is refused |
| Freshness | source time no older than 1,800 s at collection | refused |
| Duplicate link id | each id once per update | the row is dropped, counted as "duplicate key" |
| Support | at least 3 buses | dropped, counted as "invalid or low support" |
| Speed | above 0 and at most 130 km/h | dropped, same counter |
| Cap | 5,000 rows or more | kept, flagged `possibly_capped` |
:::

## The archive layout {#archive}

```text
<archive>/<city>/
  archive.lock                  exclusive lock while a snapshot is stored
  snapshot.json                 the latest full snapshot
  summary.json                  the latest analysis report
  history/<source_updated>.json one compact frame per feed update, never overwritten
```

:::steps What `archive()` does with a new snapshot
Lock | Takes `archive.lock`, so two collectors cannot write at once. | measured
Compare | If the source time is not newer than the last history file: "unchanged", nothing written. | measured
Check clocks | Refuses a stale feed or a collection time in the future. | measured
Read history | Loads the newest 167 frames to train and score the next-hour model. | measured
Write | One compact frame with the forecasts it issued; the full snapshot replaces `snapshot.json`. | measured
:::

## Derived, never stored {#derived}

:::matrix Computed from the history each time
| Quantity | Function | Definition |
|---|---|---|
| Training pair | `models.temporal_pairs` | a frame and the first frame 60 to 80 minutes later, collected at least an hour after the first; never across a gap |
| Coverage | `gate.coverage` | windows, day-parts (00–06, 06–11, 11–16, 16–21, 21–24 IST), distinct days, weekday and weekend |
| Tier | `gate.tier` | 0 to 3; see [how we collect data](/docs/how-we-collect-city-data/#pipeline) |
| Status record | `status_snapshot` | the per-city counts in `content/data/data-status.json` |
:::

:::callout claim
- The schema describes our archive, not the feed provider's format; the provider's terms grant no redistribution, so the archive itself is not published.
- No rider data of any kind is in these records.
:::
