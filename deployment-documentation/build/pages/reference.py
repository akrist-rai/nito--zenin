from lib.ui import callout, chip, sh, table

PAGE = dict(slug="reference", title="Reference", lede=(
    "The lookup page: repository map, every command, environment variables, manifest fields, a glossary and the questions developers ask first."),
    tags=[chip("built", "commands verified against the repository README and CI"), chip("built", "glossary")])


def body():
    return f"""
<h2>Repository map</h2>
{table(["Path", "What lives there", "Lines"],
 [["<code>controllers/</code>", "allocator, share detector, wait learner, per-rider splitting, baselines, traffic router, replay simulator", "≈ 1,070"],
  ["<code>model/</code>", "<code>MambaBlock</code>, <code>STMamba</code>, <code>DirectedMLP</code>", "≈ 350"], ["<code>service/</code>", "FastAPI app, ONNX runtime, schemas, export, router, India routes", "≈ 700"],
  ["<code>india/</code>", "feed validation, archive, pairs, coverage gate, corridor planner, adaptive models", "≈ 1,540"], ["<code>web/</code>", "planner API routes (<code>/api/coordination/*</code>)", "—"],
  ["<code>nito-zenin/</code>", "SvelteKit app, Koa server (<code>server/</code>), content and checks; built with Bun", "—"], ["<code>docs/nito-zenin/</code>", "the original Next.js static guide", "—"],
  ["<code>experiments/</code>", "benchmark and comparison scripts; each prints its table", "—"], ["<code>tests/</code>", "pytest suites for every module above plus site-number pins", "—"],
  ["<code>artifacts/</code>", "exported models: <code>manifest.json</code> + <code>model.onnx</code>", "—"], ["<code>research/</code>", "dated reports behind each pinned number", "—"]],
 num_cols=(2,), caption="Line counts are for Python source and are approximate.")}

<h2>Commands</h2>
<h3>Python side</h3>
{sh('''python -m pip install -r requirements-api.txt            # serving only (6 packages)
python -m pip install -r requirements-india.txt            # India pipeline extras
python -m uvicorn service.app:app --host 127.0.0.1 --port 8000 --workers 1 --no-access-log

python -m pytest tests                                     # all Python tests
python evaluate.py --runs runs/reproduction                # forecast metrics table
python -m controllers.closed_loop_eval --run runs/reproduction/stmamba --days 3

python -m dataset.metr_la --h5 metr-la.h5 --adj adj_mx.pkl --dist distances_la_2012.csv
python -m experiments.evaluate_run --run runs/<run> --data data/metr_la.npz --split val
python -m experiments.compare runs/<a> runs/<b>            # slow-traffic error, Brier, intervals

python -m service.export --run … --output … --model-id … --network-id … --data-kind … --timezone …
python -m india.pipeline --city bengaluru                  # one city, end to end
python -m scripts.india_overpass bengaluru                 # optional cached map layer''', "python")}
<h3>Web side</h3>
{sh('''cd nito-zenin
bun install --frozen-lockfile
bun test
bun run check          # static checks
bun run check:types
bun run build          # SvelteKit → build/
PORT=8787 NITO_PY_URL=http://127.0.0.1:8000 bun server/index.ts''', "bun")}
<h3>This documentation</h3>
{sh('''cd deployment-documentation/build
python -m pip install pygments fonttools brotli
python make_brand.py     # regenerates every logo, icon and token file
python build.py          # regenerates every page in ../site
# then open site/index.html (no server needed)''', "build the docs")}

<h2>Environment variables</h2>
{table(["Variable", "Component", "Meaning"],
 [["<code>ARTIFACT_DIR</code>", "Python API", "model artifact directory"], ["<code>API_KEY</code>", "Python API", "enables <code>X-API-Key</code> on <code>/v1/forecast</code>"],
  ["<code>CORS_ORIGINS</code>", "Python API", "comma-separated allowed origins"], ["<code>INDIA_DIR</code>", "Python API", "mounts the India routes over this archive"],
  ["<code>PORT</code>", "Python API · Koa", "listen port (Koa default 8787, loopback only)"], ["<code>OMP_NUM_THREADS</code>, <code>OPENBLAS_NUM_THREADS</code>", "Python API", "1, to keep one process on one core"],
  ["<code>NITO_PY_URL</code>", "Koa", "upstream Python URL, default <code>http://127.0.0.1:8000</code>"], ["<code>NITO_BUILD_DIR</code>", "Koa", "directory of built static files"],
  ["<code>NITO_DECISION_FILE</code>, <code>NITO_STATUS_FILE</code>", "Koa", "decision log and data-status JSON served by the site"], ["<code>BASE_PATH</code>, <code>PLANNER_URL</code>", "SvelteKit build", "sub-path and planner origin baked in at build time"]])}

<h2>Manifest fields</h2>
{table(["Field", "Type", "Constraint enforced at startup"],
 [["<code>schema_version</code>", "int", "1 or 2; version 1 cannot declare silent-sensor tolerance or a risk head"], ["<code>history</code>, <code>horizon</code>", "int", "must both be 12"],
  ["<code>cadence_seconds</code>", "int", "must be 300"], ["<code>nodes</code>", "int", "1–512; equals the length of <code>sensor_ids</code>"], ["<code>sensor_ids</code>", "string[]", "unique"],
  ["<code>scaler</code>", "[mean, std]", "finite, std &gt; 0"], ["<code>model_sha256</code>", "hex", "equals the SHA-256 of <code>model.onnx</code>"], ["<code>max_silent_fraction</code>", "float", "0–0.1"],
  ["<code>slow_threshold_mph</code>", "float | null", "when present, the model must emit a third output"], ["<code>timezone</code>", "IANA name", "used for time-of-day and weekday features"],
  ["<code>architecture</code>", "string", "<code>xgboost_router</code> or <code>onset_router</code> loads a router instead"]])}

<h2>Glossary</h2>
{table(["Term", "Meaning"],
 [["Herding", "many riders choosing the same route because each app independently thinks it is fastest"], ["Marginal cost", "extra total delay one more trip imposes on everyone on the link, not just on itself"],
  ["Average time vs marginal cost", "time a trip experiences vs the time it adds to the system; they diverge as a link fills"], ["BPR curve", "<code>t = t0 (1 + 0.35 (load/capacity)²)</code>, the cost curve used by the allocator"],
  ["Detour cap", "a route is eligible only if its ETA ≤ best ETA × 1.20"], ["Cohort", "the riders who choose without advice; their route share feeds the detector"],
  ["CUSUM", "cumulative-sum test: adds evidence each window and alarms when the running sum crosses a threshold"], ["Nat", "unit of log-likelihood using the natural log; the alarm threshold is 8 nats"],
  ["Selective scan", "a state-space recurrence whose step size and input and output matrices depend on the input (Mamba)"], ["Persistence", "forecast that the next speed equals the last observed speed"],
  ["MAE", "mean absolute error, in the unit of the quantity (mph here)"], ["Laplace scale", "b in <code>exp(−|x−μ|/b) / 2b</code>; the half-width of an interval is <code>−ln(1−level)·b</code>"],
  ["ONNX", "an open model format that runs in ONNX Runtime without the training framework"], ["Gate tier", "0–3 coverage level of the India archive that says what may be trained"],
  ["Pair", "an observation and the observation 60–80 minutes later, the unit of supervised learning on the India archive"], ["METR-LA", "207 loop detectors on Los Angeles highways at 5-minute resolution; the forecasting benchmark"]])}

<h2>Questions developers ask first</h2>
{table(["Question", "Answer"],
 [["Is the traffic data real?", "METR-LA is recorded data. The Indian-city archive is real bus-speed data, still small. The coordination savings are simulated; the Benchmarks page labels each number."],
  ["Does serving need a GPU or PyTorch?", "No. The API image installs six packages and runs ONNX Runtime on CPU."],
  ["Can I use my own sensors?", "Yes. Train a model on your data, export it with <code>service.export</code>, and put the artifact in <code>ARTIFACT_DIR</code>. The runtime checks your sensor catalog and checksum."],
  ["How do I change how links get expensive?", "The cost curve is in <code>controllers/coordination.py</code> (<code>Link.time</code> and <code>marginal</code>); the page on <a href='coordination.html'>Coordination</a> shows the code and its effect."],
  ["Why Bun, Next.js and Svelte?", "See <a href='stack.html'>Stack</a>: Bun runs and tests the web tier, Next.js built the original static guide, Svelte (SvelteKit) builds the interactive planner and Route lab."],
  ["Does it identify riders?", "No. The allocation API takes counts, not identities, and stores nothing between calls."],
  ["Is it safe to route emergency vehicles with this?", "No. It is an advisory research system with no field evidence."],
  ["Where is the list of what is not built?", "Look for the <span class='chip not-built'>not built</span> chip: partner integrations, per-client rate limiting, metrics and tracing, and field trials."]])}
{callout("Found something wrong?", "<p>Every number here comes from a script in <code>experiments/</code> or a snapshot named in its caption. If a figure on a page disagrees with the script's output, the script wins; fix the page.</p>", "note")}
"""
