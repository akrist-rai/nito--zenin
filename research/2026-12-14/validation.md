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

The public GitHub Pages home, system-design, API, papers and results pages returned HTTP 200. Public-browser checks passed for scripts, paper filtering and images. At that initial deployment, the API playground correctly started disabled without an endpoint. The subsequent hosted-service checks are recorded below.

## Documentation and hosted API update — 2026-12-15

- Render Free in Singapore serves `https://nito-zenin-api.onrender.com`. Readiness and forecast requests returned HTTP 200. A forecast contains 12 horizons × 60 sensors, identifies synthetic data, and matches the bundled artifact hash. CORS permits the GitHub Pages origin.
- The documentation static export passed with the public endpoint configured. Astryx doctor: 26 passed, zero warnings, zero failures. The local theme includes its font stylesheet and both color modes.
- Chromium exercised sensor selection by mouse and keyboard, forecast horizon switching, dark-mode persistence, the search shortcut, and literature filtering. Home, explorer, papers and API pages fit a 390-pixel viewport without document overflow. Desktop routes also passed; no JavaScript exceptions occurred in these checks.
- The browser API client loaded the hosted example, posted a forecast and displayed synthetic-data warnings. Invalid JSON produced an error message instead of submitting a request.
- The explorer uses saved predictions from the bundled model for the API's generated example. Its layout is a schematic, not road geography or learned adjacency. It does not fetch live traffic data.
- No real-data training or Kaggle execution was performed in this update. Previous Python validation remains applicable because runtime/model code was unchanged.
