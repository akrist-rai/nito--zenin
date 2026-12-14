---
title: Related projects
description: Useful precedents for traffic exploration, forecasting research and developer documentation.
group: Research
order: 27
---

## Traffic tools and research infrastructure

| Project | Why it is relevant | Boundary for this project |
|---|---|---|
| [theTraffic · Signals](https://www.thetraffic.in/signals) | A junction-oriented interface that makes mapped records, source coverage and review status explorable | Its Bengaluru records are separate from this synthetic forecasting network; no data is imported here |
| [SUMO](https://sumo.dlr.de/docs/) | A platform for traffic simulation and later intervention studies | A calibrated scenario is needed before drawing routing or signal-control conclusions |
| [DCRNN](https://github.com/liyaguang/DCRNN) | A reference for directed traffic forecasting and the METR-LA data workflow | Source preprocessing must be matched before claiming a reproduction |
| [BasicTS](https://github.com/GestaltCogTeam/BasicTS) | A common evaluation pipeline for forecasting models | Consistent splits and metrics matter as much as architecture comparisons |
| [STID](https://github.com/GestaltCogTeam/STID) | A strong, inexpensive identity-aware baseline | The local MLP is STID-inspired, with documented differences |
| [LargeST](https://github.com/liuxu77/LargeST) | A larger-scale traffic benchmark for future robustness studies | Full-scale experiments are beyond the initial free-compute budget |

## Interface and editorial references

The documentation takes cues from [Anthropic](https://www.anthropic.com/) and [Claude's developer documentation](https://platform.claude.com/docs/en/home): a clear opening, readable technical explanations and direct paths into usage. [TypeSafe's System One article](https://typesafe.ai/blog/introducing-system-one-models-and-jev) is a useful example of explaining a model through its interface, evidence and limitations.

The network explorer applies the object-by-object exploration pattern of theTraffic to a schematic synthetic example. It does not reproduce their map, reuse their data, or imply an affiliation. All visual components here use Astryx and project-specific graphics.

These are design and research references, not performance endorsements. The literature catalog provides the forecasting papers and states how deeply each was reviewed.
