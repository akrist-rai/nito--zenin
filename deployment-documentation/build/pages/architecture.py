from lib.dia import Dia
from lib.ui import callout, chip, figure, metrics, snip, table

PAGE = dict(slug="architecture", title="Architecture", lede=(
    "Offline training produces a checksummed ONNX artifact; an online, stateless service loads it and answers forecast requests on CPU; "
    "a separate pure-Python library allocates departure batches. The two halves share a unit (seconds per link) and nothing else, "
    "so either can be replaced or embedded alone."),
    tags=[chip("built", "stateless API"), chip("built", "artifact checksum"), chip("built", "fail-closed startup")])


def system():
    d = Dia(1000, 740, "System architecture",
            "Three lanes. Live data: feed, validation, archive, paired snapshots, adaptive models. Offline ML: dataset, training, export, artifact. Serving: runtime, API, planner server, Koa edge, clients.")
    lanes = [
        ("LIVE DATA  ·  india/", 62, [("bus", "Bus-speed feed", ["HTTPS JSON"], "soft"), ("shield", "observe.py", ["validate · digest"], "plain"), ("database", "Archive", ["newest-wins"], "soft"), ("clock", "temporal_pairs()", ["60-80 min apart"], "plain"), ("gauge", "gate + models", ["tier 0-3, ≥72 pairs"], "acc")]),
        ("OFFLINE ML  ·  model/ · service/export.py", 272, [("chart", "METR-LA", ["207 sensors, 5 min"], "soft"), ("layers", "dataset/", ["windows [12,N,5]"], "plain"), ("flask", "train.py", ["resumable · Laplace"], "plain"), ("container", "export.py", ["ONNX + SHA-256"], "acc"), ("container", "Artifact", ["model.onnx + manifest"], "mist")]),
        ("SERVING", 482, [("gauge", "runtime.py", ["verify checksum"], "plain"), ("api", "app.py", ["FastAPI · limits"], "dk"), ("split", "controllers/", ["allocate · CUSUM"], "acc"), ("server", "Koa on Bun", ["CSP · /api proxy"], "dk"), ("route", "Svelte · Next.js", ["planner · guide"], "plain")]),
    ]
    for label, y, items in lanes:
        d.zone(8, y - 58, 984, 168, label)
        d.chain([(a, b, c, e) for a, b, c, e in items], y + 14, 100, 900, r=30, room=150)
    d.curve("M900 118 C960 170 960 178 900 218", "dash") if False else None
    d.arrow([(900, 328 + 30), (900, 328 + 40)], "acc") if False else None
    d.curve("M900 372 C900 424 330 396 106 452", "acc")
    d.text(560, 424, "artifact loaded and verified at startup", "t-sub lab", "middle")
    d.text(500, 726, "The API holds no state. The allocator imports no model code. Koa holds no business logic: it forwards /api to Python.", "t-sub", "middle")
    return d.svg()


def sequence():
    d = Dia(1000, 710, "Forecast request lifecycle", "Client posts to /v1/forecast; limits, validation, feature building, ONNX session and response rendering, with measured costs.")
    lanes = [("people", "Client", 95, "soft"), ("shield", "RequestLimits", 295, "plain"), ("api", "FastAPI route", 495, "dk"), ("gauge", "ForecastRuntime", 695, "acc"), ("container", "ONNX session", 900, "mist")]
    for ic, name, x, kd in lanes:
        d.obj(x, 44, ic, "", (), kd, r=26)
        d.text(x, 104, name, "t-h", "middle")
        d.raw(f'<path class="edge dash" style="stroke-width:3" d="M{x} 118 L{x} 700"/>')
    steps = [
        (95, 295, "POST /v1/forecast  (JSON, 12 x N speeds)", "acc"), (295, 295, "rate window: 30 per 60 s, process-wide", ""),
        (295, 295, "body streamed, cap 256 KiB → 413", ""), (295, 495, "replayed body", "acc"),
        (495, 495, "pydantic: bounds, alignment, extra=forbid → 422", ""), (495, 495, "API key (constant time) → 401; 2 slots → 429", ""),
        (495, 695, "predict(payload)", "acc"), (695, 695, "ids + order match manifest; at most 50% missing", ""),
        (695, 695, "x[1,12,N,5]: z-speed, mask, sin/cos t, weekday", ""), (695, 900, "session.run → mean, scale, risk", "acc"),
        (900, 695, "finite check", "acc"), (695, 95, "point + interval, warnings, request id", "acc"),
    ]
    for i, (a, b, label, cls) in enumerate(steps):
        y = 160 + i * 45
        if a == b:
            d.text(a + 16, y + 5, label, "t-sub lab") if a == 295 else d.text(a - 14, y + 5, label, "t-sub lab", "end")
        else:
            d.arrow([(a + (6 if b > a else -6), y), (b - (10 if b > a else -10), y)], cls, label=label, lpos=((a + b) / 2, y - 13))
        d.badge(24, y, i + 1)
    return d.svg()


