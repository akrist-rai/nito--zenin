from lib.dia import Dia
from lib.ui import card, figure, grid, metrics, sh, table, icon

PAGE = dict(slug="index", title="Nito Zenin", hero=True, desc="Deployment documentation for Nito Zenin: forecasting, coordinated routing, serving and operations.")


def herd_vs_split():
    d = Dia(1000, 400, "Herding against coordination",
            "Two districts send riders to a destination through junction J. Left: every app picks the fastest route, so J reaches 1.79 times capacity. Right: the allocator spreads riders over the bypass and J reaches 1.0 times capacity.")
    for ox, jam in ((0, True), (510, False)):
        d.text(ox + 14, 28, "EVERY APP PICKS THE FASTEST ROUTE" if jam else "ONE ALLOCATOR PRICES THE JUNCTION", "t-cap")
        d.obj(ox + 70, 120, "people", "District A", (), "soft", r=30)
        d.obj(ox + 70, 285, "people", "District B", (), "soft", r=30)
        d.obj(ox + 260, 200, "signal", "Junction J", ("peak 1.79x capacity" if jam else "peak 1.00x capacity",), "jam" if jam else "free", r=42)
        d.obj(ox + 445, 200, "pin", "Destination", (), "acc", r=30)
        c = "jam" if jam else "acc"
        d.arrow([(ox + 106, 132), (ox + 214, 188)], c, w=10 if jam else 5)
        d.arrow([(ox + 106, 272), (ox + 214, 214)], c, w=10 if jam else 2.6)
        d.arrow([(ox + 308, 200), (ox + 405, 200)], c, w=13 if jam else 5)
        d.curve(f"M{ox+105} 300 C{ox+190} 372 {ox+380} 372 {ox+432} 240", "dash" if jam else "free", w=None if jam else 8)
        d.text(ox + 270, 384, "bypass unused" if jam else "bypass carries the overflow", "t-sub lab", "middle")
    d.raw('<path class="zone" d="M500 20 L500 390"/>')
    return d.svg()


def pipeline():
    d = Dia(1000, 230, "Nito Zenin processing chain", "Five stages: sense, forecast, learn and detect, allocate, serve.")
    d.chain([("pin", "SENSE", ["bus-speed feed", "METR-LA tensors"], "soft"), ("graph", "FORECAST", ["ST-Mamba · MLP", "12 x 5 min + spread"], "plain"),
             ("detector", "LEARN + DETECT", ["wait profile", "share CUSUM"], "plain"), ("split", "ALLOCATE", ["marginal-cost greedy", "20% detour cap"], "acc"),
             ("server", "SERVE", ["FastAPI + ONNX RT", "planner · Route lab"], "dk")], 62, 100, 900, r=34)
    d.text(10, 18, "DATA IN", "t-cap")
    d.text(990, 18, "COUNTS + FORECASTS OUT", "t-cap", "end")
    return d.svg()


