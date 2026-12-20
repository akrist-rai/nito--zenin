---
title: Five-city study
description: Measured Indian bus speeds and the limits of traffic control inference.
group: Forecasting
order: 3
---

17 December 2026 · [System design](/docs/india-system/) · [City results](https://github.com/akrist-rai/nito--zenin/blob/main/research/2026-12-17/india-audit.json) · [Router replay](https://github.com/akrist-rai/nito--zenin/blob/main/research/2026-12-17/regime-report.json)

## What was measured

The collection used [Reclaim's stop-to-stop bus feed](https://api.reclaim.city/docs/#traffic-speeds) and OpenStreetMap control points. The new [private CPU notebook](https://www.kaggle.com/code/akristrai12/nito-india-traffic) completed two versions for Bengaluru. The watcher verified the results. Other cities ran locally. Pune's stale response failed the age check. No Kolkata data was substituted. No individual vehicle traces were collected.

The snapshots below span 11:22–11:32 IST. Values are medians over **sampled bus links**. The typical low hour compares the same links at each hour from 06 to 21 IST over the provider's seven-day profile. The 5,000-link request ceiling affected Chennai, Delhi and Hyderabad. Coverage, mode and collection times preclude ranking whole cities.

| City | Valid links | Median km/h | Median speed loss | Complete daytime profiles | Typical low hour and km/h |
|---|---:|---:|---:|---:|---:|
| Bengaluru | 4,160 | 19.1 | 21.2% | 3,498 | 18:00 · 14.8 |
| Chennai | 5,000 | 20.4 | 15.9% | 4,243 | 18:00 · 16.4 |
| Delhi | 4,995 | 21.0 | 20.3% | 3,363 | 18:00 · 16.6 |
| Hyderabad | 4,995 | 21.0 | 21.7% | 4,814 | 17:00 · 17.0 |
| Mumbai | 4,757 | 14.6 | 30.4% | 4,242 | 18:00 · 11.9 |

Bengaluru had 1,105 links classified as recurring slowdowns and 142 unusually slow links. A historical Bengaluru Traffic Police location fell within 100 m of 1,337 links. Its jam shares describe 1 August through 7 October 2026. Signal timing, lane occupancy and a crash cannot be identified from those figures. Across the same 3,498 links, the median fell from 26.1 km/h at 06:00 to 14.8 at 18:00. The next-hour profile was available for 4,057 links. Consecutive runs are ten minutes apart, so no disjoint hour pair exists yet. No Indian future error is claimed.

## Inferring places to inspect

Average precision (AP) ranks tagged positives among all eligible links over five geographic folds. Each table entry compares length-only trees with trees that also see hourly profiles. A useful model must outperform the baseline on both AP and precision in the top tenth. A 20% top-tenth precision floor was added after seeing weak Chennai results. These are exploratory comparisons. There was no independent survey of untagged roads.

| City | Links near signal nodes | Links near raised calming nodes | Signal AP | Calming AP |
|---|---:|---:|---:|---:|
| Bengaluru | 1,418 | 486 | .438 → .704 | .216 → .234 |
| Chennai | 1,146 | 102 | .430 → .514 | .028 → .039 |
| Delhi | 1,376 | 302 | .295 → .455 | .062 → .064 |
| Hyderabad | 1,476 | 4 | .413 → .567 | insufficient support |
| Mumbai | 2,399 | 142 | .712 → .774 | .027 → .087 |

Counts include any mapped node within 25 m. They are neither independent junction counts nor proof of what a driver encounters. The model produced 20 signal review candidates per city. No final bump list cleared the screening checks. In Bengaluru, among the top tenth of eligible links, the raised calming model matched map tags on 28.5%, below the length-only baseline's 29.1%. The earlier run had narrowly beaten the baseline. This reversal is evidence of instability. A verified field survey covering tagged, untagged, high- and low-ranked links is the appropriate next test.

## A concrete corridor comparison

For the 11:32 Bengaluru snapshot, Millers Road to Shankar Mutt used stop keys `6JyC6CHp` and `dmQasLhF`. This is an illustrative connected pair selected to show differing objectives.

| Objective | Distance | Bus-time proxy | Petrol scenario |
|---|---:|---:|---:|
| Minimum time | 13.823 km | 53 min 28 s | ₹44.40 |
| Minimum distance | 13.619 km | 62 min 03 s | ₹44.90 |
| Minimum modelled fuel | 13.626 km | 61 min 13 s | ₹42.97 |

At the [stated assumptions](/docs/india-system/), trading 7 min 45 s for ₹1.43 is a small benefit that could disappear under different vehicle or idle assumptions. The graph can miss streets, turns and viable alternative routes. These results do not establish real savings.

## When to pay for ST-Mamba

The comparison fixes both exported experts, the same chronological validation segments, labels and missingness policy used in [the first router study](/docs/route-study/). Only 373 windows allowed both models. An additional 305 required the MLP, 145 failed coverage and 11 had no labels. Overlapping windows are correlated. The final test split is still sealed.

| Selection policy | ST-Mamba calls out of 373 | MAE on eligible windows, mph | MAE over all 678 scored windows, mph |
|---|---:|---:|---:|
| Always MLP | 0 | 2.0452 | 2.5323 |
| Always Mamba when eligible | 373 | 2.0403 | 2.5296 |
| Existing XGBoost | 82 | 2.0268 | 2.5222 |
| Extra speed-transition features | 84 | 2.0253 | 2.5214 |
| 2% onset rule | 33 | 2.0318 | 2.5249 |

The expanded gate improved eligible MAE by only 0.00145 mph at two extra Mamba calls. There is no basis here to declare a reliable win. The onset rule cut calls by 59.8% against the original gate while increasing eligible MAE by 0.00504 mph. All three bundles were loaded and tested through the API. No deployed default was changed.

### Measured CPU cost

A [single interleaved replay](https://github.com/akrist-rai/nito--zenin/blob/main/research/2026-12-17/policy-latency.json) on this x86-64 host measured selection and ONNX forward execution with one inference thread after five warmups per expert. The runner checked that each serving policy chose Mamba exactly as many times as in the accuracy audit. HTTP handling, serialisation, startup and energy use were outside this test.

| Policy | Mean ms | Median ms | 95th percentile ms |
|---|---:|---:|---:|
| MLP alone | 0.63 | 0.62 | 0.72 |
| ST-Mamba alone | 29.93 | 29.69 | 30.88 |
| Original XGBoost | 7.35 | 0.91 | 30.44 |
| Expanded XGBoost | 7.91 | 1.19 | 30.78 |
| Onset rule | 3.37 | 0.70 | 29.87 |

The onset rule reduced mean time by 54% against the original gate. The slowest 5% still include Mamba. For a strict response-time budget, the MLP alone had the lowest measured tail time. For a lower average compute budget with most of the gate's accuracy benefit, the onset rule is the most promising candidate. Repeat on the target hardware with realistic concurrency before making a service guarantee.

```bash
python -m scripts.benchmark_policies traffic.npz output/kaggle/traffic-router-{v1,regime,onset}
```

## Research behind the choices

- [theTraffic signals](https://www.thetraffic.in/signals) and [methodology](https://www.thetraffic.in/methodology) informed the distinction between mapped controls, reviewed records and estimates. This project uses independent data and does not import signal timings or assume a green wave.
- [OpenStreetMap traffic signals](https://wiki.openstreetmap.org/wiki/Tag:highway%3Dtraffic_signals) and [traffic calming](https://wiki.openstreetmap.org/wiki/Key:traffic_calming) define the source tags. The raised calming category aggregates bump, hump, table and cushion nodes. The southern map came from [Geofabrik](https://download.geofabrik.de/asia/india/southern-zone.html), with Delhi and Mumbai via Overpass. Map data © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). Inspect source terms before redistributing any derived database or bus data.
- [FHWA traffic performance measures](https://www.fhwa.dot.gov/policyinformation/pubs/traffic-data-applications-highlights/traffic-data-for-operations.cfm) motivate reference travel time and delay. The specific reference here is the feed's high percentile of typical bus speeds. [FHWA guidance on saturated signals](https://ops.fhwa.dot.gov/publications/fhwahop09008/guidance.htm) explains why residual queues matter. [Indian heterogeneous intersection research](https://www.sciencedirect.com/science/article/pii/S2352146517305173) highlights vehicle composition and saturation flow. Without approach flows, discharge rates and signal plans, we do not back-calculate queue length, capacity or cycle timings from a bus median.
- [2025 research on signal phase and timing](https://www.sciencedirect.com/science/article/pii/S0968090X25003286) uses vehicle trajectories. [Nericell in Bangalore](https://www.microsoft.com/en-us/research/publication/nericell-rich-monitoring-of-road-and-traffic-conditions-using-mobile-smartphones/) and [2025 smartphone road anomaly work](https://ieeexplore.ieee.org/document/11072341/) use measurements such as acceleration. A one-hour median discards stop positions and vertical impacts. The review list prioritises collection of independent evidence.
- [FASTSim](https://www.nlr.gov/transportation/fastsim) and [NREL's physical vehicle model](https://www.nrel.gov/docs/fy21osti/71796.pdf#page=22) motivate separating rolling, drag and acceleration work. The compact petrol equation omits drivetrain maps, gradients and drive cycles. It has not been validated against local fuel logs.
- The prior [forecasting research synthesis](/docs/research/) covers the graph and sequence model alternatives. The [current validation study](/docs/benchmark/) and the controlled replay above are the basis for retaining simpler policies.

## Reproduction and boundaries

Run the [collection and model commands](/docs/india-system/). The linked JSON reports preserve the measured aggregates and canonical input fingerprints. The live API changes between runs. Private per-link snapshots, Kaggle downloads and ONNX bundles are excluded from source control and the training source ZIP. No extra GPU training, live traffic control, public deployment or indefinite cloud scheduling is enabled.
