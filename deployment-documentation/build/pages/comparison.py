from lib.dia import Dia
from lib.ui import callout, chip, figure, metrics, table

PAGE = dict(slug="comparison", title="Comparison", lede=(
    "Nito Zenin is often asked about next to Google Maps, Waze and signal-control systems. They mostly answer different questions. "
    "This page compares <strong>what each system decides</strong>, for whom, and with what information, using public descriptions of "
    "those products. It is an architectural comparison: no head-to-head benchmark against any of them has been run."),
    tags=[chip("assumed", "public descriptions only"), chip("not-built", "no head-to-head benchmark")])


def layers():
    d = Dia(1000, 500, "Who decides what", "Four layers: data providers, per-user navigation, a coordination layer, and supply-side signal control.")
    rows = [
        (70, "DATA", [("bus", "TomTom · HERE", ["probe + incident feeds"], "soft"), ("signal", "agency sensors", ["loops · buses · cameras"], "soft")]),
        (220, "PER-USER ROUTING", [("route", "Google Maps · Waze", ["fastest route for you"], "plain"), ("people", "ride-hail dispatch", ["match a driver to you"], "plain")]),
        (370, "COORDINATION  (this project)", [("split", "Nito Zenin allocator", ["a batch, jointly"], "acc"), ("detector", "cohort monitor", ["did advice change behavior?"], "acc")]),
    ]
    for y, label, items in rows:
        d.zone(8, y - 54, 640, 150, label)
        for j, (ic, ti, su, kd) in enumerate(items):
            d.obj(190 + j * 290, y + 4, ic, ti, su, kd, r=28, room=260)
    d.zone(680, 16, 312, 468, "SUPPLY SIDE")
    d.obj(836, 160, "signal", "SCATS · SCOOT", ["adaptive signal timing"], "plain", r=30, room=280)
    d.obj(836, 340, "graph", "SUMO · MATSim", ["offline simulators"], "soft", r=30, room=280)
    return d.svg()


def body():
    return f"""
{metrics([("0", "", "head-to-head benchmarks against any product on this page", "not-built"), ("4", "", "layers of the traffic stack: data, per-user routing, coordination, supply-side control", "built"),
          ("1", "", "layer this project occupies: coordination of a batch, between data and advice", "built"), ("complementary", "", "most of these systems are inputs or channels, not competitors", "assumed")], dark_first=True)}
{callout("How this comparison was made", "<p>Statements about third-party products come from what their operators say publicly about their own systems. They can be incomplete or out of date, and internal details are not public. Nothing here says a product is worse; it says what it is built to optimize. Nito Zenin's own numbers are on <a href='benchmarks.html'>Benchmarks</a>, with their conditions.</p>", "note")}

<h2>Where each system sits</h2>
{figure(layers(), "Data providers supply speeds; navigation apps and dispatch choose a route or a driver for one person; Nito Zenin chooses how a batch is split; signal-control systems change the road's supply; simulators test scenarios offline. A deployment can use several at once.", "FIG 11.1")}

<h2>What each one optimizes</h2>
{table(["System", "Decision it makes", "Optimizes", "Coordinates across users?", "Where Nito Zenin differs"],
 [["<strong>Google Maps</strong>", "a route and ETA for one user, per request", "that user's predicted travel time (and options such as fuel efficiency); uses live and historical traffic and learned ETA models", "not described publicly as joint allocation across users", "chooses a split for a batch by marginal cost over shared links; an ETA is an input, not the goal"],
  ["<strong>Waze</strong>", "a route per user, with crowd-sourced reports", "that user's travel time from live reports and speeds; partner programs share data with agencies", "no public joint allocation", "the cohort monitor measures whether advice changed behavior; crowd reports are an optional data source"],
  ["<strong>TomTom · HERE</strong>", "traffic data, ETAs and routing as APIs", "accuracy and coverage of speeds, incidents and ETAs", "supply data to others who route", "a consumer of this kind of feed; the forecaster here is a small replaceable stand-in"],
  ["<strong>Ride-hail dispatch</strong>", "which driver serves which rider, plus pricing", "pickup wait, utilization, marketplace balance", "yes, across riders and drivers, but over a different decision (assignment)", "assigns routes, not drivers; no price, no marketplace"],
  ["<strong>SCATS · SCOOT · SURTRAC</strong>", "signal timings from detector data", "delay and stops at junctions, from the supply side", "indirectly: all drivers see the same signals", "acts on what routes people take, not on the signals; both could run on one corridor"],
  ["<strong>SUMO · MATSim</strong>", "nothing live; simulated scenarios", "fidelity of microscopic or agent-based behavior", "yes, inside the model", "a minimal, deterministic replay with five policies; could be validated against one of these"],
  ["<strong>Research forecasters</strong> (graph-sequence models on METR-LA)", "predicted speeds", "error on a benchmark split", "n/a", "same task; here wrapped with ONNX export, a strict API and a coordination layer; the accuracy numbers are not comparable across papers' splits"]])}

<h2>What this project does that the others do not (and the reverse)</h2>
{table(["Capability", "Nito Zenin", "Typical navigation app", "Adaptive signals", "Offline simulator"],
 [["Batch-level route allocation", "built", "not described publicly", "—", "possible, offline"],
  ["Per-rider personalization", "not built (counts only, by design)", "central feature", "—", "agent-level"],
  ["Real map data and turn restrictions", "not built (bus corridors only)", "built", "n/a", "built"],
  ["Live traffic at city scale", "not built (METR-LA offline; per-city bus feed)", "built", "detector-level", "no"],
  ["Behavior-change detection", "built, simulated only", "unknown", "—", "—"],
  ["Real-world result", "none yet", "very large user bases", "decades of deployments", "decades of studies"],
  ["Open, inspectable, runs offline", "built", "no", "varies", "yes"]])}
<p>The last two rows are the honest summary. Nito Zenin's contribution is a <em>mechanism</em> and an open, inspectable implementation of it. The established systems have scale, map quality and field history that it does not.</p>

<h2>How they can combine</h2>
{table(["Pairing", "How", "Who owns what"],
 [["TomTom or HERE feed → forecaster", "post the last 12 five-minute frames for a link set; get 12 horizons with intervals", "provider owns data; you own the model and its limits"],
  ["Allocator → navigation app", "the app asks for counts per route for opted-in riders and applies them as quotas", "the app owns the rider and the UI; the allocator is a function"],
  ["Allocator → signal control", "feed predicted flows to a signal system and keep route advice and timing from fighting each other", "the agency owns signals; needs agreement on one objective"],
  ["Simulator → allocator", "validate the cost curve and rider model against SUMO or MATSim before any pilot", "planners own the scenario"]])}
{callout("Short answer to “why not just use Google Maps?”", "<p>You can, and for one rider you should. The question this project asks begins where that stops: when many riders ask for the same corridor at the same time, who decides how they are spread? A per-user router has no reason to answer that, because each answer is correct for its own user. The claim here is not that a better router exists. It is that a batch decision exists, that in simulation it saves 9.09% against a herd and about 0.18% against riders who already spread by a logit rule (see the sensitivity), and that the simplest thing it needs from you is an opt-in cohort and a monitor.</p>", "note")}
"""
