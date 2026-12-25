# green/: a learned signal controller for choke points

**Question.** How far can the jam at a choke point be cut, and what stops it from going further?

**Answer, simulated.** From 23.4% to 4.0% jam time on 75 junctions it had never seen. A planner that knows the future gets to 0.4%.
The rest is rain and sudden surges, not control.

The explained version with diagrams is the documentation of the website. This file is for whoever works on the code.

## Results (exam taken once, 2026-12-25)

| Signal | Jam time [95% range over junctions] | Longest red |
|---|---:|---:|
| Police plan | 23.4% [20.5, 26.6] | 195 s |
| Retimed plan | 21.0% [18.4, 23.8] | 214 s |
| Max pressure | 18.7% [15.2, 22.3] | 351 s |
| Choke Guard | 10.5% [7.8, 13.4] | 235 s |
| Actuated | 9.2% [7.1, 11.5] | 231 s |
| Actuated, no red limit | 6.6% [5.1, 8.2] | 473 s |
| Learned | 5.9% [4.5, 7.5] | 230 s |
| Learned, fitted to each junction | 5.2% [3.9, 6.6] | |
| Learned, fitted, asking drivers | 4.0% [3.0, 5.0] | |

"Choke Guard" is the hand-made controller of `choke/`. It lost to the actuated signal as soon as the world got harder.
The lead over an actuated signal without a red limit is 0.7 points [-0.1, 1.4], which may be a tie.

| # | Claim, sealed before the exam | Result | |
|---|---|---|---|
| 1 | The learned controller beats every rival under the same red limit | 3.29 points [2.23, 4.50] ahead of Actuated | held |
| 2 | It halves the police plan's jam time | 23.4% to 5.9%, 75% less | held |
| 3 | Tailoring it to each junction helps further | 0.71 points [0.32, 1.23] | held |
| 4 | Live asking helps further and moves under 3% of cars | 1.17 points [0.81, 1.57], 1.7% of cars wait 78 min | held |
| 5 | No failure makes it worse than the police plan on average | worst: all cameras dark -5.2 points | held |
| 6 | Nobody waits longer than 240 s | 232 s | held |
| 7 | An ambulance waits half as long, for at most 1 point more jam | 58 s to 12 s, jam +1.10 | **failed** |
| 8 | The whole system goes 70% of the way to the floor | jam 4.0%, 84% of the way to 0.4% | held |

## Second simulator (SUMO, 25 of the exam junctions, 2026-12-25)

Every sixth of the 150 exam cases, chosen before any was run, none left out. 16:30 to 20:00, two evenings each, without tailoring or asking drivers.
SUMO moves every vehicle by itself; no controller was trained in it or changed for it.

| Signal | Jam time [95% range over junctions] |
|---|---:|
| Police plan | 29.5% [21.5, 37.9] |
| Retimed plan | 22.8% [15.8, 30.2] |
| Actuated | 9.4% [5.0, 14.5] |
| Learned | 9.0% [5.0, 13.7] |
| Choke Guard | 8.3% [4.7, 12.5] |

- **Holds:** learned is 20.5 points [12.5, 29.6] ahead of the police plan. 3 of 25 junctions did worse than under the police plan.
- **Does not show up:** the lead over the actuated signal, 0.4 points [-1.3, 2.1], a tie. Part of the lead in our own engine may come from learning in it.
- After fitting, the police plan in SUMO misses the jam log by 7 points on average.

## Commands

```bash
python -m green.places                       # build and fit the junctions (needs the private police files)
python -m green.evolve NAME MINUTES          # train; options as key=value, for example red=180
python -m green.exam rehearse                # everything on training junctions
python -m green.exam show output/green/exam.json
python -m green.sumo_check exam 13 output/green/final.npz sumo.json 4      # needs eclipse-sumo and libsumo
python -m green.publish [sumo.json]          # averages without names, into green/results.json
python -m green.site                         # writes the documentation pages from green/results.json
bun experiments/city_spread.ts CITY FOLDER/CITY.json   # one hour of trips, about 2 minutes a city; then experiments/city_spread_maps.py FOLDER
python experiments/leave_time.py               # the leave-time check, into green/leave.json
```

## Rules

1. `output/green/exam.json` was made once. Do not delete it and do not run the exam again. New ideas need new junctions.
2. `frozen.json` holds the fingerprints of the files the exam was taken with. Changing one of them breaks the link between code and result.
3. `output/green/` holds police records and stays private. `green/results.json` has no names.
4. Every rival gets the same traffic, second by second, and the same red limit.

## Files

`engine.c` simulator and controllers · `sim.py` its Python side · `places.py` junctions · `lab.py` helpers · `evolve.py` training · `tailor.py` one junction's own order and weights ·
`ceiling.py` the floor · `exam.py` rehearse, lock, score · `sumo_check.py` second simulator · `publish.py`, `site.py`, `allocator.html` documentation
