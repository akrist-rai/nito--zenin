from lib.dia import Dia
from lib.ui import callout, chip, code, figure, metrics, snippet, table

PAGE = dict(slug="stack", title="The stack", lede=(
    "Three web technologies and one ML runtime: <strong>Bun</strong> runs, tests and installs the web tier; <strong>Next.js</strong> "
    "builds the static documentation guide; <strong>Svelte</strong> (SvelteKit) builds the interactive planner and Route lab; "
    "<strong>Python 3.12</strong> serves forecasts through ONNX Runtime and hosts the allocator. Each choice below names its rejected alternative and its cost."),
    tags=[chip("built", "Bun 1.3"), chip("built", "Next.js 16"), chip("built", "Svelte 5 + SvelteKit 3"), chip("built", "Python 3.12 · ONNX RT")])


def stack_diagram():
    d = Dia(1000, 700, "Technology stack by layer",
            "Client: Next.js static guide and SvelteKit planner. Edge: Bun with Koa. Services: FastAPI and the controllers package. ML: ONNX Runtime for serving, PyTorch for training.")
    rows = [
        ("CLIENT", [("book", "Next.js 16 · React 19", ["static-export guide"], "plain"), ("route", "Svelte 5 · SvelteKit 3", ["planner · Route lab · guide"], "acc"), ("pin", "Leaflet 1.9", ["map, OSM raster tiles"], "soft")]),
        ("EDGE · BUN 1.3", [("server", "Koa 3.3 on Bun", ["CSP · static · /api proxy"], "dk"), ("terminal", "bun test · bun install", ["frozen lockfile in CI"], "soft"), ("book", "Content build", ["markdown + JSON → pages"], "soft")]),
        ("SERVICES · PYTHON 3.12", [("api", "FastAPI · uvicorn", ["POST /v1/forecast"], "plain"), ("route", "Planner API", ["plan · allocate · replay"], "plain"), ("split", "controllers/", ["allocator · detector"], "acc")]),
        ("ML RUNTIME", [("gauge", "ONNX Runtime 1.32", ["CPU, batch 1, 1 thread"], "plain"), ("layers", "PyTorch ≥ 2.2", ["training only"], "soft"), ("chart", "scikit-learn · XGBoost", ["India models · router"], "soft")]),
    ]
    for i, (label, objs) in enumerate(rows):
        y = 8 + i * 172
        d.zone(8, y, 984, 158, label)
        for j, (ic, ti, su, kd) in enumerate(objs):
            d.obj(190 + j * 310, y + 68, ic, ti, su, kd, r=30, room=290)
    return d.svg()


def build_flow():
    d = Dia(1000, 470, "Build and delivery pipelines", "Three pipelines: SvelteKit via Bun and Vite, Next.js static export, and the Python service image.")
    rows = [("SVELTEKIT  (planner · Route lab · guide)", 62, [("book", "content", ["md + JSON"], "soft"), ("terminal", "build:content", ["bun script"], "plain"), ("container", "Vite 8", ["SvelteKit 3"], "plain"), ("layers", "adapter-static", ["prerender"], "plain"), ("cloud", "build/", ["Pages or Koa"], "acc")]),
            ("NEXT.JS  (static guide)", 222, [("book", "content", ["+ React 19"], "soft"), ("terminal", "next build", [""], "plain"), ("layers", "output: export", ["trailingSlash"], "plain"), ("cloud", "out/", ["static files"], "acc")]),
            ("PYTHON SERVICE", 372, [("book", "requirements", ["pinned =="], "soft"), ("check", "pytest + ruff", ["CI gate"], "plain"), ("container", "docker build", ["python:3.12-slim"], "plain"), ("shield", "non-root", ["uid 1000"], "plain"), ("server", "uvicorn :7860", ["1 worker"], "dk")])]
    for label, y, items in rows:
        d.text(10, y - 36, label, "t-cap")
        d.chain([(a, b, [s for s in c if s], e) for a, b, c, e in items], y, 90, 910, r=28)
    return d.svg()


