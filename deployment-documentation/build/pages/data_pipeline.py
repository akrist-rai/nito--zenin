from lib.dia import Dia, hbar
from lib.ui import callout, chip, figure, metrics, snippet, snip, table

PAGE = dict(slug="data-pipeline", title="Data pipeline", lede=(
    "Live traffic data is untrusted until proven otherwise. Every snapshot of the bus-speed feed is validated link by link, stored "
    "under a newest-wins rule, paired with a snapshot 60–80 minutes later, and only then counted toward training. A coverage gate "
    "decides what may be trained; a corridor planner turns the same observations into time, distance and fuel scenarios."),
    tags=[chip("built", "collector + validator"), chip("built", "corridor planner"), chip("measured", "21–25 of 72 pairs per city")])


def pipeline():
    d = Dia(1000, 540, "India data pipeline", "Feed to fetch with retries, validation, archive, temporal pairs, coverage gate, models and corridor planner.")
    d.chain([("bus", "FEED", ["bus-speed API", "one request per city"], "soft"), ("cloud", "FETCH", ["4 attempts", "backoff 30/60/120 s"], "plain"),
             ("shield", "OBSERVE", ["feed-level checks", "per-link checks"], "acc"), ("database", "ARCHIVE", ["newest wins", "SHA-256 of the raw feed"], "plain")], 70, 125, 875, r=34, room=200)
    d.chain([("clock", "PAIRS", ["old → new,", "60–80 min apart"], "plain"), ("gauge", "GATE", ["tier 0–3", "coverage report"], "plain"),
             ("graph", "MODELS", ["profile · boosted", "adaptive at ≥ 72"], "acc"), ("route", "CORRIDORS", ["Dijkstra x 3 metrics", "time · distance · fuel"], "dk")], 330, 125, 875, r=34, room=200)
    d.curve("M875 190 C940 240 60 230 125 292", "dash")
    d.text(500, 238, "the same archive feeds both paths", "t-sub lab", "middle")
    d.text(500, 500, "Every stage can reject. Rejections are counted and stored with the snapshot, never silently dropped.", "t-sub", "middle")
    return d.svg()


def tiers():
    return hbar([("tier 1 · 10 windows, 4 day-parts, weekday + weekend", 10, ""), ("tier 2 · 24 windows over ≥ 3 days", 24, ""), ("tier 3 · 48 windows, all 5 day-parts", 48, "acc"),
                 ("adaptive models · 72 pairs", 72, "ink"), ("what each city has today · 21–25", 25, "jam")], maxv=80, label_w=330, w=780, title="Pairs needed per gate",
                fmt=lambda v: f"{int(v)}")


