# Multi-provider herding: central vs blind vs shared ledger

Reproduce: `python -m experiments.herding_providers` (under a second). Tests: `tests/test_herding_providers.py` (20 seeds).

Report 13 §1.3 / §1.5 claimed, from a toy not re-run in this repo, that 8 independent apps cost about +11% over one central allocator while a shared ledger with damping, a floor and per-rider sampling costs about +0.4%. This note re-runs that idea with the repo's own `allocate`, `Link` (BPR 0.35 (q/c)^2) and `network_seconds`.

## Setup (fixed before any result was seen)

- Network: two single-link routes, one batch of 100 trips. `fast` 600 s free flow, capacity 30; `slow` 780 s, capacity 70.
- `central`: one `allocate` over the whole batch.
- `blind`: the batch is split evenly over k providers (remainder to a seeded random subset); each runs `allocate` on its own riders, alone; counts are added.
- `shared`: providers go in turn; each sees earlier providers' *sampled* trips as `Link.background`, runs `allocate`, floors its shares (eps = 0.02), damps them towards the previous round's advised shares (lambda = 0.5, first round undamped) and samples a route per rider (`assign_riders`).
- 40 seeds (0-39). "vs central" is the paired per-seed percentage difference in network seconds, mean ± 1.96 standard errors. Parameters were not changed after seeing results.

## Result (the pre-declared network)

| k | mode | mean network s | vs central (paired, %) | mean fast trips | herding index (advised fast share) |
|---:|---|---:|---:|---:|---:|
| 1 | central | 97202 | +0.00 ± 0.00 | 33.0 | 0.00 |
| 1 | blind | 97202 | +0.00 ± 0.00 | 33.0 | 0.00 |
| 1 | shared | 97798 | +0.61 ± 0.29 | 34.2 | 0.00 |
| 2 | central | 97202 | +0.00 ± 0.00 | 33.0 | 0.00 |
| 2 | blind | 98598 | +1.44 ± 0.00 | 42.0 | 0.00 |
| 2 | shared | 97842 | +0.66 ± 0.42 | 37.5 | 0.73 |
| 4 | central | 97202 | +0.00 ± 0.00 | 33.0 | 0.00 |
| 4 | blind | 140953 | +45.01 ± 0.00 | 68.0 | 0.00 |
| 4 | shared | 97894 | +0.71 ± 0.52 | 38.5 | 2.13 |
| 8 | central | 97202 | +0.00 ± 0.00 | 33.0 | 0.00 |
| 8 | blind | 293333 | +201.78 ± 0.00 | 100.0 | 0.00 |
| 8 | shared | 97382 | +0.19 ± 0.16 | 33.2 | 2.33 |

The herding index uses `controllers.splitting.herding_index` on the pooled advised `fast` share (all rounds, all seeds) with n = trips / k riders per provider.

## Post-hoc sensitivity (not used by the tests)

After the table above I also ran report 13's network (600 s / 780 s, capacity 55 each), same code, same 40 seeds, to see whether the gap size depends on my choice of capacities. Not tuned; one extra run.

| k | blind vs central | shared vs central | blind fast trips | shared fast trips |
|---:|---:|---:|---:|---:|
| 2 | +3.04% | +0.89 ± 0.40% | 68.0 | 61.9 |
| 4 | +47.28% | +0.30 ± 0.26% | 100.0 | 59.5 |
| 8 | +47.28% | +0.14 ± 0.09% | 100.0 | 54.9 |

(Central puts 55 of 100 on `fast` here.)

## What this shows, and what it does not

The direction in report 13 holds: blind providers cost more than the central allocator, and the shared ledger recovers essentially all of it (+0.19% at k=8, close to the +0.4% claimed). The **size of the blind penalty does not reproduce**: +202% on my network and +47% on report 13's, against +11% claimed. The cause is visible in the `fast trips` column. Each blind provider has only 12-13 riders, which barely load the fast link, so the 20% detour allowance in `allocate` keeps all of them on `fast`; at k=8 all 100 trips pile onto it. That is the herding mechanism in its extreme form (every provider makes the same locally sensible choice), but it is a product of this allocator's detour rule, the BPR curve and the demand size, so the headline percentage should not be quoted as a general figure. Report 13's +11% came from a different, noisier toy (reaction model, diurnal demand) that is not in this repo.

Further limits. Blind and central are deterministic here (the only randomness is which providers get the remainder trip), so their paired intervals are ±0.00: the blind gap is a property of the network and rule, not an estimate with sampling error. Only `shared` has seed variance. At k=1 `shared` is +0.61%: that is the price of the exploration floor and sampling noise with nothing to coordinate. The herding index is a dispersion measure: it is 0 for `blind` because every provider advises the same share, so it reads "no herding" while the realised share is badly wrong; a constant bias is invisible to it. The index for `shared` (about 2) mostly reflects providers deliberately advising different shares as the ledger fills, not instability. Read the `fast trips` column for bias. The study uses two routes, single-link paths, one batch, assumed BPR parameters and no travel-time noise or non-adopters; it says nothing about magnitudes on a real network.
