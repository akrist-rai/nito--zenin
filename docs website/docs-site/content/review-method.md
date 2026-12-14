---
title: Review methodology
description: The search scope, evidence standards and limits of the literature review.
group: Research
order: 24
---

Search date: 2026-12-14. Project at start: `428ac08`.

Question: What traffic forecasting and uncertainty service can a student evaluate credibly, train on free Kaggle compute, and expose through a free public API and documentation site? Under what additional evidence could forecasts support routing?

This is a broad, single-reviewer engineering scoping review, not an exhaustive systematic review or independent replication of published results. Separate metadata/abstract screening from full-text examination. Published improvements are authors' results under their protocols, not results for this repository.

Coverage: traffic forecasting baselines; graph, attention, state-space, and foundation models; missingness, calibration, shift, evaluation leakage; prediction versus intervention and routing; datasets; reproducibility; API and zero-budget hosting constraints.

Discovery sources: existing 53-entry bibliography (treated as unverified candidates), arXiv metadata and papers, author repositories, publisher/OpenReview/proceedings pages, and official service documentation. Queries and retrieval outcomes are stored alongside the evidence records. Inclusion depends on relevance to a design decision, not citation counts. Duplicate preprint/publication versions refer to one work.

Evidence levels: primary full text or official implementation examined; primary abstract/metadata screened; secondary discovery only; inaccessible/unverified. Only findings actually read can support a design claim. Numerical cross-paper rankings are excluded unless preprocessing, splits, targets, masks, horizons, and budgets match.

Implementation gate: complete the research synthesis, architecture decisions, evaluation protocol, API contract, and free-hosting plan before modifying runtime code. Existing synthetic experiments remain historical evidence. Do not start substantial local training or invent real-data validation. Publishing is explicitly authorized by the user, restricted to free services.