def body():
    return f"""
{metrics([("21–25", "", "paired windows in each city's archive today, against 72 needed for adaptive models", "measured"),
          ("60–80", "min", "allowed gap between the two snapshots of a pair; never across a collection gap", "built"),
          ("≤ 30", "min", "maximum age of a feed timestamp; future-dated beyond 2 minutes is rejected", "built"),
          ("5,000", "", "feed row cap; at or above it a snapshot is flagged possibly_capped", "built")], dark_first=True)}

<h2>End to end</h2>
{figure(pipeline(), "Top row: acquisition and trust. Bottom row: what the trusted data is used for. The coverage gate is a report today; nothing blocks training on its own.", "FIG 6.1")}

<h2>Fetch: transient errors only</h2>
{snippet("india/observe.py", "def transient(error):", "            sleep(backoff[min(attempt, len(backoff) - 1)])",
 "<p>Retries connection errors, timeouts and HTTP 5xx; everything else (4xx, bad JSON) raises immediately. Four attempts with 30 / 60 / 120 s waits, a 10 s connect and 45 s read timeout, and an unsupported city never leaves the process.</p>",
 "<ul><li>The collector can run unattended on a scheduler without hammering a failing API or retrying a request that can never succeed.</li><li><code>sleep</code> is a parameter, so tests run the retry path in microseconds.</li></ul>",
 title="india/observe.py · fetch")}

<h2>Observe: validate before you store</h2>
<p><code>observe()</code> is the single door into the archive. It first checks the <em>feed</em> as a whole, then each <em>link</em>.</p>
{snippet("india/observe.py", "def observe(city, feed, layer=None, police=None, now=None):", "        raise ValueError(\"Wrong city, window, coverage or unhealthy feed\")",
 "<p>The feed must be for the requested city, be a &quot;now&quot; snapshot over a 60-minute window and 7-day profile, report itself healthy, and have a feature count that matches its own <code>count</code> field. Then the source timestamp must be recent.</p>",
 "<ul><li>A stale or truncated feed is the most dangerous input because it looks plausible. Failing the whole snapshot is cheaper than learning from it.</li><li>The window constants are asserted, not assumed, so a silent change of the provider's definition stops the collector instead of shifting your labels.</li></ul>",
 title="india/observe.py · observe (feed gate)")}
{snippet("india/observe.py", "def valid_speed(x):", "        raise ValueError(\"Missing, stale or future speed timestamp\")",
 "<p>A speed is valid only if it is a real number (not a bool), greater than 0 and at most 130 km/h. A timestamp is valid if it is an integer no more than 2 minutes in the future and no more than 30 minutes old.</p>",
 "<ul><li><code>isinstance(True, int)</code> is true in Python; excluding bool prevents a JSON <code>true</code> becoming a 1 km/h link.</li><li>The 30-minute bound is what makes &quot;now&quot; mean now when the archive is later paired by timestamp.</li></ul>",
 title="india/observe.py · valid_speed, fresh")}
{snippet("india/observe.py", "    if (", "        free = None",
 "<p>Per link: a bounding-box check on every coordinate (inside India), the id must have the form <code>city:from|to</code>, length in (0, 50 km], at least 3 buses in the last hour, a 24-value hourly profile. The free-flow speed is optional and dropped if invalid.</p>",
 "<ul><li>Low support (fewer than 3 buses) is rejected rather than averaged; one slow bus is not a congested road.</li><li>Rejected links are counted by reason in the snapshot (<code>rejected</code>), and a feed with exactly 5,000 rows is flagged <code>possibly_capped</code>.</li><li>If no links survive, the snapshot fails.</li></ul>",
 title="india/observe.py · measure")}

<h3>What a good link becomes</h3>
{snippet("india/observe.py", "def metrics(speed, free, typical, length):", "        pattern = \"near reference\"",
 "<p>From speed, free-flow speed, typical speed for this hour, and length, it derives: seconds to traverse, delay against free flow, a 0–100 congestion score, time-travel index, loss against typical, and a label.</p>",
 "<ul><li>The label is conservative by construction: <em>unusually slow</em> requires both a 25% drop <em>and</em> at least 3 km/h below typical, so a small absolute change on a slow road is not an incident.</li><li><em>Recurring slowdown</em> means slow now <em>and</em> typically slow, which is a planning fact, not an event.</li></ul>",
 title="india/observe.py · metrics")}
{table(["Output field", "Meaning"],
 [["<code>raw_sha256</code>, <code>map_sha256</code>", "hash of the feed and of the map layer used, so any row can be traced to its input"],
  ["<code>rejected</code>", "counts by reason: duplicate key, invalid or low support"],
  ["<code>possibly_capped</code>", "the feed returned 5,000 or more features, so coverage may be truncated"],
  ["<code>rows[]</code>", "validated links with speed, free flow, typical, delay, congestion score, pattern, matched map context"]])}

<h2>Archive and pairs</h2>
<p>The archive keeps one snapshot per feed update (newest wins when the same source timestamp is collected twice). Learning needs <em>pairs</em>: an observation and the observation roughly an hour later.</p>
{snippet("india/models.py", "def temporal_pairs(history):", "            break",
 "<p>For each snapshot, find the first later snapshot at least 60 minutes after it (counted from when the old one was collected); accept it only if it is within 80 minutes. Sources older than the previous pair's target are skipped so pair windows never overlap, and the walk stops at the first later snapshot rather than skipping over a longer gap.</p>",
 "<ul><li>Pairs do not overlap, so one hour of traffic is not counted as several independent training examples.</li><li>A collector outage reduces the pair count instead of fabricating a 6-hour &quot;next hour&quot; label, so the count is an honest measure of usable history.</li></ul>",
 title="india/models.py · temporal_pairs")}

<h2>The coverage gate</h2>
{snippet("india/gate.py", "def tier(pairs):", "    return 3",
 "<p>Maps a set of pairs to a tier 0–3. The pairs must span four of five IST day-parts and both weekdays and weekends before any tier above 0 is awarded; higher tiers add more windows, more calendar days and all five day-parts.</p>",
 "<ul><li>It targets the real failure of small archives: a model trained on one rush hour looks accurate on that rush hour. Day-part and weekday coverage are what make a held-out audit meaningful.</li><li>It is a <em>report</em>: the module docstring says nothing enforces it yet. Treat a tier below 3 as a reason not to publish adaptive claims.</li></ul>",
 title="india/gate.py · tier")}
{figure(tiers(), "Pairs required at each gate, against what each city has collected. Adaptive training starts at 72 pairs; below 24 the system serves the historical profile only.", "FIG 6.2")}
{snip('''pairs < 24      → policy "profile"   (historical hourly profile, no learning)
24 ≤ pairs < 72 → gradient-boosted residual on the profile if there are ≥ 500 train and ≥ 200 audit rows, else profile
pairs ≥ 72      → adaptive model (graph + Mamba), imported only on the archive host''', "text", "india/models.py · future() policy")}
<p>The audit split is chronological (first 75% of pairs train, the rest audit, with boundary-crossing pairs dropped), so a model is never scored on the future it was trained to see.</p>

<h2>Corridors: time, distance, fuel</h2>
<p>The same validated links form a directed graph over bus stops. The planner runs Dijkstra three times with three edge weights over <em>identical</em> edges, so the three answers are comparable.</p>
{snippet("india/corridors.py", "    def litres(self, row):", "        return joules / (32e6 * self.efficiency) + self.idle_lph * idle / 3600",
 "<p>A petrol-car energy estimate per link: rolling resistance plus aerodynamic drag at the moving speed, plus the kinetic energy of stop-starts (1 per km by default), converted at 32 MJ/L and a 23% efficiency, plus idle burn for the stationary share of the delay. Half the excess time is assumed stationary and is <em>removed</em> from moving time so it is never counted twice.</p>",
 "<ul><li>Fuel can disagree with time: a longer, free-flowing corridor can burn less than a short, stop-start one. That disagreement is the product.</li><li>Every constant is a field of the frozen <code>Petrol</code> dataclass and a CLI flag, validated in <code>__post_init__</code>. It is a scenario, not a measurement of any vehicle.</li></ul>",
 title="india/corridors.py · Petrol.litres")}
{callout("Scope", "<p>Bus-corridor scenarios only: no turn restrictions, no car ETAs, and the speeds are those of buses on their routes. The output carries this sentence as its <code>scope</code> field.</p>", "warn")}
"""
