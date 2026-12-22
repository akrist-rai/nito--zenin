from lib.dia import Dia
from lib.ui import callout, chip, figure, metrics, sh, snippet, snip, table

PAGE = dict(slug="serving-api", title="Serving API", lede=(
    "A small, stateless FastAPI service. It loads one verified model artifact at startup and answers one question: given the last hour "
    "of speeds on a known set of sensors, what happens over the next hour. Everything else in the file exists to make that call "
    "safe to expose: bounded bodies, strict schemas, a rate window, a concurrency cap and a runtime that refuses to start on a corrupt artifact."),
    tags=[chip("built", "FastAPI 0.168"), chip("built", "ONNX Runtime"), chip("built", "fail-closed startup")])


def guards():
    d = Dia(1000, 330, "Request guard order", "Body cap 413, rate window 429, schema 422, API key 401, capacity 429, model errors 422 and 503.")
    d.chain([("shield", "BODY", ["streamed, ≤ 256 KiB", "413 body_too_large"], "plain"), ("gauge", "RATE", ["30 / 60 s, whole process", "429 rate_limited"], "plain"),
             ("check", "SCHEMA", ["pydantic, extra=forbid", "422 invalid_request"], "plain"), ("lock", "AUTH", ["X-API-Key, if set", "401 unauthorized"], "acc"),
             ("layers", "CAPACITY", ["2 concurrent slots", "429 busy"], "plain")], 70, 100, 900, r=34, room=185)
    d.arrow([(900, 150), (900, 224)], "acc")
    d.obj(900, 262, "gauge", "PREDICT", ["422 invalid_history", "503 inference_failed"], "dk", r=30, room=200, above=False)
    d.text(10, 26, "cheapest checks first; the model is the last thing to run", "t-cap")
    return d.svg()


