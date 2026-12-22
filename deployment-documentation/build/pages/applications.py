from lib.dia import Dia
from lib.ui import callout, card, chip, figure, grid, metrics, table

PAGE = dict(slug="applications", title="Applications", lede=(
    "Nito Zenin is two reusable pieces, not an app: a <strong>forecaster</strong> that turns recent speeds into the next hour, and an "
    "<strong>allocator</strong> that splits a batch of trips over routes so the shared links do not jam. Each use case below names who "
    "holds the decision, what they would call, and the smallest honest first step."),
    tags=[chip("built", "forecaster + allocator libraries"), chip("unproven", "no field deployment yet"), chip("not-built", "no partner integration")])


def ladder():
    d = Dia(1000, 330, "Integration ladder", "Shadow, advisory, opt-in pilot, closed loop; each rung adds authority and requires more evidence.")
    d.chain([("terminal", "1 · SHADOW", ["run beside your system", "log, do not act"], "soft"), ("book", "2 · ADVISORY", ["show to operators", "they decide"], "plain"),
             ("people", "3 · OPT-IN PILOT", ["advise willing riders", "keep a control cohort"], "acc"), ("route", "4 · CLOSED LOOP", ["detector feeds back", "allocation adapts"], "dk")], 76, 125, 875, r=36, room=210)
    for i, x in enumerate([125, 375, 625, 875]):
        d.text(x, 230 + (i % 2) * 0, ["evidence: 422 rate, MAE", "evidence: operators agree", "evidence: control cohort", "evidence: cohort share holds"][i], "t-sub", "middle")
    d.text(500, 300, "move right only when the evidence under the current rung is in hand", "t-cap", "middle")
    return d.svg()


def where():
    d = Dia(1000, 420, "Where it plugs in", "Data providers feed the forecaster; the allocator sits between demand and the channel that delivers advice.")
    y = 140
    for x, ic, ti, su, kd in ((110, "bus", "Speed data", ["loops · buses · probes"], "soft"), (390, "graph", "Forecaster", ["12 x 5 min per link"], "acc"),
                              (670, "split", "Allocator", ["counts per route"], "acc"), (900, "pin", "Advice channel", ["app · sign · dispatch"], "dk")):
        d.obj(x, y, ic, ti, su, kd, r=32, room=190, above=True)
    for a, b in ((110, 390), (390, 670), (670, 900)):
        d.arrow([(a + 46, y), (b - 46, y)], "acc")
    d.obj(670, 320, "people", "Demand", ["batch of trips + routes"], "soft", r=32, room=190)
    d.arrow([(670, 320 - 44), (670, y + 44)], "acc")
    d.obj(390, 320, "detector", "Cohort monitor", ["share CUSUM, unadvised riders"], "plain", r=32, room=230)
    d.arrow([(428, 304), (636, y + 34)], "jam", label="caution", lpos=(560, 250))
    d.text(10, 24, "THE ONLY HARD INTERFACE: ROUTES, PER-LINK SECONDS AND CAPACITY IN; COUNTS PER ROUTE OUT", "t-cap")
    return d.svg()


