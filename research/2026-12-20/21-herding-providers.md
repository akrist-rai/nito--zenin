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

After the table above I also ran report 13's network (600 s / 780 s, capacity 55 each), same code, same 40 seeds, to see whether the gap size depends on my choice of capacities. Not tuned; one extra run. Reproduce with the named constant `R13_LINKS` in `experiments/herding_providers.py`: `python -c "from experiments.herding_providers import *; from experiments.herding_providers import _paired; r = measure(range(40), links=R13_LINKS); print({(m, k): round(_paired(r[m, k]['seconds'], r['central', k]['seconds'])[0], 2) for k in KS for m in ('blind', 'shared')})"` (paired % gap vs central; `fast` trip means are `fmean(r[m, k]['fast'])`).

| k | blind vs central | shared vs central | blind fast trips | shared fast trips |
|---:|---:|---:|---:|---:|
| 2 | +3.04% | +0.89 ± 0.40% | 68.0 | 61.9 |
| 4 | +47.28% | +0.30 ± 0.26% | 100.0 | 59.5 |
| 8 | +47.28% | +0.14 ± 0.09% | 100.0 | 54.9 |

(Central puts 55 of 100 on `fast` here.)

## What this shows, and what it does not

The direction in report 13 holds: blind providers cost more than the central allocator, and the shared ledger recovers nearly all of it (+0.19% at k=8, the same order as the +0.4% claimed, though on a different toy and mechanism, so not a replication of that figure). The `shared` mode assumes an ideal ledger: every provider sees every earlier provider's exact sampled counts instantly, without noise, delay or missing providers, and all riders follow the advice. With those assumptions it is close to sequential greedy allocation with perfect information, so +0.19% is a best case for the mechanism, not an estimate of what a real multi-provider ledger would achieve. The **size of the blind penalty does not reproduce**: +202% on my network and +47% on report 13's, against +11% claimed. The cause is visible in the `fast trips` column. At k=8 each blind provider has only 12-13 riders, which barely load the fast link, so the 20% detour allowance in `allocate` keeps all of them on `fast` and all 100 trips pile onto it; that is the full explanation only at k=8 (and at k=4 on report 13's network). At k=2 and k=4 on my network the cause is mainly that each provider ignores the others' load, so the shares add up to too many trips on `fast` (42 and 68 against 33 centrally). That is the herding mechanism in its extreme form (every provider makes the same locally sensible choice), but it is a product of this allocator's detour rule, the BPR curve and the demand size, so the headline percentage should not be quoted as a general figure. Report 13's +11% came from a different, noisier toy (reaction model, diurnal demand) that is not in this repo.

Further limits. Blind and central are deterministic here (the only randomness is which providers get the remainder trip), so their paired intervals are ±0.00: the blind gap is a property of the network and rule, not an estimate with sampling error. Only `shared` has seed variance. At k=1 `shared` is +0.61%, which includes the exploration floor and the sampling noise of drawing each rider independently. `shared` is not monotone in k: +0.61% at k=1, +0.66 ± 0.42% at k=2 and +0.71 ± 0.52% at k=4 are indistinguishable from each other, and only k=8 (+0.19 ± 0.16%) is clearly lower. One possible reason is that later providers see the sampled counts and correct earlier sampling error, but that would also predict gains at k=2 and k=4, which do not appear, so it does not obviously explain this pattern; it was not tested. Nothing here means the ledger is more accurate than central, which remains the reference with zero gap. The herding index is a dispersion measure: it is 0 for `blind` because every provider advises the same share, so it reads "no herding" while the realised share is badly wrong; a constant bias is invisible to it. The index for `shared` (about 2) probably reflects providers advising different shares as the ledger fills rather than instability; I did not check this within a single seed. Read the `fast trips` column for bias. The study uses two routes, single-link paths, one batch, assumed BPR parameters and no travel-time noise, non-adopters, ledger latency or incompleteness; it says nothing about magnitudes on a real network.
