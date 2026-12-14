---
title: Roadmap
description: Four phases ordered by dependency, each behind a pass-or-fail gate, plus the main risks.
group: Research
order: 12
---

:::warning
Historical scope: this page describes the earlier synthetic experiments or design. The System design and Experiment protocol pages define the current direction. Real-data validation is still pending.
:::


Phases are ordered by dependency, not scaled to dates. Each gate is a pass or fail test on held-out data. Stop at a gate that fails, because the next phase would rest on nothing.

{{figure:roadmap}}

## Risks

| Risk | Why it matters | Mitigation |
|---|---|---|
| Real data is not in the sandbox | Every number so far is synthetic | Download the METR-LA files and run the loader already in the repo |
| Gains vanish on real data | The synthetic world is easy; the static graph gained only 0.05 mph at 60 minutes | Phase 1 gate: nothing later until v2 beats v1 on real data over 3 or more seeds |
| Herd effect | Better forecasts did not beat reactive routing, even an oracle | Optimal split and ignoring-driver tests in phase 3 |
| Simulator is simple | A BPR-style slowdown may not reflect real traffic | Cross-check one scenario in an external simulator |
| Over-building | Foundation models and diffusion cost weeks | Keep them as baselines or later work |
| Description quality | Some literature summaries come from abstract-level reading | Open those papers before citing them |

## Do this first

1. Run v1 on real METR-LA and record the numbers.
2. Retest node and time embeddings with a longer budget, and keep the conformal wrapper.
3. Compare against a graph-free STAEformer-style baseline, since several recent papers say it is hard to beat.
