---
title: Adaptive forecasting
description: When to use a daily pattern, a graph or a selective state model.
group: Forecasting
order: 1
---

**Decision record · 17 December 2026 · written before implementation**

## Decision and success criteria

The application needs a speed estimate for each directed link in the next hour and an explanation of which evidence supported it. A city can be quiet while one junction backs up. Choose at link level, keep a cheap reference for every eligible link and let a learned selector spend extra compute where it predicts enough improvement. Evaluate both speed error and errors during abnormal hours. A model with the lowest overall error can still miss the events people care about.

We have measured Indian bus movements with changing coverage and an independent five-minute Los Angeles benchmark. A graph of 207 US locations cannot represent several thousand changing Indian stop pairs. Learn shared functions of local histories and neighbouring observations, so no permanent embedding for every road or fixed node order is needed. Train separately within each city. The default application uses its own city's evidence.

### Alternatives considered

| Option | Advantage | Problem or decision |
|---|---|---|
| Fixed hourly median | Cheap, interpretable and already available | Keep it as the cold-start reference. It misses unusual days. |
| Always repeat the latest measurement | Tracks sustained disruption | Often projects rush hour past its end. Keep it as a competing baseline. |
| Local MLP | Learns the change from this hour to the next | Cannot see nearby queues. It should compete on ordinary roads. |
| One graph network everywhere | Can recognise upstream slowdowns | Sparse neighbouring observations or unrelated branches can hurt. Provide support counts and compare to the local model. |
| Dense network-wide attention and Mamba | Rich spatial and temporal interactions | Dense pair comparisons scale poorly. Retain it for the original small fixed network. |
| Average every model | Easy to implement | Always runs every expert, even for a quiet street. Keep an offline ensemble as a comparator. |
| Hard anomaly threshold | Reproducible and cheap | A low absolute speed can be routine. A large deviation does not guarantee the sequence model will win. Compare with a rule using a relative drop. |
| Learned cost-aware selector | Can prefer different experts on different links | Requires independent expert errors. Use a later training block for routing and a final disjoint block for evaluation. |

A learned gate with an explicit fallback is the strongest design candidate under these constraints. Which expert wins remains an empirical question. The design deliberately allows a single baseline to beat the whole system. Keep a failure in the results.

## Collection, clocks and observations

1. Use Reclaim's observed stop-pair bus movements, with at least three buses, acceptable geometry and fresh source time. Preserve source time separately from collection time. The trailing 60-minute speed already includes time at stops and signals. Map points and police history are distinct evidence layers.
2. Save each accepted snapshot exactly once. Each compact history entry contains city, source instant, collection instant and a dictionary keyed by directed link ID. Values are observed speed, distance, reference speed, current typical speed, support and next typical speed **as known then**. The next profile value is a calendar reference available at issue time. Never look it up in a later feed.
3. Only form labels when the later observation is 60 to 80 minutes after the earlier source and its entire trailing hour follows collection. Skip gaps, duplicates, links that change length, missing values and mismatched cities. The target is a later rolling-hour median. This tolerance accommodates the provider's update cadence. It introduces some lead-time variance.
4. Build directed graph messages for each observed link A→B. Incoming neighbours end at A. Outgoing neighbours start at B. Subtract the immediate reverse B→A where possible. Assign zero messages plus missing indicators when neighbours are absent. This is a topology of connected bus corridors. It cannot establish legal turns or causal queue propagation.
5. Keep links on the same issue time together when splitting. History inside each partition must be causal. Leave a boundary between expert fitting, router fitting and evaluation so a target cannot reappear as a training or validation input across partitions. Do not use the final METR-LA test split.

## A recurring level plus a residual

Let b be the typical speed for the target hour. The learning target is the correction y − b. A zero correction gives the ordinary hourly reference. Current residuals compare speed with the typical speed for the **current** hour. Inputs include support, current and next typical speeds, a speed ratio, signed deviation, length, time of day, missingness and changes over several observations. Shared scale factors convert the model's inputs to comparable ranges. The public application reports km/h.

Use an absolute drop and a fractional drop together. Mark a future slowdown for evaluation when speed is at least 3 km/h and 25% below the supplied typical value. Also measure large positive deviations. These labels are available after the fact for training and error analysis only. Keep errors on normal examples visible. An unexpected speed is evidence of a deviation, never proof of an accident, pothole or light phase.

### Expert bank

- **Profile and persistence** provide zero-training alternatives.
- **Local MLP** learns a robust residual from the link's own measurements and clock. It can learn that a slow segment normally recovers at the end of a peak.
- **Directed GNN with MLP readout** sends current residual and support messages through incoming and outgoing stop groups separately. A shared nonlinear update combines neighbour aggregates with local features and predicts a correction. This one-hop mean aggregation is a simple graph neural network. Its cost grows with observed connections rather than every possible road pair.
- **Boosted residual trees** capture thresholds and interactions on the same observable features. They supply a strong CPU comparison for nonlinear tabular data.
- **Spatial Mamba** takes a short ordered sequence of these local and directed graph features. Each step is projected into a latent vector. A causal convolution extracts short changes. A selective state update can preserve or discard earlier observations depending on the inputs. A readout maps the final state to a speed correction. Give unusually large residuals extra weight during training. Reuse the existing selective scan with a sparse graph front end. Keep the original full ST-Mamba as an independent fixed-network experiment.

Train the heavy expert on ordinary and exceptional periods. Training exclusively on extreme errors can cause it to predict an event every time it runs. A short or interrupted history should make that expert ineligible. Separate speed estimation from identifying suspected physical infrastructure.

