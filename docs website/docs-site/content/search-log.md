---
title: Sources & search log
description: A traceable record of queries, retrieval and source verification.
group: Research
order: 25
---

Date: 2026-12-14. This log records exploratory searches, not an exhaustive database search or PRISMA count.

| Source | Query / retrieval | Purpose |
| --- | --- | --- |
| Existing project bibliography | 53 arXiv IDs in `src/lib/papers.ts` at `428ac08` | Candidate discovery; prior summaries were not treated as verified evidence. |
| Web search | `traffic forecasting strong baselines STID STAEformer graph neural networks Mamba benchmark` | Baselines and architectural alternatives. |
| Web search | `traffic forecasting foundation models spatial temporal distribution shift conformal prediction` | Generalization and reliability. |
| Web search | `Spatial-Temporal Identity traffic forecasting STID 2022 arxiv` | Simple identity-aware models and original source. |
| Web search | `Diffusion Convolutional Recurrent Neural Network 1707.01926` | Directed graph forecasting and original datasets. |
| Web search | `Graph WaveNet 1906.00121` | Adaptive graph comparator. |
| Web search | `BasicTS fair time series forecasting benchmark traffic` | Evaluation consistency. |
| arXiv API | `https://export.arxiv.org/api/query?id_list=<82 IDs in candidates.json>&max_results=100` | 82 records returned; titles, authors, dates and abstracts retrieved. |
| arXiv full text, selected sections | STID §3–4; BasicTS+ §IV; STAEformer §3–4; ACI §2 and boundary discussion; CQR §1–4; conformal beyond exchangeability §4 discussion; FAST §III; route-recommendation analysis §4; LargeST experimental/resource sections | Pivotal design evidence. This does not mean every appendix or result was independently checked. |
| Official implementations | DCRNN; STID; BasicTS; STAEformer (one web retrieval failed) | Implementation and dataset entry points, not reproduced benchmark runs. |
| Official hosting documentation | GitHub Pages limits; Render Free; Hugging Face Spaces and ZeroGPU; Vercel Hobby/Python | Current zero-budget hosting feasibility. |
| Official simulator documentation | SUMO | Future control-study requirements. |

`catalog.json` and `bibliography.md` contain derived citation metadata and short relevance notes. Raw API XML and abstracts are cached locally and excluded from publication. The report distinguishes selected-section review from abstract/excerpt screening. Bibliographic identity was checked; most venue/acceptance claims were not independently verified, so the catalog uses arXiv publication years rather than inherited venue labels.

Corrections to inherited summaries include using full retrieved titles for TEAM, UrbanDiT, Toto and the time-series leakage paper; treating signal control, route assignment, demand, flow and speed as distinct tasks; and removing unqualified percentage improvements from the public catalog. Quantitative findings are not transferred across incompatible benchmarks.
