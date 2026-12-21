# Sensitivity of the logit baseline to its temperature

**Everything below is simulated.** It comes from the synthetic replay in
`controllers/replay.py`, not from real traffic or real riders.

## Why this was run

The headline comparison of `coordinated` against `logit` riders (40 seeds from 100,
`theta_s = 30`) gave a saving of 0.18% in the delay scenario (coordinated better in
35 of 40 seeds), 0.84% with no event and 1.38% in the shift scenario. The `logit`
baseline has one assumed constant, `theta_s`. This note sweeps it.

## What theta means

`logit` splits riders over routes by `share(r) = softmax(-ETA(r) / theta_s)`.
`theta_s` is the number of seconds of travel-time difference that changes a rider's
odds of choosing a route by a factor of e (about 2.7). Small `theta_s` moves riders
toward the fastest route (they still spread somewhat, so this is not the `fastest`
policy). Large `theta_s` means riders barely respond to ETA and spread almost evenly.

**No real-data calibration of `theta_s` exists.** 30 s was an assumption. Nothing in
this repository estimates how real riders respond to ETA differences, so none of
the values below can be called the right one.

## Grid and method

- `theta_s` in 5, 10, 30, 60, 120, 300 seconds (fixed before running).
- Events: `delay`, `none`, `shift`. Seeds 100..139 (40 seeds). 36 trips per batch.
- Saving = per-seed `100 * (logit_minutes - coordinated_minutes) / logit_minutes`,
  averaged over seeds. Positive means `coordinated` uses fewer vehicle-minutes.
- The interval is a 95% block bootstrap over seeds (each seed is one block,
  2000 resamples, `experiments.metrics.paired_diff_ci`).
- The interval covers seed-to-seed variation only. It does not cover the model
  assumptions (the synthetic scenario, the logit form, the 36-trip demand).
- Reproduce with `python -m experiments.logit_sensitivity`. Theta 30 reproduces the
  earlier figures (0.18 / 0.84 / 1.38) unchanged; the default stays 30.0.

## Result (simulated; saving of coordinated over logit, %, with 95% interval)

| theta_s | delay | none | shift |
|---:|---|---|---|
| 5 | +5.22 [+5.12, +5.33] | +3.44 [+3.36, +3.52] | +2.49 [+2.42, +2.56] |
| 10 | +2.76 [+2.70, +2.82] | +1.79 [+1.73, +1.84] | +1.32 [+1.27, +1.37] |
| 30 | +0.18 [+0.13, +0.23] | +0.84 [+0.79, +0.88] | +1.38 [+1.33, +1.43] |
| 60 | **-0.05** [-0.10, +0.00] | +0.87 [+0.82, +0.91] | +1.84 [+1.79, +1.89] |
| 120 | +0.06 [+0.00, +0.11] | +1.04 [+1.00, +1.09] | +2.34 [+2.29, +2.40] |
| 300 | +0.16 [+0.10, +0.22] | +1.13 [+1.09, +1.18] | +2.49 [+2.43, +2.54] |

Delay scenario, seeds where `coordinated` beats `logit`: 40/40 at theta 5 and 10,
35/40 at 30, 15/40 at 60, 24/40 at 120, 32/40 at 300.

## Conclusion

- **The 0.18% delay headline is fragile.** It is small, and it sits next to a sign
  change: at `theta_s = 60` the delay saving is -0.05% (interval -0.10 to +0.00),
  with `coordinated` better in only 15 of 40 seeds. At 120 s the interval touches
  zero (+0.06%, 24 of 40 seeds). At 30 s and 300 s the interval excludes zero, but
  the size is under 0.2%. So in the delay scenario, for riders who respond to ETA
  with a temperature of about 30 to 120 s, `coordinated` and `logit` are
  statistically close to tied, and which one is ahead depends on the assumed value.
- **For sharply ETA-driven riders the saving is much larger** (2.8% at 10 s and
  5.2% at 5 s in the delay scenario), because those riders herd onto the same
  route, which is what coordination removes. The 0.18% therefore understates
  the case for small theta and sits in the flat, near-zero region (30-300 s), not
  at the high end.
- **With no event or a shift, the saving never changed sign** across the grid
  (0.84% to 3.44% with no event; 1.32% to 2.49% in the shift scenario) and the
  intervals exclude zero everywhere. Those two results are robust to `theta_s` in
  sign, though not in size.
- Because `theta_s` is uncalibrated, the honest reading is: coordinated riders are
  never clearly worse than logit riders in this simulation (the one negative cell
  is within noise), and are clearly better only where riders are very ETA-sensitive,
  where there is no disruption, or in the route-shift scenario. A claim of a specific
  saving over logit riders in the delay scenario should not be made from this
  simulation without first calibrating `theta_s` on real data.
