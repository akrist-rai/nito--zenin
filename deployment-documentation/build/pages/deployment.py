from lib.dia import Dia
from lib.ui import callout, chip, figure, metrics, sh, snippet, table

PAGE = dict(slug="deployment", title="Deployment", lede=(
    "Two things deploy, and they deploy differently. The <strong>forecast service</strong> is one container: Python, ONNX Runtime and a "
    "verified artifact. The <strong>web tier</strong> is static files, optionally behind a small Bun server that adds a strict CSP and "
    "proxies <code>/api</code> to Python. Static hosting is enough for the documentation; the planner and Route lab need the Python side."),
    tags=[chip("built", "Docker image"), chip("built", "Render blueprint"), chip("built", "GitHub Pages workflow")])


def topologies():
    d = Dia(1000, 640, "Deployment topologies", "A: static only. B: static plus hosted API. C: Bun edge with same-origin proxy to Python. D: everything on one host.")
    rows = [
        ("A  ·  STATIC ONLY  (the guide)", 70, [("people", "Reader", [], "soft"), ("cloud", "Static host", ["GitHub Pages"], "plain"), ("book", "build/", ["HTML + JS + CSS"], "acc")]),
        ("B  ·  STATIC + HOSTED API  (cross-origin)", 220, [("people", "Browser", [], "soft"), ("cloud", "Static host", ["PLANNER_URL baked in"], "plain"), ("api", "API container", ["CORS allow-list"], "dk")]),
        ("C  ·  BUN EDGE  (planner and Route lab, same origin)", 370, [("people", "Browser", [], "soft"), ("server", "Bun + Koa", ["CSP · loopback bind"], "dk"), ("api", "Python API", ["/api/* only"], "plain")]),
        ("D  ·  ONE HOST  (pilot)", 520, [("people", "Users", [], "soft"), ("shield", "TLS proxy", ["nginx · Caddy"], "plain"), ("server", "Bun", [":8787"], "dk"), ("api", "Python", [":8000"], "plain")]),
    ]
    for label, y, items in rows:
        d.text(10, y - 42, label, "t-cap")
        n = len(items)
        d.chain([(a, b, c, e) for a, b, c, e in items], y, 140, 860 if n == 3 else 880, r=28, room=190)
    return d.svg()


