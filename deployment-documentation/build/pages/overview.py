from lib.dia import Dia, lines
from lib.ui import callout, card, chip, figure, grid, snippet, steps, table

PAGE = dict(slug="overview", title="The solution", lede=(
    "Selfish routing is a known failure mode: if every rider is sent down the individually fastest route, the shared junction "
    "becomes the slowest part of everyone's trip. Nito Zenin treats a departure batch as one allocation problem, prices each "
    "route by the delay it adds to <em>everyone</em>, and keeps the result inside a per-rider detour cap."),
    tags=[chip("built", "allocator built"), chip("measured", "forecasters measured"), chip("simulated", "coordination benchmarked in simulation")])


def congestion_chart():
    # t(x) = 1 + 0.35 x^2  (per-trip multiplier); marginal = d/dx [x t(x)] = 1 + 1.05 x^2
    xs = [round(i * 0.25, 2) for i in range(0, 9)]
    avg = [1 + 0.35 * x * x for x in xs]
    mar = [1 + 1.05 * x * x for x in xs]
    return lines([f"{x:g}" for x in xs], [("marginal cost", mar, "ln-c"), ("average time", avg, "ln-a")], ymin=1, ymax=5.2,
                 xlabel="load / capacity", ylabel="time multiplier", title="Average time and marginal cost against load", unit="x", legend_right=True)


def loop_diagram():
    d = Dia(1000, 560, "Closed control loop", "Observe flows, forecast speed, allocate a batch, riders choose, an independent cohort feeds the detector, and a warning adds caution to the next allocation.")
    top, bot, r = 150, 360, 36
    xs = [110, 370, 630, 890]
    row1 = [("pin", "OBSERVE", ["link speeds, flows", "independent choice counts"], "soft"), ("graph", "FORECAST", ["12 horizons x 5 min", "mean + Laplace spread"], "plain"),
            ("split", "ALLOCATE", ["counts per route", "marginal cost, 20% cap"], "acc"), ("people", "ADVISE", ["quota per route", "opt-in riders only"], "dk")]
    row2 = [("database", "NETWORK STATE", ["links, capacity, background", "residual pressure"], "soft"), ("clock", "LEARN WAITS", ["period 40-150 s search", "median profile by phase"], "plain"),
            ("detector", "DETECT", ["ShareCusum on the cohort", "score >= 8 nats: alert"], "plain"), ("car", "RIDERS CHOOSE", ["accept, decline, ignore", "cohort stays unadvised"], "plain")]
    for i, (ic, ti, su, kd) in enumerate(row1):
        d.obj(xs[i], top, ic, ti, su, kd, r=r, room=230, badge=i + 1, above=True)
    for i, (ic, ti, su, kd) in enumerate(row2):
        d.obj(xs[i], bot, ic, ti, su, kd, r=r, room=230, badge=(None, 7, 6, 5)[i])
    for i in range(3):
        d.arrow([(xs[i] + r + 14, top), (xs[i + 1] - r - 14, top)], "acc")
        d.arrow([(xs[i + 1] - r - 14, bot), (xs[i] + r + 14, bot)], "acc")
    d.arrow([(xs[3], top + r + 12), (xs[3], bot - r - 12)], "acc")
    d.arrow([(xs[2], bot - r - 12), (xs[2], top + r + 12)], "jam", label="caution +20 s", lpos=(xs[2] + 14, (top + bot) / 2), lanchor="start")
    d.arrow([(xs[1], bot - r - 12), (xs[1], top + r + 12)], "acc", label="expected wait", lpos=(xs[1] + 14, (top + bot) / 2), lanchor="start")
    d.arrow([(xs[0], bot - r - 12), (xs[0], top + r + 12)], "dash")
    d.text(500, 548, "Stages 1-4 exist in code. Stages 5-7 run inside the simulator (Route lab and replay); no partner app closes the loop yet.", "t-sub", "middle")
    return d.svg()