def body():
    return f"""
<h2>Component view</h2>
{figure(system(), "Three lanes, each read left to right: live data into models, training into an artifact, and the artifact into serving and clients. The curved arrow is the only hand-off between lanes: the verified artifact. Blue marks product logic; dark marks the web and API edge.", "FIG 2.1")}
{table(["#", "Boundary", "Interface", "Contract", "On failure"],
 [["1", "Feed → <code>observe()</code>", "HTTPS GET, JSON, retries 30/60/120 s", "city, 60-min window, 7-day profile, freshness ok; rows need ≥3 buses and 0 &lt; speed ≤ 130 km/h; source ≤ 1,800 s old", "Whole snapshot rejected; row-level rejects are counted and hashed, never silently dropped"],
  ["2", "Training → export", "<code>python -m service.export --run … --output …</code>", "Fixed-shape batch-1 ONNX, PyTorch parity report, scaler and sensor order in the manifest, SHA-256 of the model", "Export fails; no artifact is promoted"],
  ["3", "Artifact → API", "Directory at <code>ARTIFACT_DIR</code>", "schema 1 or 2; 12 history / 12 horizon / 300 s cadence; ≤ 512 nodes; model SHA matches", "Startup logs the error, <code>runtime = None</code>; <code>/readyz</code> returns 503, <code>/healthz</code> stays 200"],
  ["4", "Allocator library", "<code>allocate(links, batches, detour)</code>", "Unique route keys, no repeated link in a route, finite positive seconds and capacity", "<code>ValueError</code> before any assignment"],
  ["5", "Koa → Python", "HTTP proxy, 30 s upstream timeout", "<code>/api/*</code> only; strict CSP on every response", "502/504 JSON error with no path or stack"]])}

<h2>One forecast request</h2>
{figure(sequence(), "Lanes are processes or classes; numbers are the order of events. Every rejection happens before the model runs, so a malformed or abusive request never reaches ONNX.", "FIG 2.2")}
{metrics([("0.14", "ms", "pydantic validation of a 207-sensor request", "measured"), ("0.79", "ms", "model call plus feature build (directed MLP)", "measured"),
          ("2.84", "ms", "of the same request spent rendering JSON, the dominant cost", "measured"), ("16-23", "ms", "ST-Mamba <code>session.run</code>, p50, 207 sensors", "measured")])}
{callout("Capacity arithmetic (not a load test)", "<p>Two inference slots (<code>BoundedSemaphore(2)</code>), one ONNX thread each. A directed-MLP request costs about 3.8 ms end to end (0.14 validate, 0.79 model, 2.84 render), so a single core tops out near 260 requests/s in the best case; the Python GIL means the two slots do not double that. The shipped limiter (30 forecast posts per minute, process-wide) is a demo guard, so the real ceiling is policy, not compute. Put your own gateway in front and raise <code>per_minute</code> only there. ST-Mamba at 16 to 23 ms per call allows roughly 40 requests/s per core.</p>", "warn")}

<h2>Data contracts</h2>
{table(["Object", "Shape / type", "Notes"],
 [["Raw history", "<code>[time, sensor, 1]</code> float speed, mph", "Zero or <code>null</code> means missing. A true standstill is indistinguishable and is an accepted limitation."],
  ["Model input", "<code>[B, 12, N, 5]</code>", "z-speed (train-only scaler), observed mask, sin and cos of time of day, weekday / 6"],
  ["Target", "<code>[B, 12, N]</code> raw mph", "Horizons 5 to 60 min; loss masked to observed targets"],
  ["Forecast output", "<code>[12, N]</code> point + optional lower/upper", "Interval = point ± (−ln(1 − level)) × scale: a Laplace central interval at level 0.5, 0.8 or 0.9"],
  ["Risk head (optional)", "<code>[12, N]</code> probability", "P(speed &lt; <code>slow_threshold_mph</code>) at each horizon"],
  ["Allocator batch", "<code>trips: int</code>, <code>routes: name → [link,…]</code>", "Seconds per link, capacity, background, residual and caution are all in the same window and vehicle units"]])}
{snip('''{
  "schema_version": 2,
  "model_id": "synthetic-stmamba-v1",     // routed models report architecture: xgboost_router
  "network_id": "...",                    // must match the request exactly
  "nodes": 60, "sensor_ids": ["..."],     // order is part of the contract, <= 512
  "history": 12, "horizon": 12, "cadence_seconds": 300,
  "scaler": [mean, std],                  // fitted on positive training readings only
  "timezone": "<IANA zone>",              // calendar features use local time
  "model_sha256": "...",                  // verified before the session is created
  "has_uncertainty": true, "interval_method": "laplace",
  "max_silent_fraction": 0.0,             // schema 2: tolerated share of sensors with no history
  "slow_threshold_mph": null,             // schema 2: set when a risk head is exported
  "data_kind": "synthetic" | "real",
  "limitations": ["..."]                  // echoed into every response's warnings
}''', "jsonc", "manifest.json (abridged; field names are those read by service/runtime.py)")}

<h2>Runtime topologies</h2>
{table(["Topology", "Components", "Use when", "Trade-off"],
 [["<strong>A. Library</strong>", "<code>controllers.coordination</code> imported into your service", "You already hold links, capacities and a batch", "Zero network hop (0.84 ms for 36 trips); you own state and capacity data"],
  ["<strong>B. Forecast API</strong>", "<code>service/app.py</code> container + artifact", "You need speed forecasts for a fixed sensor network", "Stateless, horizontally scalable; limiter is per process"],
  ["<strong>C. Planner host</strong>", "Koa (Bun) → <code>web/server.py</code> + archive", "Interactive corridors, time/distance/fuel comparison, Route lab", "Needs a Python host and a snapshot archive"],
  ["<strong>D. Static guide</strong>", "Next.js or SvelteKit static export on Pages", "Documentation only", "Interactive pages degrade to an offline state"]])}

<h2>Invariants</h2>
<ul>
<li><strong>Deterministic and stateless.</strong> Same request, same artifact, same answer; no history is stored between calls.</li>
<li><strong>Fail closed at startup.</strong> A checksum mismatch, bad schema or wrong tensor shape leaves the service alive but not ready.</li>
<li><strong>Validate before compute.</strong> Size, rate, schema, identity and completeness are all checked before the ONNX session sees data.</li>
<li><strong>No hidden demand.</strong> A trip that fits no route is counted as overflow; allocation never drops it.</li>
<li><strong>Units are explicit.</strong> mph in the forecast API, km/h in the India pipeline, seconds and vehicles in the allocator; conversions live at the boundary.</li>
</ul>

<h2>Failure behavior</h2>
{table(["Condition", "Where", "Response", "Operator signal"],
 [["Artifact checksum or shape mismatch", "<code>ForecastRuntime.__init__</code>", "503 <code>model_unavailable</code> on every route that needs it", "<code>/readyz</code> = 503; startup log with stack"],
  ["Body over 256 KiB", "<code>RequestLimits</code>", "413 <code>body_too_large</code>", "none (client error)"],
  ["More than 30 forecast posts in 60 s", "<code>RequestLimits</code>", "429 <code>rate_limited</code>, <code>Retry-After: 60</code>", "client sees header"],
  ["Both inference slots busy", "route", "429 <code>busy</code>, <code>Retry-After: 2</code>", "client backs off"],
  ["Schema or alignment violation", "pydantic", "422 <code>invalid_request</code> with <code>field</code> and <code>message</code> per error", "none"],
  ["History over 50% missing, or too many silent sensors", "runtime", "422 <code>invalid_history</code>", "none"],
  ["Non-finite or negative model output", "runtime", "503 <code>inference_failed</code>", "<code>request_id</code> in the log"],
  ["Bad or missing <code>X-API-Key</code> (when <code>API_KEY</code> set)", "route", "401 <code>unauthorized</code> (constant-time compare)", "none"],
  ["Stale planner stamp / no connected path", "<code>web/server.py</code>", "409 reload / 422", "none"]])}
"""
