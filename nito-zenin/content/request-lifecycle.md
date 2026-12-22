---
title: Request lifecycle
date: Dec 21, 2026
group: How it is built
order: 4
status: {tag:measured} {tag:simulated} {tag:not-built}
decisions: D19, D26, D55
---

::tldr One plan request, followed through the code: the planner page posts two stops and the snapshot stamp, `server.py` checks the stamp, `corridors.compare()` runs three Dijkstra searches, `corridor_split()` asks the allocator how 36 extra trips would divide, and the answer comes back as JSON. The last two arrows, rider choices feeding the detector and alarms feeding the next allocation, are {tag:not-built}: they run only inside the simulated Route lab.

:::metrics
3 | shortest-path searches per request: time, metres, fuel | measured | #sequence |
36 | hypothetical extra trips split across the returned paths | measured | #answer | = capacity 24 per link
5.6 ms | for the three searches on a 4,898-edge graph | measured | /docs/inference-cost/#where | + one laptop core
0 | rider choices that reach the detector today | not-built | #proposed |
:::

## The sequence {#sequence}

:::walkthrough request-lifecycle | Sequence diagram of one plan request across the rider app, the planner page, server.py, corridors.py and the allocator. | Solid arrows run today in the local planner; dashed arrows are proposed.
1. The planner page (`src/lib/planner-api.ts`) sends `POST /api/{city}/plan` with the two stop ids and the `stamp`, the feed time of the snapshot it loaded.
2. `plan()` loads `snapshot(city)`. If the stamp differs, a newer snapshot arrived: **409**, reload. If no connected path exists in the chosen period: **422**.
3. `compare(rows, a, b)` builds the link graph for the period and runs Dijkstra three times: by seconds, by metres and by litres of fuel under the petrol scenario.
4. It returns up to three paths with their links, seconds, metres, cost, delay, signal and bump counts and a 24-hour profile.
5. `corridor_split(paths)` gives each distinct path to `allocate()` with 36 hypothetical extra trips and a capacity of 24 per link.
6. The allocator returns counts per path and the number of trips that overflowed a link.
7. The page draws the paths and the split, labelled "bus corridor scenario", never as advice. {tag:simulated}
8. Proposed: a rider app would report how many riders chose each route per window to `ShareCusum.observe(c, n)`. {tag:not-built}
9. Proposed: an alarm would add `caution_s` to the avoided link in the next batch, as the Route lab does in simulation. {tag:not-built}
:::

## The decisions inside one request {#tree}

::figure assignment-tree | Decision tree: a stale stamp returns 409; no connected path returns 422; otherwise compare runs three Dijkstra searches, identical paths are merged, and allocate assigns each of 36 trips by detour limit, overflow, marginal cost and name; it returns counts, overflow and minutes. Per-rider sampling with a floor is proposed. | The branch points in `plan()` and `allocate()`, in the order the code checks them.

## What the answer looks like {#answer}

:::annotated The coordination part of a real response (repository test fixture, three links) | json
{
  "scope": "hypothetical additional trips", ;; never presented as advice
  "trips": 36, ;; corridor_split default
  "capacity": 24, ;; per link, a stress test
  "counts": {"time": 36, "distance": 0}, ;; the fixture's fuel path equals the time path and was merged
  "overflow_trips": 12, ;; trips that pushed a link past capacity
  "fastest_minutes": 257.4,
  "coordinated_minutes": 257.4 ;; no alternative with spare room in this fixture
}
:::

The full request and response for every endpoint, recorded in-process from the same fixture, are on the [API reference](/docs/api-reference/#plan).

## Where the time goes {#time}

:::matrix One request, step by step, with what was measured
| Step | Code | Cost | Status |
|---|---|---|---|
| Load the snapshot | `snapshot()`, cached by file time | a dictionary lookup after the first call | measured |
| Three shortest paths | `corridors.compare()` | 5.6 ms on 4,898 edges, rebuilt per request | measured: report 03, synthetic grid |
| Split 36 trips | `allocate()` | 0.84 to 1.57 ms for the corridor demo | measured: report 03 |
| Render | FastAPI JSON, gzip above 1 KB | not measured separately on this path | unproven |
:::

## Proposed: closing the loop {#proposed}

:::compare What exists, and what the loop would need
### In the Route lab {tag:simulated}
`replay()` generates rider choices, `ShareMonitor` watches the share per window, and an alarm adds 20 s of caution to route B in the next allocation. It is a closed loop, inside a simulation.
+++
### For real riders {tag:not-built}
An app that sends anonymous counts per route and window, a coordinator that keeps state between requests, and a way to send the split back. None exists; no app is connected.
:::

:::callout claim
- The plan endpoint is a local development API. It is not deployed and has no authentication.
- The split it returns is a stress test of bus corridors, not a recommendation to any rider.
:::
