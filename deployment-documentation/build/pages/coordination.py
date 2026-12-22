from lib.dia import Dia, dotci, hbar
from lib.ui import callout, chip, figure, metrics, sh, snip, snippet, table

PAGE = dict(slug="coordination", title="Coordination engine", lede=(
    "The part of Nito Zenin that decides. A greedy marginal-cost allocator splits a departure batch across routes; a one-sided CUSUM "
    "watches an independent cohort for route avoidance; a period-search learner prices recurring waits. All three are pure Python and import no model code."),
    tags=[chip("built", "allocator"), chip("simulated", "detector benchmark"), chip("simulated", "wait learner benchmark"), chip("not-built", "live rider loop")])


def allocator_flow():
    d = Dia(1000, 330, "Allocation of one trip", "Score each route, apply the detour filter, take the lexicographic minimum, update loads.")
    d.chain([("gauge", "SCORE", ["excess · marginal · eta", "per candidate route"], "plain"), ("route", "DETOUR FILTER", ["eta ≤ best x 1.20", "drops long routes"], "plain"),
             ("check", "PICK", ["min (excess, marginal,", "eta, name)"], "acc"), ("database", "COMMIT", ["counts[route] += 1", "loads[link] += 1"], "plain"),
             ("people", "NEXT COHORT", ["one trip per cohort", "per round"], "soft")], 62, 100, 900, r=34, room=185)
    d.curve("M900 184 C900 262 100 262 100 190", "dash")
    d.text(500, 252, "repeat for every trip; overflow += 1 when the chosen route's excess > 0", "t-sub lab", "middle")
    d.text(10, 316, "excess = Σ clamp(1 − spare, 0, 1)", "t-sub")
    d.text(330, 316, "marginal = Σ marginal(added) + caution", "t-sub")
    d.text(700, 316, "eta = Σ time(added+1) + caution", "t-sub")
    return d.svg()


def detector_states():
    d = Dia(1000, 345, "Detector state machine", "Warm-up, watching, alert; alert latches until the score returns to zero.")
    d.obj(150, 100, "clock", "WARM-UP", ("first 20 windows", "learn reference p0"), "soft", r=38, room=250)
    d.obj(500, 100, "detector", "WATCHING", ("score = max(0, score + LLR)", "p1 = 0.6 · p0"), "plain", r=38, room=280)
    d.obj(850, 100, "warn", "ALERT", ("score ≥ 8 nats", "latched"), "jam", r=38, room=250)
    d.arrow([(202, 100), (446, 100)], "acc", label="p0 = Σc / Σn", lpos=(324, 88))
    d.arrow([(552, 100), (796, 100)], "jam", label="score ≥ 8", lpos=(674, 88))
    d.curve("M850 218 C850 312 500 312 500 222", "free")
    d.text(675, 322, "score returns to 0: clear", "t-sub lab", "middle")
    d.text(10, 26, "LLR = c · ln(p1/p0) + (n − c) · ln((1 − p1)/(1 − p0))", "t-sub")
    return d.svg()


def sens():
    return dotci([("5 s", 5.22, 5.12, 5.33), ("10 s", 2.76, 2.70, 2.82), ("30 s (assumed)", 0.18, 0.13, 0.23, "acc"),
                  ("60 s", -0.05, -0.10, 0.00), ("120 s", 0.06, 0.00, 0.11), ("300 s", 0.16, 0.10, 0.22)],
                 unit="%", lo=-0.6, hi=6.2, title="Saving over softmax riders by assumed temperature")


def savings():
    return hbar([("vs every group on its fastest route", 9.09, ""), ("vs split by capacity", 0.73, "mute"),
                 ("vs split + learned wait", 0.31, "mute"), ("vs softmax riders (30 s)", 0.18, "jam")], unit="%", maxv=10.5,
                title="Coordinated saving against each baseline, delay scenario")


def widget():
    return """
<div class="widget" id="alloc-widget">
<header>Live allocator <span>JS port of controllers/coordination.py · verified identical to Python</span></header>
<div class="body">
<div class="ctl">
<label for="a-t1">Trips from district A <output for="a-t1"></output></label><input id="a-t1" type="range" min="0" max="60" value="20">
<label for="a-t2">Trips from district B <output for="a-t2"></output></label><input id="a-t2" type="range" min="0" max="60" value="12">
<label for="a-cap">Junction J capacity <output for="a-cap"></output></label><input id="a-cap" type="range" min="10" max="80" value="35">
<label for="a-bg">Background trips on J <output for="a-bg"></output></label><input id="a-bg" type="range" min="0" max="60" value="20">
<label for="a-det">Detour cap <output for="a-det"></output></label><input id="a-det" type="range" min="0" max="60" value="20">
</div>
<div class="out" id="a-out"></div>
</div></div>"""


