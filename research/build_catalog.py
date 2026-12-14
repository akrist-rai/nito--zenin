"""Build the public metadata catalog from cached arXiv metadata (no abstracts)."""
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
DIR = ROOT / 'research/2026-12-14'
candidates = json.loads((DIR / 'candidates.json').read_text())
if not (DIR / 'metadata.json').exists():
    raise SystemExit('The raw arXiv cache is intentionally not published. catalog.json and bibliography.md are the public outputs; restore metadata.json from the arXiv query recorded in search-log.md to regenerate.')
metadata = {re.search(r'(\d{4}\.\d+)', x['id'])[1]: x for x in json.loads((DIR / 'metadata.json').read_text())}
ids = candidates['existing_ids'] + list(candidates['additional_candidates'].values())
notes = '''Graph attention and Mamba combination; compare only within a matched evaluation pipeline.
Graph selective state-space architecture; motivates graph and temporal ablations.
Attention plus Mamba; motivates testing whether both components are necessary.
Joint space-time sequence modeling; sensor ordering needs explicit evaluation.
Spatial and temporal Mamba variants; use as architectural context, not proof of local implementation superiority.
Multivariate forecasting; extra channels require reliable inference-time availability.
Efficient graph propagation and attention; benchmark actual CPU latency before selection.
Adaptive embeddings with transformers; strong challenger when compute permits.
Pattern-aware forecasting; compare under identical data splits and preprocessing.
Graph-aware attention; requires defensible topology and manageable memory.
Large traffic benchmark; defer full-scale experiments until smaller datasets are reproducible.
Regularized adaptive graph modeling; relevant to graph sparsity and scalability.
Region-based forecasting; future option for larger sensor networks.
Foundation-model research agenda; useful context rather than a deployable baseline.
Universal spatiotemporal pretraining; assess transfer data and training costs.
Urban foundation model; verify access and inference budget before considering reuse.
Diffusion transformer for multiple urban tasks; defer costly generative inference.
Urban-model survey; maps broader tasks beyond this forecasting release.
LLM-based urban prediction; defer large language backbones under the free-compute budget.
Time-series foundation model; pretrained comparison requires contamination checks.
Foundation-model calibration study; point accuracy does not establish uncertainty quality.
Benchmarking requirements; audit overlap and preprocessing before cross-model comparisons.
Spectral diffusion forecasting; probabilistic alternative with additional sampling cost.
Diffusion forecasting on graphs; compare coverage and runtime, not just point error.
Diffusion imputation; offline reconstruction must not introduce future information into forecasts.
Diffusion-based probabilistic traffic modeling; defer until simple uncertainty baselines are evaluated.
Causal graph and conformal modeling; graph assumptions and dependence need scrutiny.
Incident-aware intervals; requires incident labels available at forecast time.
Adaptive spatiotemporal intervals; evaluate delayed feedback and regional coverage.
Weather-aware travel-time intervals; weather availability and target units differ from sensor speeds.
Graph attention for signal control; a different action space from forecasting.
Pressure-based control; include simple controllers before complex reinforcement learning.
Attention for signal control; requires a calibrated traffic simulator.
Cross-simulator control evaluation; relevant only after the forecasting release.
Movement-level signal control; needs movement and intersection data absent here.
Hierarchical signal control; outside the first public API scope.
Signal-control survey; separates prediction research from intervention claims.
Routing advice can worsen congestion under modeled conditions; forecast accuracy alone is insufficient.
Adaptive routing under uncertainty; evaluate network feedback and compliance.
Coordinated routing; needs a validated road network and intervention evaluation.
Sparse-observation imputation; benchmark realistic missingness patterns.
Graph recurrent imputation; distinguish retrospective reconstruction from causal deployment.
Delay-aware imputation; investigate lag assumptions and future-data access.
Test-time adaptation; prevent label leakage and measure rollback behavior.
Spatially varying adaptation; consider only after a frozen model is stable.
Topology evolution; changing sensor networks need explicit remapping and evaluation.
Long-horizon traffic data; potential drift benchmark beyond the initial task.
Residual correction; delayed labels and online evaluation must be specified.
Evolving traffic networks; future stress test for fixed-sensor model limits.
Generative spatiotemporal pretraining; defer large pretraining workloads.
Self-supervised traffic representations; compare added cost against supervised baselines.
Parameter-efficient adaptation; a possible later transfer-learning experiment.
Continual travel-time learning; target and lifecycle differ from fixed-network speed forecasts.
Directed diffusion recurrent baseline; source of the standard METR-LA data protocol.
Adaptive graph plus temporal convolution; useful graph-learning challenger.
Spatiotemporal graph convolutions; classical baseline for graph value.
Adaptive graph recurrence; compare against a fixed adjacency ablation.
Multivariate learned graph forecasting; graph discovery is not road-topology discovery.
Spatiotemporal attention; evaluate memory and latency on the target network.
Identity-aware MLP; motivates a cheap, strong baseline before more complex models.
Linear forecasting baselines; check whether complexity earns its compute cost.
Patch-based transformer; relevant to longer-history experiments.
Inverted transformer; alternative treatment of variates and time.
MLP mixing; another low-cost baseline family.
Pretrained probabilistic forecasting; checkpoint reuse needs overlap and resource audits.
Pretrained decoder forecasting; optional transfer baseline, not local pretraining.
Universal forecasting; compare target support, licensing and inference budget.
Dense encoder forecasting; reinforces the need for strong simple baselines.
Selective state-space modeling; hardware performance claims require direct measurement here.
Structured state-space duality; future implementation option after parity and budget checks.
Conformalized quantile regression; calibration must be separate from model selection.
Adaptive conformal inference; its guarantee does not automatically transfer to clipped delayed variants.
Time-series prediction intervals; examine dependence assumptions and ensemble cost.
Conformal beyond exchangeability; quantify limitations under dependent or shifting data.
Weighted conformal prediction; assumes suitable distribution-shift weights.
Deep ensembles; uncertainty baseline with multiplied training and serving costs.
Classification calibration; useful conceptual context but not a regression-coverage theorem.
Decision-focused prediction; decision utility requires a specified downstream optimization problem.
Model cards; document intended use, evidence and limitations with every release.
Datasheets; record provenance, licensing, missingness and dataset transformations.
Traffic foundation modeling; consider a frozen transfer comparison only when feasible.
Unified forecasting evaluation; pipeline consistency is essential for credible comparisons.'''.splitlines()
assert len(ids) == len(notes) == 82
selected = {'2208.05233','2310.06119','2308.10425','2106.00170','1905.03222','2202.13415','2604.13453','2303.17923','2306.08259','2312.00752'}
rows = []
for i, (pid, note) in enumerate(zip(ids, notes)):
    m = metadata[pid]
    if i < 13: cluster = 'Traffic models'
    elif i < 22: cluster = 'Foundation'
    elif i < 30: cluster = 'Uncertainty'
    elif i < 40: cluster = 'Control'
    elif i < 53: cluster = 'Adaptation'
    elif i < 64: cluster = 'Baselines'
    elif i < 67: cluster = 'Foundation'
    elif i < 70: cluster = 'Baselines'
    elif i < 77: cluster = 'Uncertainty'
    elif i == 77: cluster = 'Control'
    elif i < 80: cluster = 'Reproducibility'
    elif i == 80: cluster = 'Foundation'
    else: cluster = 'Reproducibility'
    rows.append(dict(n=i+1, cluster=cluster, title=m['title'], authors=m['authors'], by=', '.join(m['authors'][:3])+(' et al.' if len(m['authors']) > 3 else ''), when=m['published'][:4]+' (arXiv)', what=note, arxiv=pid, version_url=m['id'].replace('http:', 'https:'), review='Selected full-text sections' if pid in selected else 'Metadata and abstract/excerpt screening'))
(DIR / 'catalog.json').write_text(json.dumps(rows, indent=2, ensure_ascii=False)+'\n')
(ROOT / 'docs website/docs-site/src/lib/research-catalog.json').write_text(json.dumps(rows, ensure_ascii=False)+'\n')
(DIR / 'bibliography.md').write_text('# Verified literature catalog\n\n82 metadata records; selected-section review for pivotal papers, not 82 full-text reviews. Years denote first arXiv submission, not a claim of peer review. Retrieved 2026-12-14.\n\n'+'\n\n'.join(f"{p['n']}. **[{p['title']}]({p['version_url']})** — {', '.join(p['authors'])}. {p['when']}.\n\n   Relevance: {p['what']} Review depth: {p['review']}." for p in rows)+'\n')
print(f'Wrote {len(rows)} verified records; no abstracts copied.')
