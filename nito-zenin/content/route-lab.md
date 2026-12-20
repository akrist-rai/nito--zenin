---
title: Route lab
date: Dec 20, 2026
description: What happens when two groups race for the same shortcut? [Open the Route lab]({{lab}}) and follow one departure window through a simulated delay. You can run it without collecting any city data.
group: Getting started
order: 3
---

## Follow 36 trips

Keep the default delay on B, 36 opted-in trips and seed 7. The first group has 24 trips to divide among A, B and C. The second has 12 to divide between D and E. A and D both pass through junction J. Sending fewer trips down D can free space for someone on A.

Move the slider to **7:00**. The clock measures minutes and seconds since the replay began. Compare the two rows for each route.

| Route | Fastest | Coordinated |
|---|---|---|
| A | 0 | 0 |
| B | 24 | 21 |
| C | 0 | 3 |
| D | 12 | 4 |
| E | 0 | 8 |

Bookmark the address after moving the slider. It saves the scenario, demand, seed and window so you can reopen the same comparison. Only synthetic settings appear in the link.

Both columns add up to 36. Moving eight trips from D to E brings J from 100% to about 83% of its assumed capacity. You can click a bar or use the slider’s arrow keys to move one half-minute at a time.

## Read the totals

Each run covers 36 departure windows. Each window adds 54 other trips alongside the participating group. **All trips** includes both groups of users, so adding **Other users** again would count those trips twice. **Peak** is the highest load anywhere in the run, including queues left by earlier departures. It can exceed 100%.

| Policy | How it chooses | All trips, vehicle-minutes |
|---|---|---|
| Fastest | Everyone in a group sees the same initial travel times | 6,918 |
| Split | Updates the cost for everyone after assigning each trip | 6,303 |
| Split + learned wait | Also estimates the wait on B at arrival | 6,277 |
| Coordinated | Also responds to a sudden fall in the share taking B | 6,258 |

In this run, coordination cuts total time by **9.5%**. The first change, splitting departures, accounts for most of the difference. The percentage uses unrounded totals. Across 40 paired delay runs with seeds 100 through 139, the reduction averaged about 9.1% relative to the mean fastest total. Your seed changes the example.

## Try a false alarm

Choose **Riders avoid a clear road**, keep the seed and demand fixed and select **Run replay**. The same drop in use happens between minutes 6 and 12. This time B has no extra 90-second delay.

The monitor watches 40 independent choices per window. Two unusually low shares in a row trigger a warning after one minute in this example. Direct delay reports arrive four windows late. While waiting, the coordinator can temporarily add 20 seconds to B’s estimated cost. People can change their minds even on a clear road. Here the warning increases the total from about 5,953 to 5,955 vehicle-minutes compared with the learned wait alone.

## Test the limits

1. Set demand to **0**. Only background traffic remains, so all four totals agree.
2. Try **120**. Look for overload at J and compare it with the network peak. The coordinator keeps every request, even when no route has enough capacity.
3. Choose **Usual traffic** and change the seed. Compare the predicted wait with the simulated wait on B. The learner sees 600 earlier arrival times and waits. The error excludes the separate disruption.

:::aside
The 20% detour limit applies when each trip is assigned. Later arrivals can increase the final wait.

All routes, travellers and capacities in this replay are synthetic. A recurring wait cannot reveal a real light’s current state. The city planner’s [group comparison](/docs/routes/#sending-a-group) uses its own assumptions.
:::