def body():
    return f"""
{metrics([("2", "", "libraries: <code>service.runtime</code> forecasts, <code>controllers.coordination</code> allocates; neither needs the other", "built"),
          ("0", "", "partner integrations or field trials to date", "not-built"), ("1", "ms", "to allocate a 36-trip batch; the whole decision is cheap enough to re-run every window", "measured"),
          ("4", "", "rungs on the integration ladder, from log-only to closed loop", "built")], dark_first=True)}

<h2>Where it plugs in</h2>
{figure(where(), "Integration is narrow. The allocator takes routes, per-link base seconds and capacity, and a batch; it returns counts per route. The forecaster supplies the seconds. Delivery (app, sign, dispatch) is always yours.", "FIG 10.1")}

<h2>Use cases</h2>
{grid(2,
 card("Navigation and mobility apps", "<p><strong>Problem:</strong> thousands of riders with the same origin and destination all get the same fastest route. <strong>Use:</strong> for a batch of opted-in riders, call the allocator to decide how many take each of the near-equal routes, then advise each rider by their own preference within that quota. <strong>First step:</strong> shadow mode on one corridor pair.</p>", "App backends", "route"),
 card("Transit agencies", "<p><strong>Problem:</strong> bus speeds are the best free signal in many Indian cities, and the same links carry cars and buses. <strong>Use:</strong> the bus-speed pipeline gives link speeds and a corridor planner for time, distance and fuel scenarios. <strong>First step:</strong> publish the planner for staff, as a what-if tool.</p>", "Agencies", "bus"),
 card("Traffic management centers", "<p><strong>Problem:</strong> variable-message signs and radio advisories are broadcast, so everyone reacts identically. <strong>Use:</strong> a sign that rotates its advice by quota (the allocator's counts) so the diverted share matches spare capacity. <strong>First step:</strong> advisory display to operators with the predicted overflow.</p>", "Operators", "signal"),
 card("Fleets and logistics", "<p><strong>Problem:</strong> one operator's own vehicles herd onto the same road. <strong>Use:</strong> this is the easiest case: you control every vehicle, so no opt-in, no control cohort, and the ledger is yours. <strong>First step:</strong> compare a week of dispatch with the allocator's plan on logged trips.</p>", "Fleet operators", "car"),
 card("Events and venue egress", "<p><strong>Problem:</strong> 40,000 people leave at once and every map shows the same exit. <strong>Use:</strong> the batch is naturally a single departure window, which is exactly the allocator's unit of work. <strong>First step:</strong> pre-event plan of lot-to-route quotas from the simulator.</p>", "Venues", "people"),
 card("Planning and study", "<p><strong>Problem:</strong> will a bypass, a closure or a signal change help? <strong>Use:</strong> the Route lab replays a delay scenario with five policies and shows vehicle-minutes for each. <strong>First step:</strong> already available; no data feed required.</p>", "Planners", "flask"))}

<h2>Where to implement</h2>
{table(["Integration point", "Call", "Returns", "Latency budget"],
 [["Python backend (in process)", "<code>controllers.coordination.allocate(links, batches, detour)</code>", "counts per route, link loads, overflow trips", "≈ 1 ms for 36 trips"],
  ["Any backend (HTTP)", "<code>POST /api/coordination/allocate</code>", "same as JSON plus <code>network_seconds</code>", "≤ 1,000 trips per request"],
  ["Forecast feed", "<code>POST /v1/forecast</code>", "12 × N point, interval, optional risk", "≈ 4 ms (MLP) · 16–23 ms (ST-Mamba) model time"],
  ["Browser or kiosk", "Svelte planner and Route lab (same-origin behind Koa)", "maps, quotas, replay", "interactive"],
  ["Batch analytics", "<code>python -m experiments.*</code>", "tables and CSV", "offline"]])}

<h2>The integration ladder</h2>
{figure(ladder(), "Each rung gives the system more authority and asks for more evidence. Skipping rungs is how pilots fail quietly.", "FIG 10.2")}
{table(["Rung", "You do", "You must be able to say", "If it fails"],
 [["<strong>1 · Shadow</strong>", "post real histories, log the forecast and the allocation, change nothing", "what fraction of requests are valid; MAE per horizon on your sensors", "fix the data contract; nothing user-visible happened"],
  ["<strong>2 · Advisory</strong>", "show the plan to operators with the predicted overflow and the assumptions", "operators agree with its reasoning on past incidents", "adjust the cost curve and capacities; still no riders involved"],
  ["<strong>3 · Opt-in pilot</strong>", "advise willing riders only; leave a randomized unadvised cohort", "the cohort's route share is independent of the advice", "stop advising; the cohort is your fallback evidence"],
  ["<strong>4 · Closed loop</strong>", "feed the detector's alarm back as caution on the allocator", "the detector's false-alarm rate (10.6 per 40,000 windows in simulation) is acceptable for your cohort size", "revert to rung 3"]])}
{callout("Why the cohort matters", "<p>If every rider follows the advice, the system sees only its own output: a fall in route share could be a closure or just the allocator's own quota. The unadvised cohort is the only signal that is not contaminated. The simulator only shows the mechanism; no real rider has followed this advice yet.</p>", "warn")}

<h2>When not to use it</h2>
{table(["Situation", "Why", "Instead"],
 [["One viable route", "nothing to split", "use only the forecaster for ETAs"], ["Clear roads, low demand", "the simulator shows no gain over splitting on a clear road", "keep your current routing"],
  ["You cannot keep an independent cohort", "the detector watches its own output and loses meaning", "stay at rung 2, advise operators"], ["A safety-critical decision", "no field evidence; saving is a simulated mean", "do not use for emergency vehicle routing"],
  ["Per-rider surveillance is required", "the API takes counts, not identities, by design", "different product"]])}
"""
