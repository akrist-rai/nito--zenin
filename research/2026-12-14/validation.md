# Implementation validation

Checks performed on 2026-12-14. Final Python suite: 31 passed, 1 CUDA test skipped; four warnings concern the intentionally selected legacy ONNX exporter. These establish implementation behavior, not real-traffic predictive accuracy.

- Existing synthetic model exported to ONNX; three deterministic cases with 0%, 10% and 30% missingness passed PyTorch parity at atol 0.001 mph and rtol 0.0001. Largest point difference: 0.0000153 mph.
- API contract tested for valid predictions, unknown model/network, sensor order, missing data, finite physical bounds, timestamp alignment, body limits, rate limits, optional API key, CORS, checksum tampering and unavailable artifacts.
- Full-state CPU resume produced exactly the same tensors and validation score as an uninterrupted two-epoch tiny synthetic run.
- Linear and identity-aware MLP candidates passed forward/backward and ONNX/runtime smoke tests.
- The loader test preserves directed graph weights, a causal missing-value convention, timestamp metadata and source-zone calendar features. It caught and fixed a pandas timestamp-resolution assumption and object-array serialization issue.
- CUDA parity is explicitly skipped locally; run it on Kaggle before claiming GPU-to-CPU equivalence on that hardware.
- The Kaggle notebook's code cells compile. A real Kaggle execution and real-data model evaluation are pending.
- Next.js static export built successfully; Astryx doctor passed with zero failures and zero warnings after consolidating package-manager configuration.
- Chromium checked desktop/mobile layout, client navigation, paper filtering, image paths and a forecast through the local API. No page errors, failed resources, broken images or horizontal overflow on the tested home viewport.
- A local warm-process benchmark recorded 30 requests at about 3.6 ms median/p95 and 87 MiB peak RSS. This excludes HTTP/network latency and is not a hosted-service SLA; exact measurements are in the artifact directory.

Public backend readiness and a live remote forecast are separate deployment gates. No public API is claimed until they pass. The exported synthetic artifact has no recovered original dataset checksum; that gap is retained as null in its manifest rather than invented.

The public GitHub Pages home, system-design, API, papers and results pages returned HTTP 200. Public-browser checks passed for scripts, paper filtering and images. The API playground correctly starts disabled without an endpoint; no remote forecast is implied.
