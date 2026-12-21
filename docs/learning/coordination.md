# Coordinated routing for ride-hailing and navigation

## Problem statement

A trip planner can recommend the same shortcut to thousands of people. Even a small change in the first few departures can shift queues at a downstream junction, affecting people whose trips start elsewhere. How should a service distribute willing riders among acceptable routes so that everyone travelling through the network spends less time on the road in aggregate?

Measure **total vehicle-minutes** for the same set of trips under competing policies. Also check the costs borne by nonparticipants, the busiest junction, the number of assignments that exceed capacity and individual detours. Reducing the number of trips is outside this experiment. A separate person-minute objective would need occupancy data.

## Application

A ride-hailing or navigation partner could supply feasible alternatives, estimated background flows and counts of opted-in requests for the same departure window. The service would return quotas for each route. Two providers would need a shared view of the same bottlenecks. Independent calls with the same available capacity would double-book them.

For example, a trip from one district can take A through junction J or bypass it via B or C. Trips from a second district can use D through J or bypass it via E. Directing both groups to J can make both slower. Assigning a few trips to a slightly longer path can reduce the wait at J. Test this in [Route lab](http://127.0.0.1:8787/lab.html).

The current implementation simulates assignments. It neither accesses nor controls Ola, Uber, Rapido or Google Maps. A partner pilot should offer a clear ETA comparison and a voluntary alternative, account for declines, preserve road restrictions and avoid repeatedly asking the same riders to take the detour.

## Three decisions

### When will the rider arrive?

The [wait learner](../../controllers/patterns.py) receives 600 earlier pairs of arrival time and noisy extra seconds. It searches periods of 40–150 seconds in five-second steps. For each period, the first 75% of observations provide median waits in five-second bins. Each bin needs at least three readings. The remaining 25% select a profile only if it beats a constant median by over 15% in mean absolute error. Sparse bin coverage or no validation win leaves the median in use. Fewer than 80 observations are rejected.

The generator hides an 85-second cycle and varies its offset across seeds. The controller queries the profile 15 seconds after departure for B. This is a deliberately simple periodic pattern with the true period in the search grid. Real junctions may change plans or respond to queues. A short predicted wait cannot establish a green light. The current Indian data contain hourly bus speeds and mapped points. They cannot validate this timing hypothesis.

### Why did riders stop choosing B?

Track a comparable group whose routes the controller did not assign. Use the share choosing B so that a fall in overall demand alone does not look like avoidance. The [monitor](../../controllers/patterns.py) warms up for six supported windows, then updates its reference gradually. With at least 20 independent choices per window and a reference of at least 15%, two consecutive shares below 45% of reference trigger a warning. Three consecutive readings at or above 75% clear it. Weak support returns an unknown reading and breaks a streak. Suspected drops do not lower the reference.

This rule detects a change in choices. It cannot diagnose a closure. In the replay an unconfirmed warning adds a 20-second allowance to B's routing score and estimated time for up to four windows. Once delayed evidence is available, the controller uses the delay report. The allowance never enters the realised time. A verified road closure would require removing the route upstream.

### How much demand should each path receive?

The [allocator](../../controllers/coordination.py) interleaves groups and places one trip at a time. For each link, time is the supplied base seconds multiplied by `1 + 0.35 × (load / capacity)²`. Load includes background users, residual pressure and new assignments. The score measures the increase in total travel seconds for the new trip and existing users. Residual pressure affects speed without counting previous trips again.

Each decision considers routes within 20% of the current fastest risk-adjusted estimate for the next trip. It minimises added overload first, then marginal cost. It records trips exceeding at least one budget when all eligible options are saturated. This preserves demand. The greedy allocation is order-sensitive and cannot guarantee a global optimum or bound every rider's final delay after subsequent arrivals.

## Reproduce the comparison

Install the dependencies in the [README](../../README.md) and run the following from the repository root. The tests also use `pytest` and `httpx`.

```bash
python -m controllers.replay --start-seed 100 --seeds 40 --demand 36
python -m pytest tests/test_coordination.py tests/test_map_application.py -q
```

The [replay](../../controllers/replay.py) uses seeds 100–139 after development on 0–19. Each seed defines a paired network run. All five policies see the same 36 half-minute windows with 36 participating trips and 54 other trips per window. Each policy carries 65% of excess load to the next window. This is a simplified congestion response. Trips on a path load all its links in the same window. There is no lane-level simulation or physical propagation of queues.

For six minutes starting at minute 6, B's independent choice probability falls from 40% to 2% in both shift scenarios. Only one has a 90-second disruption. Direct delay reports arrive four windows late by assumption. The ordinary scenario has neither change. Fastest sends each group to its best pre-dispatch ETA. Logit models uncoordinated riders who each choose a route by softmax of ETA with an assumed 30 s temperature that has no real-data calibration. Split updates loads using the typical wait. The next policy adds learned waits. The last adds the choice warning.

Mean total vehicle-minutes across all trips are shown below. Lower is better.

| Scenario | Fastest | Logit (30 s) | Split | Split + learned wait | Coordinated |
|---|---:|---:|---:|---:|---:|
| Ordinary | 6,477.65 | 5,985.91 | 5,958.45 | 5,935.86 | 5,935.86 |
| Avoidance with delay | 6,881.24 | 6,266.73 | 6,301.57 | 6,274.91 | 6,255.51 |
| Avoidance on a clear road | 6,322.69 | 6,030.83 | 5,964.56 | 5,944.13 | 5,947.48 |

- During the delay, coordinated routing saved 625.73 vehicle-minutes on average against fastest, ranging from 513.09 to 789.67 across paired seeds. Mean peak load fell from 1.79 to 1.00 times capacity, rounded. Nonparticipants used 3,700.38 minutes versus 3,900.76 under fastest.
- Against the logit baseline the delay-scenario saving is only 0.18% (coordinated better in 35 of 40 seeds at the assumed 30 s temperature; 0.84% with no event and 1.38% on a clear road). The fastest baseline herds every group onto one route by construction, so the 9.09% above mostly measures spreading riders. Across assumed temperatures of 5-300 s the delay-scenario saving ranges from +5.2% to -0.05% and changes sign at 60 s ([note 22](../../research/2026-12-20/22-logit-sensitivity.md)); the temperature has no real-data calibration, so no specific saving over ETA-choosing riders is claimed.
- The warning alone saved 19.40 minutes during the disruption but cost nonparticipants 3.57 extra minutes relative to using learned waits alone. When B stayed clear, the warning cost 3.35 extra minutes overall. Counting other users separately exposes this trade-off.
- Both large choice shifts triggered in 60 seconds in every run. No warnings occurred in the ordinary runs. The threshold requires two windows and the shift is large by design. No broad speed advantage over production traffic systems follows from this test.
- On later synthetic arrivals the recurring-wait mean absolute error was 1.60 seconds versus 9.13 for the training median. This measures the periodic component only. No field timing or real-world congestion reduction has been established.

## Local partner interface

Start the [local server](trip-planner.md). The lab calls `GET /api/coordination/replay?event=delay&demand=36&seed=7`. Choose `delay`, `shift` or `none`. The response includes the generated observations, fitted profile, assignments and link utilisation per policy.

For a custom simultaneous departure batch use `POST /api/coordination/allocate`. Send all groups in one request, use globally unique route names and name a shared link or junction consistently. Supply one base traversal cost per resource without double-counting the junction. Capacity, background traffic and residual pressure use the same window and vehicle units. The caller must provide connected, permitted alternatives. The server checks link membership and rejects repeated links within a route. It accepts up to 1,000 trips total.

```bash
curl -s http://127.0.0.1:8787/api/coordination/allocate \
  -H 'Content-Type: application/json' -d '{
    "links": {
      "J": {"seconds": 25, "capacity": 35, "background": 20},
      "west": {"seconds": 65, "capacity": 35},
      "east": {"seconds": 75, "capacity": 30},
      "bypass": {"seconds": 110, "capacity": 30}
    },
    "batches": [
      {"trips": 20, "routes": {"A": ["west", "J"], "B": ["bypass"]}},
      {"trips": 12, "routes": {"D": ["east", "J"], "E": ["bypass"]}}
    ],
    "detour": 0.20
  }'
```

The example assigns 14 trips to A, 6 to B, 1 to D and 11 to E. J receives 15 extra trips on top of 20 background trips, filling its budget of 35. The remaining 17 use the bypass. No trip exceeds a budget. The response includes total network seconds including background users. This endpoint is stateless. It accepts no rider identity, performs no dispatch and reserves no capacity across calls. It uses supplied costs directly. The learned wait and warning are exercised in the replay.

## What a city pilot must establish

1. Collect authorised, timestamped approach and departure observations, independent eligible choice counts, observed flows and usable capacity. Keep missing feeds distinct from zero traffic. Validate inferred delays against later crossings under changing signal plans.
2. Replay observed demand in shadow mode. Compare simple splitting, learned waits and warnings separately. Include incidents, benign shifts, sparse coverage, stale reports, varying participation and unexpected rejection of recommendations.
3. Only after those checks, plan an opt-in pilot with network-level time blocks, comparable days and a queue-clearing gap. Measure realised detour tails, repeated burdens, neighbourhood spillover, nonparticipant delay, false warnings and time to recovery. Stop recommendations when data quality or agreed rider protections fail.