def body():
    return f"""
<h2>Why batches, not riders</h2>
<p>Per-rider routing assumes the road is unchanged by your advice. It is not: link time grows with load, so the cost a rider imposes on others (<strong>marginal cost</strong>) exceeds the time that rider experiences (<strong>average cost</strong>). With the congestion curve used throughout this repository, <code>t(x) = t0 (1 + 0.35 x²)</code> where <code>x = load / capacity</code>, the gap is a factor of three at capacity.</p>
{figure(congestion_chart(), "At x = 1 a trip feels 1.35x its free-flow time but costs the network 2.05x. Routing by average time ignores the red curve; the allocator minimizes it.", "FIG 1.1")}
<p>Two derived facts drive the whole design:</p>
<ol>
<li>Spare capacity on a bypass is worth most exactly where the main link is near capacity, because the red curve is steepest there. A small diversion buys a large saving.</li>
<li>The saving disappears if riders already spread themselves (a softmax baseline) or if you divert so many that the bypass becomes the new bottleneck. Hence a hard cap on detour and an overflow tally instead of silent over-assignment.</li>
</ol>

<h2>Four mechanisms</h2>
{table(["#", "Mechanism", "Job", "Input → output", "Code", "State"],
 [["1", "<strong>Forecaster</strong>", "Predict speed 5 to 60 min ahead with a spread", "<code>[12, N, 5]</code> history → <code>[12, N]</code> mean + log-scale", "<code>model/st_mamba.py</code>", chip("measured")],
  ["2", "<strong>Wait learner</strong>", "Learn a recurring wait (a signal cycle) from timestamps alone", "(arrival, wait) pairs → profile by phase", "<code>controllers/patterns.py: learn_wait</code>", chip("simulated")],
  ["3", "<strong>Share detector</strong>", "Notice that riders stopped choosing a route, without diagnosing why", "choice counts per window → alert flag", "<code>controllers/patterns.py: ShareCusum</code>", chip("simulated")],
  ["4", "<strong>Allocator</strong>", "Split a departure batch across routes", "links, batches, detour cap → counts, loads, overflow", "<code>controllers/coordination.py: allocate</code>", chip("built")]])}

<h2>The control loop</h2>
{figure(loop_diagram(), "The loop with its seven stages. The solid blue path is advice; the red edge is the detector's caution; the dashed edge is network state feeding both forecaster and allocator.", "FIG 1.2")}
{steps("<b>Observe</b> link speeds, background flow and, separately, how many <em>unadvised</em> riders pick each route. The cohort must stay independent or the detector would watch its own output.",
       "<b>Forecast</b> speeds. The allocator takes seconds per link, so any forecaster that emits seconds can sit here.",
       "<b>Allocate</b> the batch one trip at a time, each to the route that adds least total delay, inside the detour cap.",
       "<b>Advise</b> only riders who opted in; the quota per route is the output, not a per-rider instruction.",
       "<b>Riders choose</b>. Declines and ignores are expected; unadvised riders are the control group.",
       "<b>Detect</b> a sustained fall in the cohort's share on a route. Two consecutive weak windows (or a CUSUM score of 8 nats) raise a flag.",
       "<b>Learn waits</b> that repeat with a period, so the next batch is priced with the expected wait instead of the median.")}

<h2>The core algorithm, in thirteen lines</h2>
<p>This is the actual decision rule, excerpted from the repository. The rest of the page set is the engineering around it.</p>
{snippet("controllers/coordination.py", "# Interleave cohorts so one large origin", "overflow += int(excess > 0)",
 "<p>Loops over trips, alternating between cohorts so a large origin cannot consume all headroom first. For each trip it scores every route as <code>(excess, marginal, eta)</code>, discards routes whose ETA is more than <code>detour</code> above the best, and takes the lexicographic minimum: least added overload, then least added total delay, then fastest.</p>",
 "<ul><li><b>Fairness across origins</b> comes from the interleave, not a quota.</li><li><b>The detour cap</b> bounds the worst-case extra ETA for a diverted rider at 20%.</li><li><b>Overload is minimized first</b>, so spare capacity is used before any link is pushed past it.</li><li>Complexity is O(trips x routes x path length): 0.84 ms for 36 trips, 0.4 to 0.6 s at the 1,000-trip API ceiling.</li></ul>")}

<h2>Design constraints</h2>
{grid(2,
 card("System-optimal, not user-optimal", "<p>The objective is total vehicle-minutes of everyone on the network, including people who never see the advice. Nonparticipant delay is reported next to the saving.</p>", "Objective", "gauge"),
 card("Opt-in and aggregate", "<p>Inputs are counts and capacities. The allocation endpoint accepts no rider identity, stores nothing and reserves no capacity between calls.</p>", "Privacy", "shield"),
 card("Stateless, CPU-only serving", "<p>Forecasts run in ONNX Runtime on one CPU thread (about 103 MB for the full app). The API holds no history; every request carries its own window.</p>", "Operations", "server"),
 card("Bounded burden", "<p>Each rider's predicted detour is rechecked after every assignment against a 20% cap. When every option is saturated the trip is tallied as overflow, not hidden.</p>", "Fairness", "people"))}

<h2>What is in the repository</h2>
{table(["Package", "Role", "Entry points", "Lines"],
 [["<code>controllers/</code>", "Allocator, detector, wait learner, splitting, replay, closed-loop simulator", "<code>allocate</code>, <code>ShareCusum</code>, <code>learn_wait</code>, <code>replay</code>", "1,073"],
  ["<code>model/</code>", "ST-Mamba, directed MLP, baselines", "<code>STMamba</code>, <code>DirectedMLP</code>, <code>MambaBlock</code>", "347"],
  ["<code>service/</code>", "FastAPI forecast service, ONNX runtime, router, export", "<code>create_app</code>, <code>ForecastRuntime</code>", "703"],
  ["<code>india/</code>", "Bus-feed collection, validation, archive, corridor and fuel scenarios, adaptive models", "<code>observe</code>, <code>temporal_pairs</code>, <code>compare</code>", "1,539"],
  ["<code>utils/</code>", "Metrics, conformal intervals, checkpoints, provenance", "<code>conformal.py</code>, <code>metrics.py</code>", "225"],
  ["<code>nito-zenin/</code>", "Koa server, Svelte planner, Route lab and guide (Bun)", "<code>server/app.ts</code>, <code>src/routes/</code>", "TypeScript"]])}
{callout("Evidence labels used in these docs", "<p>"
 + chip("measured") + " a number taken from real data &nbsp; " + chip("simulated") + " produced by a simulator in the repo &nbsp; " + chip("assumed") + " an input we chose &nbsp; "
 + chip("built") + " code exists and is tested &nbsp; " + chip("not-built") + " specified, not implemented. Every benchmark states its dataset, seeds and interval on the <a href='benchmarks.html'>Benchmarks</a> page.</p>")}
"""