def body():
    return f"""
{metrics([("9.09", "%", "fewer vehicle-minutes than every group on its fastest route; better in 40 of 40 paired seeds", "simulated"),
          ("0.18", "%", "saving over softmax riders at an assumed 30 s temperature; sign flips at 60 s", "simulated"),
          ("0.84", "ms", "to allocate the 36-trip corridor demo; 0.4 to 0.6 s at 1,000 trips", "measured"),
          ("0", "%", "drops missed by the CUSUM detector at 20 choices per window (threshold rule: 34.5%)", "simulated")], dark_first=True)}

<h2>1 · The allocator</h2>
<p>The allocator minimizes the <em>increase in total network seconds</em> caused by each new trip, one trip at a time, choosing among routes whose ETA is within the detour cap. The cost model is the same quadratic curve everywhere in the repository.</p>
{snippet("controllers/coordination.py", "def time(self, added):", "return (trips + 1)", "<p><code>time(added)</code> is link time under a given load: free-flow seconds times <code>1 + 0.35 (load / capacity)²</code>, where load is background + residual + trips added so far. <code>marginal(added)</code> is the extra network seconds from one more trip: it prices the trip's own time <em>and</em> the slowdown it causes for everyone already on the link.</p>",
 "<ul><li>Every decision downstream (which route, how many riders) is derived from these two functions; changing <code>0.35</code> or the exponent re-prices the whole network.</li><li><b>Residual</b> pressure slows the batch but is not re-counted as new trips, so queues from the previous window carry over without double-charging.</li><li>Replace the curve with a measured volume-delay function per link when you have flow data.</li></ul>")}
{figure(allocator_flow(), "One trip through the allocator. The interleave means cohorts take turns, so a large origin cannot consume the shared headroom before a small one is served.", "FIG 5.1")}
{snippet("controllers/coordination.py", "def score(path):", "return excess, marginal, eta", "<p>Scores one candidate route as a triple. <code>excess</code> counts links with no spare capacity (0 to 1 each, fractional when nearly full). <code>marginal</code> sums each link's marginal seconds. <code>eta</code> sums the trip's own time plus any <code>caution_s</code>.</p>",
 "<ul><li>The lexicographic order <b>excess, marginal, eta</b> means: never overload a link if a route with room exists; among equals, cost the network least; then be fastest.</li><li><code>caution_s</code> is how the detector's alarm reaches the allocator: 20 s added to a distrusted route raises both its marginal cost and ETA.</li></ul>")}

<h3>Try it</h3>
<p>The default scenario is the one in the API documentation: two districts, a shared junction J with 20 background trips, and a bypass. Drag the capacity of J down and watch the bypass absorb the overflow; push the detour cap to zero and watch riders stay on J.</p>
{widget()}

<h3>Calling it over HTTP</h3>
{sh('''curl -s http://127.0.0.1:8787/api/coordination/allocate \\
  -H 'Content-Type: application/json' -d '{
    "links": {
      "J":      {"seconds": 25,  "capacity": 35, "background": 20},
      "west":   {"seconds": 65,  "capacity": 35},
      "east":   {"seconds": 75,  "capacity": 30},
      "bypass": {"seconds": 110, "capacity": 30}
    },
    "batches": [
      {"trips": 20, "routes": {"A": ["west", "J"], "B": ["bypass"]}},
      {"trips": 12, "routes": {"D": ["east", "J"], "E": ["bypass"]}}
    ],
    "detour": 0.20
  }' ''', "POST /api/coordination/allocate")}
{snip('''{
  "scope": "simulation",
  "counts": {"A": 14, "B": 6, "D": 1, "E": 11},
  "loads":  {"west": 14, "J": 15, "east": 1, "bypass": 17},
  "overflow_trips": 0,
  "network_seconds": 4297.41
}''', "json", "response (J carries 15 extra trips on top of 20 background: exactly its budget of 35)")}
{callout("Contract", "<p>Send all cohorts in one request, with globally unique route names and the same key for a shared link or junction. Supply one base traversal cost per resource; never double-count a junction in two links. The endpoint is stateless, accepts at most 1,000 trips and no rider identity, and reserves no capacity across calls. Two providers calling independently with the same spare capacity will double-book it: share the batch or share a ledger.</p>", "warn")}

<h2>2 · The share detector</h2>
<p>A fall in the share of <em>unadvised</em> riders choosing route B can mean a closure, a rumor or a change in preference. The detector does not diagnose; it raises a flag so the allocator can add caution while the delay reports catch up. It is a one-sided binomial CUSUM: each window contributes the log-likelihood ratio of "share fell to 60% of reference" against "share is unchanged".</p>
{figure(detector_states(), "Three states. The alert latches, so one good window cannot cancel real evidence, and it clears only when accumulated evidence is fully spent.", "FIG 5.2")}
{snippet("controllers/patterns.py", "p1 = self.drop * p0", "return self.alert", "<p>Computes the evidence for this window, adds it to a running score floored at zero, latches the alert at the threshold and clears it only when the score is back at zero. Small windows carry proportionally less evidence, so there is no minimum sample size; the <code>0.05 to 0.95</code> reference guard prevents alerts on degenerate shares.</p>",
 "<ul><li>At 20 choices per window and a drop from 0.40 to 0.24 the detector alarms after a median of <b>7 windows</b> and misses <b>0%</b> of 200 trials; the threshold rule it replaced misses 34.5% (and 75.5% at 40 choices).</li><li>False alarms: <b>10.6</b> onsets per 40,000 windows against 13.9.</li><li>Threshold 8 was chosen by false-alarm rate; a threshold of 7 failed out of sample.</li></ul>")}

<h2>3 · The wait learner</h2>
<p>Signals repeat. If waits at a junction follow a cycle, the expected wait for a trip arriving at time <em>t</em> depends on the phase <code>t mod period</code>. The learner searches periods of 40 to 150 s in 5 s steps, builds a median profile per 5-second phase bin on the first 75% of observations, and adopts it only if it beats a constant median by more than 15% on the held-out 25%.</p>
{snippet("controllers/patterns.py", "for period in range(40, 151, 5):", "return best", "<p>The search loop. Phase bins need at least 3 training readings each; the profile is accepted only if validation error beats both the previous best and 85% of the constant-median baseline.</p>",
 "<ul><li>On later synthetic arrivals the profile's error is <b>1.60 s</b> against <b>9.13 s</b> for the constant median.</li><li>Fewer than 80 observations are rejected outright.</li><li>It is a periodic-pattern learner with the true period inside its grid: it fails at 87 s or above 150 s. It cannot establish a light's state, and the Indian feed (one speed per link per hour) cannot validate it.</li></ul>")}

<h2>4 · Per-rider splitting</h2>
<p>The allocator returns counts. Turning counts into individual assignments is a separate, deterministic step so every decision carries a logged propensity, which is what makes later causal evaluation possible.</p>
{snippet("controllers/splitting.py", "for rider in riders:", "out[rider] = (chosen, shares[chosen])", "<p>Each rider's draw depends only on <code>(seed, rider)</code>, so assignments are order-independent and reproducible. The returned propensity is the probability the rider had of that route.</p>",
 "<ul><li>Enables inverse-propensity estimates in a randomized holdout.</li><li>Pairs with <code>floor_shares</code> (every route keeps at least ε) and <code>damp</code> (convex step toward the target share) to stop oscillation.</li><li>Helpers are written and tested but not yet called by the planner endpoint.</li></ul>")}

<h2>Evidence</h2>
{figure(savings(), "The headline number depends entirely on the baseline. Against a herd that sends each group to one route the saving is 9.09%; against riders who already spread by ETA it is a fraction of a percent.", "FIG 5.3")}
{figure(sens(), "The softmax baseline has one assumed constant, the temperature in seconds. Intervals are 95% over 40 seeds and cover seed variation only. There is no real-rider calibration of this value.", "FIG 5.4")}
{table(["Scenario (mean vehicle-minutes, 40 seeds)", "Fastest", "Logit 30 s", "Split", "Split + wait", "Coordinated"],
 [["Ordinary traffic", "6,477.65", "5,985.91", "5,958.45", "5,935.86", "<strong>5,935.86</strong>"],
  ["B delayed 90 s, riders avoid B", "6,881.24", "6,266.73", "6,301.57", "6,274.91", "<strong>6,255.51</strong>"],
  ["Riders avoid a clear road", "6,322.69", "6,030.83", "5,964.56", "5,944.13", "<strong>5,947.48</strong>"]], num_cols=(1, 2, 3, 4, 5), hi=(1,))}
{table(["Many uncoordinated providers (toy: two roads, 100 trips, 40 seeds)", "Extra network seconds vs one central allocator"],
 [["2 providers, each optimizing alone", "+1.44%"], ["4 providers", "+45.01%"], ["8 providers", "+201.78%"], ["8 providers sharing a ledger of who was sent where (ideal)", "<strong>+0.19%</strong>"]], num_cols=(1,))}
{callout("Reading these numbers", "<p>Replay seeds 100 to 139 after development on 0 to 19; one small network (five routes, one junction); 36 participating trips and 54 others per 30-second window; 65% of excess load carried to the next window. Herding magnitudes are specific to the toy. Reproduce with <code>python -m controllers.replay --start-seed 100 --seeds 40 --demand 36</code>.</p>")}
"""