def body():
    return f"""
{metrics([("3", "", "web technologies: Bun, Next.js, Svelte (plus Koa as the server)", "built"), ("6", "", "Python packages in the API image: fastapi, uvicorn, pydantic, numpy, onnxruntime, tzdata", "measured"),
          ("0", "", "PyTorch dependencies at serving time; weights ship as an ONNX file with a SHA-256", "built"), ("103", "MB", "resident memory of the full forecast app", "measured")], dark_first=True)}

<h2>Stack by layer</h2>
{figure(stack_diagram(), "Every item is a real dependency with a version pinned in the repository. Blue marks where product logic lives; dark marks the web edge.", "FIG 3.1")}

<h2>Web tier: Bun, Next.js and Svelte</h2>
<p>The web tier uses three technologies on purpose, each for the job it is best at. They do not share a bundle: the Next.js guide and the SvelteKit app are separate builds that both emit static files.</p>
{table(["Technology", "Version", "Role in this project", "Why", "Cost"],
 [["<strong>Bun</strong>", "1.3.9 (pinned in CI)", "Runtime for the Koa server, package manager, test runner (<code>bun test</code>), build scripts", "One binary replaces node + npm + a test runner; runs TypeScript directly; <code>bun install --frozen-lockfile</code> makes CI deterministic", "Vite still builds under Node 22.17, so CI carries two JS runtimes"],
  ["<strong>Next.js</strong>", "16.5 · React 19.3", "The documentation guide as a static export (<code>output: 'export'</code>, <code>trailingSlash</code>, env-driven <code>basePath</code>)", "Mature static export, drops straight onto GitHub Pages, large component ecosystem", "A React runtime ships with every page, even read-only ones"],
  ["<strong>Svelte</strong>", "5.63 · SvelteKit 3.5 · Vite 8.4", "Planner, Route lab and the current guide; <code>adapter-static</code> prerenders everything", "Compiled components with a small runtime; reactive state suits a live simulator; guide pages built with <code>csr=false</code> ship no script at all", "A second component model next to React"],
  ["<strong>Koa</strong>", "3.3.1 (+ koa-send, koa-compress, @koa/router)", "Serves <code>build/</code>, applies security headers and a hash-based CSP, proxies <code>/api</code> to Python", "Tiny middleware core; the whole edge is 207 lines in <code>server/app.ts</code>", "Custom code for what a CDN would give you; use one in production"],
  ["<strong>Leaflet</strong>", "1.9.4", "Map for the planner", "No vendor lock-in; raster tiles from one allow-listed host", "Raster tiles only"]],
 )}
{figure(build_flow(), "Three independent pipelines. The SvelteKit build is gated by <code>bun test</code>, <code>check:content</code> and type checks; the Python image by pytest and ruff.", "FIG 3.2")}

<h3>The edge, in code</h3>
<p>The Koa server is deliberately small: it owns headers and routing, never business logic. Its content-security policy forbids inline script and any other origin; the one inline bootstrap script SvelteKit emits for the planner and lab is allowed by <em>hash</em>, and only for files on an allow-list.</p>
{snippet("server/csp.ts", "const DIRECTIVES = [", "export const BASE_CSP", "<p>The base policy: everything from <code>'self'</code>, no objects, no framing, forms and <code>base</code> locked to the origin. Scoped relaxations (a script hash for the planner, a tile host for map images) are added per page by <code>cspFor()</code> and never to this base.</p>",
 "<ul><li><b>XSS blast radius</b> is limited to same-origin scripts even if a page renders attacker text.</li><li><b>Fail-closed hashing</b>: a new inline script gets no hash, the browser blocks it, and <code>auditBuild()</code> names it at startup, so a regression is loud.</li><li>Pages with no client code carry no <code>script-src</code> exceptions at all.</li></ul>", lang="typescript")}
{snippet("server/app.ts", "const guard: Middleware", "ctx.body = {error:", "<p>Security headers are set on every response, and re-set after an error, because Koa's own error handler would strip them. Only messages the server wrote itself are exposed; stacks and filesystem paths never are.</p>",
 "<ul><li>A 500 cannot leak a path or a stack trace to a client.</li><li>The header set (<code>nosniff</code>, <code>no-referrer</code>, <code>COOP: same-origin</code>) is identical on 200, 404 and 500.</li></ul>", lang="typescript")}

<h2>Python tier</h2>
{table(["Component", "Pin", "Role", "Why this and not the alternative"],
 [["<strong>Python</strong>", "3.12", "All services, controllers, training", "Single language for research and serving; stdlib-only allocator"],
  ["<strong>FastAPI + uvicorn</strong>", "0.168.0 · 0.56.0", "Forecast API, planner API, OpenAPI docs at <code>/docs</code>", "Pydantic validation at the edge and generated docs; one worker keeps the process-local limiter honest"],
  ["<strong>pydantic</strong>", "2.14.4", "<code>ForecastRequest</code> / <code>ForecastResponse</code>", "Strict types, bounded lists, <code>extra='forbid'</code>"],
  ["<strong>ONNX Runtime</strong>", "1.32.0 (CPU provider)", "Runs the exported models", "No PyTorch in the image; fixed shape, batch 1, one intra-op thread: reproducible latency"],
  ["<strong>NumPy</strong>", "2.5.5", "Feature building, response arrays", "The only numeric dependency on the serving path"],
  ["<strong>PyTorch</strong>", "≥ 2.2", "Training (Kaggle), archive host models, export", "Kept off the API image, <code>requirements-api.txt</code> has none"],
  ["<strong>scikit-learn · XGBoost · SciPy</strong>", "≥ 1.4 · ≥ 3.1,&lt;4 · ≥ 1.11", "India models, request router, graph search", "CPU-only boosting for small tabular data"],
  ["<strong>tzdata</strong>", "2026.6", "IANA zones for calendar features", "Containers often ship none; the model needs local time-of-day"]])}
{code("deploy/requirements-api.txt", lang="text", title="requirements-api.txt  ·  the entire serving dependency set")}

<h2>Delivery and hosting</h2>
{table(["Target", "What runs there", "Why"],
 [["GitHub Pages", "Static output of the SvelteKit (or Next.js) build", "Free, global, no server; cannot run Python, so planner and lab pages show their offline state"],
  ["Container host (Docker or Render blueprint)", "FastAPI forecast service from <code>python:3.12-slim</code>, non-root, port 7860", "Needs a process; free plans sleep and are not an availability guarantee"],
  ["Planner host (Bun + Python)", "Koa on Bun proxying to <code>web/server.py</code>", "The only topology that serves the planner with live data"],
  ["Kaggle CPU job · laptop watcher", "Scheduled collection and model training", "Free compute with saved-version durability; both collectors obey one archive rule"]])}
{callout("Pinned versus ranged", "<p>Python serving dependencies are pinned exactly (<code>==</code>). JavaScript dependencies are exact in the SvelteKit app (<code>koa 3.3.1</code>, <code>svelte 5.63.0</code>) and caret-ranged in the Next.js guide, and both are locked by a lockfile (<code>bun.lock</code>, <code>package-lock.json</code>). Treat a lockfile change as a release event.</p>", "warn")}
"""