def body():
    return f"""
{metrics([("5", "", "routes on the forecast service (plus the planner routes, when enabled)", "built"), ("256", "KiB", "maximum request body, enforced while streaming", "built"),
          ("30", "/min", "forecast and India POSTs per process, not per client", "built"), ("2", "", "concurrent inference slots; the third caller gets 429 with Retry-After", "built")], dark_first=True)}

<h2>Endpoints</h2>
{table(["Method", "Path", "Purpose", "Auth"],
 [["GET", "<code>/healthz</code>", "process is up (always 200)", "none"],
  ["GET", "<code>/readyz</code>", "503 until an artifact loaded and verified; 200 with the <code>model_id</code>", "none"],
  ["GET", "<code>/v1/models</code>", "the manifest of the loaded model", "none"],
  ["GET", "<code>/v1/examples/{{model_id}}</code>", "a valid request body for that model; start here", "none"],
  ["POST", "<code>/v1/forecast</code>", "12 × N speeds in; 12 × N point, interval and optional risk out", "<code>X-API-Key</code> when <code>API_KEY</code> is set"],
  ["POST", "<code>/v1/india/…</code>", "India-archive routes (<code>service/india.py</code>); mounted only when <code>INDIA_DIR</code> is set", "same limits"]],
 caption="Forecast service")}
{table(["Method", "Path", "Purpose"],
 [["POST", "<code>/api/coordination/allocate</code>", "split batches of trips over routes; stateless; ≤ 1,000 trips, ≤ 50 batches, ≤ 1,000 links"],
  ["GET", "<code>/api/coordination/replay?demand=36&amp;event=delay&amp;seed=7</code>", "deterministic simulator: <code>event</code> is <code>delay</code>, <code>shift</code> or <code>none</code>"]],
 caption="Planner routes (<code>web/coordination.py</code>); Koa forwards <code>/api/*</code> to Python")}
<p>OpenAPI is generated at <code>/docs</code> and <code>/openapi.json</code>. All forecast matrices are <code>[horizon, sensor]</code>: row 0 is five minutes ahead, column order is the <code>sensor_ids</code> order of the request, which must equal the model's catalog.</p>

<h2>Guard order</h2>
{figure(guards(), "Each stage costs less than the next, so abusive traffic is turned away before it can reach the model. All errors share one JSON envelope: <code>{{error: {{code, message, details?}}}}</code>.", "FIG 7.1")}

<h3>Body cap and rate window: an ASGI middleware</h3>
{snippet("service/app.py", "class RequestLimits:", "        await self.app(scope, replay, send)",
 "<p>Wraps the whole app. For forecast and India POSTs it first checks a sliding 60-second window of call times, then reads the body chunk by chunk, aborting as soon as the running size exceeds 256 KiB, then replays the buffered body to the app.</p>",
 "<ul><li>The size check happens <em>while receiving</em>, so a client that lies about <code>Content-Length</code> or streams forever cannot make the server buffer more than the cap.</li><li>The limit is process-wide on purpose. The source comment says &quot;no client IP trust&quot;: behind a proxy every client shares one address, and a spoofable header must not become an identity.</li><li>The deque holds at most 30 timestamps: memory is bounded regardless of traffic.</li></ul>",
 title="service/app.py · RequestLimits")}

<h3>Schema: strict by default</h3>
{snippet("service/schemas.py", "Speed = Annotated", ("        return value", 2),
 "<p>Speeds are finite floats in [0, 150] or <code>null</code> (missing); strict mode rejects strings and ints-as-floats. Exactly 12 rows of 1–512 values. <code>extra='forbid'</code> turns a misspelled field into a 422 rather than silently ignoring it. <code>observed_at</code> must carry a UTC offset and sit on a five-minute boundary.</p>",
 "<ul><li>Alignment matters: the runtime derives time-of-day features from <code>observed_at</code>, so an unaligned timestamp would shift every calendar feature.</li><li><code>null</code> is the supported way to say &quot;sensor offline&quot;; zero is also treated as missing by the runtime. Never send <code>-1</code> or <code>NaN</code>.</li><li><code>interval_level</code> is one of 0.5, 0.8, 0.9, a closed set that keeps the response schema stable.</li></ul>",
 title="service/schemas.py · ForecastRequest")}

<h3>The route</h3>
{snippet("service/app.py", "    @app.post('/v1/forecast'", "            capacity.release()",
 "<p>Checks the optional API key in constant time, resolves the model, tries to take one of two inference slots without waiting, runs <code>engine.predict</code>, and maps exceptions to the envelope: <code>ValueError</code> (bad history) → 422, anything else → 503 and a logged traceback. The slot is always released.</p>",
 "<ul><li><code>BoundedSemaphore(2)</code> with <code>blocking=False</code> converts overload into an immediate 429 with <code>Retry-After: 2</code> instead of a growing queue. Latency stays flat; callers decide whether to retry.</li><li>Every success gets a UUID <code>request_id</code>, returned in the body and the <code>X-Request-ID</code> header, and logged with the duration. Request payloads are never logged.</li><li><code>secrets.compare_digest</code> avoids a timing side channel on the key.</li></ul>",
 title="service/app.py · /v1/forecast")}

<h2>Startup is fail-closed</h2>
<p>The runtime validates the artifact before it will serve. If anything below fails, the app still starts so that <code>/healthz</code> works, but <code>/readyz</code> and every model route return 503 <code>model_unavailable</code>, and the traceback is logged.</p>
{snippet("service/runtime.py", "        if m['schema_version'] not in (1, 2)", "            raise ValueError('Artifact output shape mismatch')",
 "<p>Verifies the schema version and the fixed 12 × 12 × 5-minute contract, the sensor catalog (1–512, unique, count matches), a finite positive scaler, the <strong>SHA-256 of <code>model.onnx</code></strong>, the declared capabilities, and the ONNX graph's own input and output shapes. Then it opens one CPU session with one thread.</p>",
 "<ul><li>A truncated upload, a mismatched manifest, or a model exported for a different sensor count is a startup failure with a clear message, not a wrong forecast at 08:00.</li><li>One intra-op thread keeps latency predictable under the two-slot cap; scale by running more processes, not more threads.</li><li>The runtime imports numpy and onnxruntime only: no PyTorch in the serving image.</li></ul>",
 title="service/runtime.py · ForecastRuntime.__init__")}

<h2>Errors</h2>
{table(["Status", "Code", "When", "Client action"],
 [["413", "<code>body_too_large</code>", "body exceeds 256 KiB", "send ≤ 512 sensors × 12 frames"],
  ["422", "<code>invalid_request</code>", "schema failure; <code>details[]</code> lists field paths", "fix the field"],
  ["422", "<code>invalid_history</code>", "ids or order differ from the catalog; &gt; 50% of readings missing; too many silent sensors", "fetch <code>/v1/examples</code> and compare"],
  ["401", "<code>unauthorized</code>", "key required and wrong or absent", "send <code>X-API-Key</code>"],
  ["404", "<code>unknown_model</code>", "<code>model_id</code> not the loaded one", "read <code>/v1/models</code>"],
  ["429", "<code>rate_limited</code> · <code>busy</code>", "30/min window · both slots busy", "wait <code>Retry-After</code> (60 s · 2 s)"],
  ["503", "<code>model_unavailable</code> · <code>inference_failed</code>", "no verified artifact · model error or non-finite output", "retry later; check logs by <code>request_id</code>"]])}

<h2>Calling it</h2>
{sh('''BASE=http://127.0.0.1:8000
MODEL=$(curl -s $BASE/v1/models | python -c "import sys,json;print(json.load(sys.stdin)['models'][0]['model_id'])")
curl -s $BASE/v1/examples/$MODEL > request.json
curl -s -X POST $BASE/v1/forecast -H 'Content-Type: application/json' -H "X-API-Key: $API_KEY" -d @request.json''', "curl")}
{snip('''import requests

base = "http://127.0.0.1:8000"
model_id = requests.get(f"{base}/v1/models", timeout=5).json()["models"][0]["model_id"]
body = requests.get(f"{base}/v1/examples/{model_id}", timeout=5).json()

# Replace body["speeds"] with your last 12 five-minute frames; None = sensor offline.
r = requests.post(f"{base}/v1/forecast", json=body, headers={"X-API-Key": KEY}, timeout=10)
if r.status_code == 429:
    wait = int(r.headers["Retry-After"])        # 2 (busy) or 60 (rate window)
r.raise_for_status()
out = r.json()
horizon_15min = 2                                # row 0 = +5 min
print(out["point"][horizon_15min][0], out["lower"][horizon_15min][0], out["upper"][horizon_15min][0])
print(out["warnings"], out["request_id"])''', "python", "client.py")}
{snip('''const res = await fetch(`${base}/v1/forecast`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-API-Key": key },
  body: JSON.stringify(body),
});
if (!res.ok) {
  const { error } = await res.json();          // { code, message, details? }
  throw new Error(`${res.status} ${error.code}`);
}
const { point, lower, upper, warnings } = await res.json();   // each [12][N]''', "javascript", "client.mjs")}
{snip('''{
  "request_id": "6f1c…",       "model_id": "…",         "artifact_sha256": "…",
  "network_id": "…",           "data_kind": "…",        "units": "mph",
  "observed_at": "2012-01-02T08:00:00+00:00",
  "forecast_timestamps": ["…T08:05:00+00:00", "…", "…T09:00:00+00:00"],
  "sensor_ids": ["…"],
  "point": [[…N values…], … 12 rows],
  "lower": [[…]], "upper": [[…]],
  "interval_method": "laplace", "nominal_coverage": 0.8,
  "input_missing_fraction": 0.0,
  "warnings": ["…"]
}''', "json", "response (abridged)")}
<p>Optional fields appear when the artifact supports them: <code>slow_probability</code> and <code>slow_threshold_mph</code> (risk head), <code>silent_sensor_ids</code>, and <code>routing</code> (router artifacts). Intervals are untruncated model outputs; lower bounds can be negative, and the runtime says so in <code>warnings</code> instead of clipping.</p>

<h2>Configuration</h2>
{table(["Variable", "Default", "Effect"],
 [["<code>ARTIFACT_DIR</code>", "<code>artifacts/synthetic-stmamba-v1</code>", "directory with <code>manifest.json</code> and <code>model.onnx</code>"],
  ["<code>API_KEY</code>", "unset", "when set, <code>/v1/forecast</code> requires a matching <code>X-API-Key</code>"],
  ["<code>CORS_ORIGINS</code>", "docs origin + localhost:3000", "comma-separated allow-list; methods GET and POST; no credentials"],
  ["<code>INDIA_DIR</code>", "unset", "mounts the India routes over this archive directory"],
  ["<code>PORT</code>", "7860 in the image", "uvicorn port; run <code>--workers 1</code> (limits are per process)"],
  ["<code>OMP_NUM_THREADS</code>, <code>OPENBLAS_NUM_THREADS</code>", "1", "keeps numpy from oversubscribing a small CPU"]])}
{callout("The bundled model is a demo", "<p>The default artifact is trained on synthetic data and says so in its <code>limitations</code>, which are echoed in every response's <code>warnings</code>. Replace it with an artifact exported from a real run before you rely on the numbers; the API does not change.</p>", "warn")}
"""