def body():
    hero = f"""
<section class="hero">
  <canvas data-halftone='{{"seed":12,"scale":3,"blobs":5,"boost":1.05}}'></canvas>
  <div class="ghostword" aria-hidden="true">Nito Zenin</div>
  <p class="eyebrow">// Deployment documentation · v1.0</p>
  <h1>Route<br>as one.</h1>
  <p>Nito Zenin is a coordination layer for urban routing. It forecasts road speed, learns recurring delay, detects when riders abandon a route, and splits a departure batch across routes so that no junction takes the whole load.</p>
  <div class="cta">
    <a class="btn" href="overview.html">Read the overview {icon("arrow")}</a>
    <a class="btn ghost" href="serving-api.html">Serving API {icon("api")}</a>
    <a class="btn ghost" href="deployment.html">Deploy it {icon("cloud")}</a>
  </div>
  <div class="herostats"><div><b>9.09%</b><span>fewer vehicle-minutes vs herding</span></div><div><b>2.816 mph</b><span>validation MAE, 207 sensors</span></div><div><b>0.84 ms</b><span>to allocate 36 trips</span></div></div>
</section>"""
    return hero + f"""
<h2>The idea in one picture</h2>
<p>Every navigation app answers the same question for each rider: <em>which route is fastest for you?</em> When thousands of riders ask at once, the honest answer is the same route for all of them, and the junction on it jams. Nito Zenin changes the question: <em>how should this batch of willing riders be distributed so that total time on the road is lowest, including everyone already there?</em></p>
{figure(herd_vs_split(), "Two groups, one junction. Same demand, same roads; only the decision rule differs. Mean peak load over 40 paired seeds of the delay scenario.", "FIG 0.1")}

<h2>The chain, end to end</h2>
{figure(pipeline(), "Five stages, each a real package with a stable entry point. Stages 4 and 5 run with no dependency on the model stack, so the allocator can be embedded on its own.", "FIG 0.2")}
{metrics([("9.09", "%", "fewer vehicle-minutes than every group taking its fastest route (40 paired seeds)", "simulated"),
          ("2.816", "mph", "ST-Mamba validation MAE on real METR-LA sensors, against 3.850 for persistence", "measured"),
          ("0.84", "ms", "to allocate 36 trips across 4 links; 0.4 to 0.6 s at the 1,000-trip API ceiling", "measured"),
          ("0%", "", "missed route-avoidance drops with the CUSUM detector at 20 choices per window (old rule: 34.5%)", "simulated")])}

<h2>The stack at a glance</h2>
{grid(4,
 card("Bun", "<p>Runtime, package manager and test runner for the web tier. Runs the Koa edge that serves files, sets a strict CSP and proxies <code>/api</code>.</p>", "1.3.9", "terminal", href="stack.html"),
 card("Next.js", "<p>The original documentation guide, built as a static export with React 19 and an environment-driven base path.</p>", "16.5", "book", href="stack.html"),
 card("Svelte", "<p>SvelteKit with adapter-static builds the interactive planner, the Route lab and the current guide.</p>", "5.63 · Kit 3.5", "route", href="stack.html"),
 card("Python + ONNX", "<p>FastAPI serves forecasts from an ONNX model on CPU; the allocator is a plain Python library.</p>", "3.12 · ORT 1.32", "server", href="stack.html"))}

<h2>Where to go next</h2>
{grid(3,
  card("Overview", "<p>The problem, the four mechanisms, the closed loop and what is in the repository.</p>", "01 · Understand", "route", "overview.html"),
  card("Architecture", "<p>Components, data contracts, runtime topologies and failure behavior.</p>", "02 · Understand", "layers", "architecture.html"),
  card("Stack", "<p>Every runtime, framework and pinned version, with the reason it was chosen.</p>", "03 · Understand", "container", "stack.html"),
  card("Forecasting", "<p>ST-Mamba and the directed MLP: tensors, selective scan, ONNX export, measured error.</p>", "04 · Engines", "graph", "forecasting.html"),
  card("Coordination", "<p>The allocator, the share detector, the wait learner. Run the allocator in your browser.</p>", "05 · Engines", "split", "coordination.html", "blue"),
  card("Data pipeline", "<p>From a public bus feed to training pairs: validation rules, archive rule, gate.</p>", "06 · Engines", "database", "data-pipeline.html"),
  card("Serving API", "<p>Endpoints, schemas, limits, error codes, middleware and client examples.</p>", "07 · Operate", "api", "serving-api.html"),
  card("Deployment", "<p>Docker, Render, GitHub Pages, the planner host, CI, hardening and sizing.</p>", "08 · Operate", "cloud", "deployment.html"),
  card("Benchmarks", "<p>Every number with its dataset, seeds, interval and the command that reproduces it.</p>", "09 · Operate", "flask", "benchmarks.html"),
  card("Applications", "<p>Where it plugs in: dispatch, navigation, transit, traffic control, fleets, events.</p>", "10 · Apply", "bus", "applications.html"),
  card("Comparison", "<p>Against Google Maps, Waze, ride-hailing dispatch, signal control and simulators.</p>", "11 · Apply", "gauge", "comparison.html"),
  card("Brand", "<p>Identity, color, type, graphics and voice: the system this site is built from.</p>", "12 · Brand", "junction", "brand.html", "dark"))}

<h2>Run it in three commands</h2>
<p>The allocator and the replay need only Python and NumPy-class dependencies. The full planner and Route lab add Bun.</p>
{sh('''# 1. reproduce the headline coordination result (40 paired seeds, no GPU, seconds)
python -m controllers.replay --start-seed 100 --seeds 40 --demand 36

# 2. serve forecasts: CPU only, ONNX Runtime, no PyTorch
python -m pip install -r requirements-api.txt
python -m uvicorn service.app:app --host 127.0.0.1 --port 8000 --workers 1 --no-access-log

# 3. the planner and the Route lab on one port
(cd nito-zenin && bun install && bun run build) && python -m scripts.preview_sites --site-root nito-zenin''', "quick start")}

<h2>Code you will touch first</h2>
{table(["File", "Symbol", "Why it matters", "Read"],
 [["<code>controllers/coordination.py</code>", "<code>allocate()</code>", "The decision rule. Changing the cost curve or the detour cap changes every split.", '<a href="coordination.html">Coordination</a>'],
  ["<code>controllers/patterns.py</code>", "<code>ShareCusum</code>", "Decides when to distrust a route because riders stopped choosing it.", '<a href="coordination.html">Coordination</a>'],
  ["<code>model/st_mamba.py</code>", "<code>STMamba.forecast()</code>", "Where graph attention, the selective scan and the Laplace head meet.", '<a href="forecasting.html">Forecasting</a>'],
  ["<code>service/runtime.py</code>", "<code>ForecastRuntime</code>", "Loads the artifact, verifies its checksum, builds features, runs ONNX.", '<a href="serving-api.html">Serving API</a>'],
  ["<code>service/app.py</code>", "<code>RequestLimits</code>", "Body-size and rate limits applied before validation.", '<a href="serving-api.html">Serving API</a>'],
  ["<code>india/models.py</code>", "<code>temporal_pairs()</code>", "Decides which snapshots become training examples.", '<a href="data-pipeline.html">Data pipeline</a>']])}
"""