### What the selector learns

Replay all fitted experts on a later block. For each expert learn a tree-based estimate of the avoidable error compared to the profile, conditional on information available at issuance. Use an estimated advantage in km/h because winning a near tie is less important than avoiding a large mistake. Deduct an explicit cost allowance from the expensive expert. Choose the largest positive net advantage, otherwise retain the reference. This is a mixture of experts with one selected output. It makes a classification decision through estimated cost instead of voting on winner labels.

During inference group rows by choice and run only the requested expert for its selected links. Log the policy, assigned model, observation support and fallback reason. Compare the actual routed predictions against offline replay. A whole-city decision and an all-expert ensemble can hide expensive work. Report the fraction of links that actually run Mamba.

| Situation | Expected behaviour |
|---|---|
| No reliable history | Show a labelled calendar estimate when present, otherwise unknown. |
| Stable repeatable peak | Baseline or small learned correction, subject to measured gain. |
| Local deviation with normal neighbours | Let local evidence compete against persistence and trees. |
| Several connected links deteriorate together | Offer graph and temporal corrections. Nearby streets that do not connect are excluded. |
| Abrupt isolated drop on scant observations | Show support. Do not assume the sequence expert will help. |
| Queue clears | Judge recovery by time, changes and downstream evidence. |
| Stale data, disconnected endpoints or unavailable reference | Show the snapshot age or coverage error. Never draw a straight line as a computed route. |

## Validation and activation

Start with the existing profile-first fallback and the earlier 24-pair residual comparison. Require at least 72 usable hourly transitions for the adaptive candidate, with minimum example counts per block. Use approximately 60% of times for expert learning, 20% for the selector and 20% for policy comparison, with boundary purges. Hold out whole times, even if several thousand links are observed simultaneously. The number of independent hours matters more than the apparent number of rows.

Measure absolute speed error overall, in ordinary conditions and during outliers. Report coverage, model shares and a hindsight oracle as a diagnostic. To activate routing require meaningful overall improvement over the better simple baseline and no outlier regression against that reference. Retain an explicit cold-start policy. Several consecutive weeks and a separate future audit are still needed to call a model reliable. Selecting on a validation block makes that block unsuitable for a final unbiased performance claim.

Exercise the learning path immediately on the prepared METR-LA archive. Aggregate to an hourly speed in km/h, estimate recurring levels from an earlier period only and use the provided directed adjacency. Keep this replay isolated from Indian predictions. Report whether the learned gate improves on the simpler candidates. Also test failures with small deterministic fixtures. Do not manufacture consecutive historical Indian days from seven-day typical profiles.

## Delivery and route calculations

The local collector and private Kaggle CPU collector share parsing, archive and evidence logic. The machine with the archive can train the adaptive policy. A one-off notebook with one observation cannot validate temporal dynamics. Keep the original resumable GPU path separately selectable. Output a timestamped snapshot with per-link predictions, model decisions and a summary of validation support. The application consumes the snapshot without making the browser load neural weights.

The documentation site remains a searchable manual with architecture, reproducible experiments, operational guidance and limitations. The separate application has an interactive geographic basemap, city selection, stop search, map picks, selectable traffic overlays, route comparisons and an inspectable forecast for a selected link. Use measured geometry and directional stop IDs. Search minimum total seconds, distance and estimated fuel over the same supported links. Recompute link costs when the user switches between the observed hour, forecast and calendar conditions. State the petrol assumptions. Keep any external street-routing option separate, clearly identify its source and send coordinates only following an explicit user action. Do not represent bus paths as car navigation.

## Research references

- [Traffic forecasting trends and guidelines](https://academic.oup.com/tse/article/5/3/tdac058/6955836) discusses recurring patterns and abrupt transitions.
- [Expert-wise sparse routing for traffic prediction](https://www.sciencedirect.com/science/article/pii/S0140366426002252) motivates regime-dependent routing. This design uses a single local archive, with no federated learning.
- [Mamba selective state spaces](https://arxiv.org/abs/2312.00752) motivates input-dependent temporal memory.
- [Reclaim traffic measurements](https://api.reclaim.city/docs/#traffic-speeds) define the bus observation window and profile.
- [OpenStreetMap attribution](https://www.openstreetmap.org/copyright) and the [OSRM HTTP interface](https://project-osrm.org/docs/v26.5.0/http) define map attribution and route geometry conventions.

## Decision after the first replay

The initially unweighted router reduced overall MAE to 4.224 km/h but recorded 17.942 km/h on outliers, behind persistence at 15.743. It correctly failed the activation test. Before implementing another candidate, the revised hypothesis is that outlier errors also need more influence during **selector** training. Test a fourfold weight on unusual outcomes only in the independent gate-fitting block. Preserve the original report. Repeat across three neural seeds and disclose reuse of the same validation period. Neither true future deviations nor weights are features available at prediction time.

## How to choose a weight for a new city

All three fourfold trials still missed the outlier requirement. A fixed multiplier assumes cities have the same event prevalence. Use a separate internal time split in the selector period to compare 1, 4, 12 and 32. Fit only on the earlier portion, purge one transition and replay on the remainder. Select the lowest overall error among settings meeting the reference outlier error. When none pass, prefer lower outlier error for the candidate and still enforce the independent final activation check. Use the full selector block to refit that candidate. This addition is exploratory because the design was revised after seeing the first results. Report every trial.
