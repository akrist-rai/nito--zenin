# Open the learning workspace

Open `index.html` in a browser. It is self-contained and works offline, including diagram enlargement, topic filtering, a local progress checklist and Print / Save PDF. Video search links need Internet.

- `kaggle-training.md`: step-by-step Kaggle launch, output download and checkpoint recovery.
- `system-design.md`: eight labeled diagrams, source-code map and proposed production / RAG extensions.
- `video-topics.md`: 45 ordered topics with YouTube search links, without lessons.
- `diagrams/`: editable Graphviz DOT sources and rendered accessible SVGs.

The guides are also included in both documentation websites at `/docs/kaggle-training/`, `/docs/system-atlas/` and `/docs/video-topics/`. The offline viewer is available there at `/learning/index.html`.

## Regenerate

From the repository root, with Graphviz and Python-Markdown installed:

```bash
python3 scripts/build_learning_docs.py
python3 scripts/package_kaggle.py
```

The first command renders diagrams and syncs the two websites. The second builds `output/kaggle/nito-kaggle-source.zip` using current local files and source hashes. Neither command publishes a website or starts a Kaggle job.

## Verification — 2026-12-16

- Python: 19 training/data/export tests passed; 15 API tests passed. The one CUDA parity test was skipped on this CPU machine. API tests required execution outside the sandbox because the test client's event-loop thread stalled inside it.
- Notebook: executed every code cell locally with synthetic data, CPU, a small ST-Mamba, one epoch, and export enabled. Only Kaggle paths/configuration and the already-completed dependency-install step were adapted. Training, both reference baselines, ONNX parity and the output ZIP passed.
- Source archive: extracted without Git, trained, stopped at an epoch boundary and resumed; source checksums verified.
- Websites: both production builds passed; both Astryx checks had zero failures. The product site retains its pre-existing npm/bun lockfile warning.
- Site tests: nine passed after transpiling with installed esbuild. This machine's Node lacks native TypeScript stripping, so its original `npm test` command cannot run directly here.
- Browser: both sites display all eight SVG diagrams, with no page errors or mobile horizontal overflow. Offline viewer search, persisted checkboxes and diagram enlargement passed.
- Renderer: Graphviz 14.1.2; notebook schema and Python cell syntax validated; `git diff --check` clean.

Real METR-LA training, Kaggle GPU behavior, CUDA parity and real-data release validation remain pending. Local smoke metrics are not benchmark results. No remote deployment or Kaggle training job was started.