def body():
    return f"""
{metrics([("1", "", "container image for the whole forecast service", "built"), ("6", "", "pinned Python packages in the image; no PyTorch, no CUDA, no Jupyter", "built"),
          ("1", "", "uvicorn worker by design; rate limits and the capacity cap are per process", "built"), ("uid 1000", "", "the container runs as a non-root user", "built")], dark_first=True)}

<h2>Pick a topology</h2>
{figure(topologies(), "Choose by what you need. A needs nothing from Python. B and C both need the API container; C avoids CORS by keeping one origin. D is the smallest thing worth calling a pilot.", "FIG 8.1")}
{table(["", "Serves", "Needs", "Skip when"],
 [["<strong>A</strong>", "documentation, benchmarks, brand", "any static host", "you want the planner"],
  ["<strong>B</strong>", "guide plus a hosted planner", "API container with <code>CORS_ORIGINS</code> set to the static origin", "you cannot expose the API publicly"],
  ["<strong>C</strong>", "planner and Route lab", "Bun, a built <code>build/</code>, <code>NITO_PY_URL</code>", "you need the edge on a public port directly (it binds loopback)"],
  ["<strong>D</strong>", "everything, one machine", "a TLS terminator in front of C", "you need horizontal scale"]])}

<h2>The forecast container</h2>
{snippet("deploy/Dockerfile", "FROM python:3.12-slim", "CMD [",
 "<p>Installs the six pinned packages, creates an unprivileged user, copies <em>only</em> the files the service imports plus one artifact directory, and starts uvicorn on <code>$PORT</code> with one worker and access logs off.</p>",
 "<ul><li>The explicit <code>COPY</code> list is the security boundary: training code, datasets, notebooks and secrets never enter the image.</li><li>Requirements are installed before source is copied, so code changes rebuild in seconds.</li><li><code>OMP_NUM_THREADS=1</code> and <code>OPENBLAS_NUM_THREADS=1</code> keep one process on one core, which is what the two-slot concurrency cap is sized for.</li><li><code>--no-access-log</code> removes URLs and client addresses from stdout; the app's own log line carries only a request id, model id and duration.</li></ul>",
 title="deploy/Dockerfile", lang="docker")}
{sh('''docker build -f deploy/Dockerfile -t nito-api .
docker run --rm -p 7860:7860 -e API_KEY=change-me -e CORS_ORIGINS=https://docs.example.org nito-api
curl -s localhost:7860/readyz        # {"status":"ready","model_id":"…"}''', "build and run")}

<h2>Render blueprint</h2>
{snippet("deploy/render.yaml", "services:", ('value: "1"', 2),
 "<p>A one-service blueprint: a Python web service whose health check is <code>/readyz</code>, with the allowed origins and thread limits as environment variables.</p>",
 "<ul><li>Pointing the health check at <code>/readyz</code> (not <code>/healthz</code>) means a corrupt artifact fails the deploy instead of going live returning 503s.</li><li>It uses the free plan, which sleeps when idle: the first request after a pause pays cold-start plus model load. Use an always-on plan for anything with users.</li></ul>",
 title="deploy/render.yaml")}

<h2>Static hosting: the documentation workflow</h2>
{snippet("deploy/docs.yml", "      - uses: actions/checkout@v4", "          path: nito-zenin/build",
 "<p>On every push to <code>main</code> that touches the site: install with a frozen lockfile, run <code>bun test</code>, the content and type checks, then build with the base path and planner URL, mark the output <code>.nojekyll</code>, and publish it to Pages.</p>",
 "<ul><li><strong>Bun and Node both appear on purpose.</strong> Tests and the server run under Bun 1.3.9; the Vite build for SvelteKit runs under Node 22.17.</li><li><code>--frozen-lockfile</code> makes the deploy fail instead of resolving new versions.</li><li><code>BASE_PATH</code> is injected at build time, so the same source serves from a project sub-path or a custom domain.</li><li><code>PLANNER_URL</code> is a repository variable, not code: switching the planner host is a settings change and a rebuild.</li></ul>",
 title=".github/workflows/docs.yml", lang="yaml")}

<h2>The Bun edge</h2>
{sh('''cd nito-zenin
bun install --frozen-lockfile
bun run build                                  # SvelteKit → build/
PORT=8787 NITO_PY_URL=http://127.0.0.1:8000 bun server/index.ts''', "run the planner host")}
<p>Behaviors worth knowing before you put it behind a proxy:</p>
{table(["Behavior", "Value", "Why"],
 [["Bind address", "<code>127.0.0.1</code> only", "the planner is a private same-origin tool; a reverse proxy decides what is public"],
  ["Proxied paths", "<code>/api/*</code> after path validation", "rejects traversal, backslashes, NUL and empty segments before forwarding"],
  ["Forwarded request headers", "accept, accept-language, content-type, x-nito-refresh", "Cookie and Authorization are never sent upstream"],
  ["Request body cap", "64 KiB", "the planner needs far less; stops body-based abuse at the edge"],
  ["Upstream timeout", "30 s → 504 · connect failure → 502", "JSON errors with no stack or path"],
  ["Response headers", "ours replace upstream's", "CSP, referrer policy, nosniff and COOP are set by the edge and cannot be weakened by the API. HSTS is not set here: add it at your TLS proxy"]])}

<h2>Hardening checklist</h2>
{table(["Item", "Where", "Status"],
 [["Artifact checksum verified at startup", "<code>service/runtime.py</code>", chip("built")], ["Strict, closed request schemas", "<code>service/schemas.py</code>", chip("built")],
  ["Streaming body cap, rate window, concurrency cap", "<code>service/app.py</code>", chip("built")], ["Constant-time API-key compare", "<code>service/app.py</code>", chip("built")],
  ["No credentials in CORS; explicit origin list", "<code>CORS_ORIGINS</code>", chip("built")], ["Hash-based CSP, fail closed on unknown assets", "<code>server/csp.ts</code>", chip("built")],
  ["Non-root container, minimal copy list", "<code>deploy/Dockerfile</code>", chip("built")], ["TLS, authentication in front of Bun", "your proxy", chip("not-built", "yours")],
  ["Per-client rate limiting", "your proxy or gateway", chip("not-built", "yours")], ["Metrics, tracing, alerting", "—", chip("not-built")]])}

<h2>Operating it</h2>
{table(["Concern", "Today", "What to add for a pilot"],
 [["Logs", "one line per forecast: request id, model, status, duration; tracebacks on failure", "ship stdout to your log store; alert on 503 rate"],
  ["Health", "<code>/healthz</code> liveness, <code>/readyz</code> readiness with model id", "use readiness for traffic; liveness for restarts"],
  ["Capacity", "one process, two slots; MLP request ≈ 3.8 ms, ST-Mamba call 16–23 ms", "run N containers behind a balancer; capacity scales with processes"],
  ["Config rollout", "env vars only; the artifact is baked into the image", "change model = build and deploy a new image tagged by <code>model_id</code>"],
  ["Rollback", "previous image", "keep the last two images; verify <code>artifact_sha256</code> in a response after deploy"],
  ["Data collection", "a collector writes snapshots to the archive directory", "run it where the archive lives; alert on gaps (they reduce pair counts)"]])}
{callout("Capacity arithmetic, not a load test", "<p>If every request were an MLP call at ≈ 3.8 ms, one core would do a couple of hundred per second in theory; the 30/min process window and two slots cap a demo far below that. These figures are arithmetic from measured latencies. Nobody has load-tested this service, so size a pilot by measuring.</p>", "note")}

<h2>Pilot readiness</h2>
{table(["Gate", "Question", "Evidence you need"],
 [["1 · Data", "Is there a real artifact for your network?", "exported from a run on your sensors; manifest names the dataset; limitations edited"],
  ["2 · Contract", "Can your system produce the 12 × N frame?", "a shadow job posting real histories for a week; 422 rate near zero"],
  ["3 · Accuracy", "Does it beat persistence on your data?", "held-out MAE per horizon, by time of day, with an interval"],
  ["4 · Operations", "Who is paged when <code>/readyz</code> is 503?", "an owner, a runbook, and a rollback you have rehearsed"],
  ["5 · Coordination", "Will riders follow advice, and can you measure it?", "an opt-in design with an unadvised control cohort (see <a href='coordination.html'>Coordination</a>)"]])}
"""
