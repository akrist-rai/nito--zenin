"""The pages that explain: every formula, the code that runs it, and a number worked out with it. Used by green/site.py."""

import json
import math
import re
from pathlib import Path

from green.maths import ROOT, constant, eq, live, m, snippet

LEAVE = json.loads((Path(__file__).parent / "leave.json").read_text())
SPREAD = json.loads((Path(__file__).parent / "spread.json").read_text())
ALLOC, SEARCH, SHARE, FLOW, WHEN, API, GRAPH = ("deployment-documentation/app/src/lib/allocation.js", *(f"route-server/lib/{n}.ts" for n in ("search", "share", "flow", "leave", "api", "graph")))
CITY, ENGINE, EVOLVE, TAILOR, FIT = "experiments/city_spread.ts", "green/engine.c", "green/evolve.py", "green/tailor.py", "choke/fit.py"
A = 0.35


def table(head, rows, num=()):
    c = lambda i: ' class="num"' if i in num else ""
    return ('<div class="tablewrap"><table><thead><tr>' + "".join(f"<th{c(i)}>{h}</th>" for i, h in enumerate(head)) + "</tr></thead><tbody>"
            + "".join("<tr>" + "".join(f"<td{c(i)}>{x}</td>" for i, x in enumerate(r)) + "</tr>" for r in rows) + "</tbody></table></div>")


note = lambda title, body: f'<div class="callout"><b>{title}</b><p>{body}</p></div>'
p = lambda s: f"<p>{s}</p>"


# ---- the price of a trip
def two_roads(cars=100, fast=(20, 50), slow=(26, 70)):
    """Minutes for each car on both roads, when each picks for itself and when all pick together."""
    t = lambda r, v: r[0] * (1 + A * (v / r[1]) ** 2)
    total = lambda a: a * t(fast, a) + (cars - a) * t(slow, cars - a)
    own = next(a for a in range(cars, -1, -1) if a == 0 or t(fast, a) <= t(slow, cars - a + 1))
    best = min(range(cars + 1), key=total)
    return [(n, a, cars - a, t(fast, a), t(slow, cars - a), total(a) / 60) for n, a in (("All on the quick road", cars), ("Each for itself", own), ("Least time in total", best))]


def price():
    rows = [[f"{100 * x:.0f}%", f"{10 * (1 + A * x * x):.1f}", f"{10 * (1 + 3 * A * x * x):.1f}", f"{20 * A * x * x:.1f}"] for x in (0, 0.5, 1, 1.5, 2)]
    ways = two_roads()
    gain = 100 * (1 - ways[2][5] / ways[1][5])
    worst = max(100 * (1 - next(r["hours"] for r in c if r["trips"] == 20000 and r["how"] == "shared") / next(r["hours"] for r in c if r["trips"] == 20000 and r["how"] == "alone")) for c in SPREAD.values())
    return [
        ("How a road slows down", p("A road is quick while it is empty and slow when it is full. The code uses one curve for that, for every road.")
         + eq(r"t(v) = t_0 (1 + \alpha x^2), \; x = \frac{v}{c}", where=[("t_0", "time on the empty road"), ("v", "trips on it"), ("c", "room: how many trips it can take"), (r"\alpha", f"{A}, so a road that is exactly full takes 35% longer")])
         + snippet(ALLOC, "  time(added) {", lines=4)
         + p("The usual textbook curve, from the American Bureau of Public Roads, has 0.15 and a fourth power. This one bends earlier and more gently. Nobody has fitted either to Indian traffic, so the curve is an assumption. <span class=\"chip assumed\">assumed</span>")),
        ("What one more trip costs", p("One more driver arrives. The driver feels the time on the road. Everyone already there gets slower too, and nobody sends the driver a bill for that. Add up the time of all drivers and take the slope:")
         + eq(r"T(v) = v \cdot t(v)", r"\frac{d T}{d v} = t(v) + v \cdot t'(v)", r"= t_0 (1 + \alpha x^2) + 2 \alpha t_0 x^2", r"= t_0 (1 + 3 \alpha x^2)", where=[("t(v)", "what the driver feels"), ("v \\cdot t'(v)", "what the others lose")])
         + p(f"So the honest price of a trip has <strong>3α = {3 * A:.2f}</strong> where the felt price has α = {A}. The whole method is this one factor of three.")
         + live("price", "A ten-minute road", [("full", "how full, in %", 0, 250, 5, 120)], [("own", "minutes you feel"), ("others", "minutes the others lose"), ("all", "price of your trip")])
         + table(["How full", "You feel, min", "Price for everyone, min", "Others lose, min"], rows, (1, 2, 3))
         + p("The code counts whole trips, so it takes the difference between with and without the trip. That is exact, not a slope.") + snippet(ALLOC, "  marginal(added) {", lines=4)),
        ("Choosing a way", p("A way is a list of roads. Its price is the sum over its roads. The cheapest way wins, but only among ways that are fair to the driver.")
         + eq(r"r^* = \arg \min_{r \in R} \sum_{e \in r} [ (v_e + 1) t_e(v_e + 1) - v_e t_e(v_e) ]", r"\text{with} \; t_r \le 1.2 \cdot \min_{q \in R} t_q", where=[("R", "up to seven ways that really differ"), ("t_r", "time of the whole way, this trip included")])
         + snippet(ALLOC, "const scores = Object.entries", lines=9)
         + '<ol class="steps"><li><strong>Overflow first.</strong> A way through a road without room loses to any way that has room.</li><li><strong>Then the price</strong> for everyone.</li><li><strong>Then the driver’s own time,</strong> and the name, so that the same question always gets the same answer.</li></ol>'),
        ("Worked by hand: two roads", p("100 drivers, two roads. The quick one takes 20 minutes empty and has room for 50. The slow one takes 26 and has room for 70.")
         + table(["Who decides", "Quick road", "Slow road", "Quick, min", "Slow, min", "All together, hours"], [[n, a, b, f"{x:.1f}", f"{y:.1f}", f"{t:.1f}"] for n, a, b, x, y, t in ways], (1, 2, 3, 4, 5))
         + p(f"When each decides alone, both roads end up equally slow: nobody can gain by changing. That is <em>Wardrop’s equilibrium</em>. The best total has a few more drivers on the slow road, and saves {gain:.1f}%. Most of the gain came from using the second road at all.")
         + live("split", "Move the drivers", [("a", "drivers on the quick road", 0, 100, 1, 100)], [("fast", "minutes, quick road"), ("slow", "minutes, slow road"), ("total", "hours, all together")])),
        ("A whole city at once", p("In a city each choice changes the next one. So the trips take turns: lift one parcel of trips off the map, price its ways on what is left, put it on the best, go to the next. Twelve rounds.")
         + snippet(CITY, "if (how !== 'map') for (let pass", lines=6)
         + p("Selfish drivers in turn always settle: each move lowers one common number (Rosenthal, 1973), so it cannot go round in circles. With the true price the common number is the total time itself. The 20% rule can stop a move, so the result is a good answer, not a proven best one.")),
        ("How much can it ever save?", p("There is a limit to what selfishness can cost. For a curve with a square in it, the drivers’ own answer is never worse than this many times the best one:")
         + eq(r"\frac{T_{\text{selfish}}}{T_{\text{best}}} \le \frac{1}{1 - 2 / (3 \sqrt{3})} \approx 1.63", where=[("T", "time of all drivers together")])
         + p(f"That is the worst network anyone can draw (Roughgarden, 2003). Our five cities are far from it: against drivers who already dodge every jam, sharing out takes at most {worst:.1f}% off. Against drivers who follow an empty map it is 12 to 41%. So the price matters, and <strong>telling people about other roads matters more</strong>.")),
    ]


# ---- finding the ways
def ways():
    return [
        ("A city as a graph", p("Junctions are points, streets are arrows between them, one for each direction. A street stores its length, its empty speed, its kind and its twin, the same street the other way.")
         + eq(r"c_e(\tau) = \frac{\ell_e}{s_e \cdot \phi_e(\tau)}", where=[("c_e", "seconds on street e"), (r"\ell_e", "its length"), ("s_e", "its speed when empty"), (r"\phi_e", "how freely it flows at that time: 1 is as when empty"), (r"\tau", "the moment you enter it, not the moment you left home")])
         + snippet(FLOW, "export function seconds", lines=4)),
        ("The quickest way when time moves", p("Dijkstra’s method: always continue from the junction that can be reached soonest. A street’s time is looked up at the moment you get to it.")
         + eq(r"d(n) = \min_{e = (m, n)} [ d(m) + c_e(\tau_0 + d(m)) ]", where=[("d(n)", "seconds from the start to junction n"), (r"\tau_0", "when you leave")])
         + snippet(SEARCH, "  while (heap.size && heap.keys[0] < best) {", lines=10)
         + note("When this is allowed", "It is only right if leaving later never makes you arrive earlier. That holds while c′(τ) &gt; −1. A one-minute street would need a flow that grows sixty-fold within the hour to break it, and the flow changes smoothly between hours, so it holds here.")),
        ("Looking the right way first", p("Plain Dijkstra spreads in a circle. A* adds what is still ahead: the straight line to the goal at the highest speed any street has.")
         + eq(r"f(n) = d(n) + 0.99 \cdot \frac{3.6}{70} \cdot \text{distance}(n, \text{goal})", where=[("3.6 / 70", "seconds for a metre at 70 km/h, the fastest any street gets"), ("0.99", "a little less, so rounding cannot spoil it")])
         + p("The guess is never too high, so the first way that is found is still the quickest one.") + snippet(SEARCH, "const ahead = (m: number)", lines=7)),
        ("The queue behind it", p("“Reached soonest” needs a list that always gives its smallest item. A binary heap does that in log n steps: item i has its children at 2i + 1 and 2i + 2.")
         + eq(r"\text{time} = O((V + E) \log V)", where=[("V", "junctions"), ("E", "streets")]) + snippet(SEARCH, "  push(key: number, item: number) {", lines=10)),
        ("Ways that really differ", p("Spreading needs other ways. After each find, its streets get 35% dearer, in both directions, and the search runs again. A new way counts only if it shares at most 80% of its length with every earlier one.")
         + eq(r"c_e \leftarrow 1.35 \cdot c_e \; \text{for} \; e \in r", r"\max_{q} \frac{\text{length}(r \cap q)}{\text{length}(r)} \le 0.8".replace(r"\cap", r"\text{ and }"), where=[("r", "the way just found"), ("q", "every way kept so far")])
         + snippet(SEARCH, "  for (let tries = 0; tries < count * 2", lines=8)
         + p("The made-up prices are only for searching. A kept way is timed again with the true ones.")),
        ("Trips that are not there yet", p("The app remembers how many of its trips enter a road in each five minutes. The next asker is priced against the traffic at the moment they would arrive there.")
         + eq(r"v_e(\tau) = \text{trips that enter e in the same} \; \lfloor \tau / 300 \rfloor") + snippet(SHARE, "  count(edge: number, at: number, own?: string)", lines=4)
         + p("Roads on an ambulance’s way are kept clear from three minutes before to three minutes after it: for others they cost eight times as much, plus two minutes.")),
    ]


# ---- when to leave
def leaving():
    e = LEAVE["all"]
    keep = float(constant(WHEN, r"KEEPS = ([\d.]+)"))
    said, wait = 12, 90
    slack = {k: float(constant(WHEN, rf"{k}: ([\d.]+)")) for k in LEAVE if k != "all"}
    return [
        ("From bus readings to a clock", p("Each street has a row of 26 numbers: how freely it flows now, in an hour, and in each hour of a usual day. Between two hours the value moves in a straight line, so nothing jumps when the clock strikes.")
         + eq(r"\phi(\tau) = (1 - u) F_k + u F_{k+1}", r"k = \lfloor h - 0.5 \rfloor, \; u = h - 0.5 - k", where=[("h", "the hour in India, like 18.25"), ("F_k", "flow in the middle of hour k")])
         + snippet(FLOW, "export function freely", lines=10)
         + p("Streets without a bus get the middle value of their kind of street. If the readings are older than 90 minutes, only the usual day is used.")),
        ("How much of a promise to believe", p(f"The pattern says: go at eight and save {said} minutes. In {e['trips']:,} replayed trips the promise came true only in part, because the best-looking hour is often one that looked good by luck.")
         + eq(r"\kappa = \frac{\text{minutes that came}}{\text{minutes promised}} = \frac{" + f"{e['came']}" + "}{" + f"{e['said']}" + r"} \approx " + f"{e['came'] / e['said']:.2f}", rf"\hat{{c}}(\tau) = c(\tau_0) - {keep} \cdot [ c(\tau_0) - c(\tau) ]", where=[(r"\kappa", f"rounded down to {keep}"), (r"\hat{c}", "the minutes that the app shows")])
         + snippet(WHEN, "export const believed", lines=1)),
        ("Is waiting worth it?", p("A later time must save something real, and waiting has a small price of its own.")
         + eq(r"G(\tau) = c(\tau_0) - \hat{c}(\tau) - \frac{\tau - \tau_0}{30}", r"\text{suggest if} \; c(\tau_0) - c(\tau) \ge 5 \; \text{min and} \; G > 0", where=[("1/30", "half an hour of waiting counts as one minute on the road: our choice, not measured")])
         + live("leave", "One suggestion", [("said", "the pattern promises, minutes", 0, 30, 1, said), ("wait", "you would wait, minutes", 15, 240, 15, wait)], [("shown", "minutes shown"), ("gain", "gain after waiting"), ("answer", "what the app says")])
         + snippet(WHEN, "  const gain = (s: Slot)", lines=6)),
        ("Not the same answer for everyone", p("If everyone is told 20:15, then 20:15 is the next jam. All times within two minutes of the best one count as equally good. The one that was given out least so far wins, and a coin decides ties.")
         + eq(r"\tau^* = \arg \min_{G(\tau) \ge G_{best} - 2} n(\tau)", where=[(r"n(\tau)", "how often this time was suggested already")])),
        ("Be there by half past nine", p("Here the danger is the bad day, so the room for it comes from the slow end of past trips: nine in ten took less than this many times the usual.")
         + eq(r"\rho = Q_{0.9} ( \frac{\text{real minutes}}{\text{usual minutes}} )", r"\tau + \rho \cdot c(\tau) \le \tau_{\text{by}}", where=[("Q_{0.9}", "the value that 90% stay under"), (r"\tau", "the latest five-minute mark that fits")])
         + table(["City", "Room", "In time on later days"], [[k.capitalize(), f"× {slack[k]:.2f}", f"{LEAVE[k]['in_time']}%"] for k in slack], (1, 2))
         + p("Set for 90%, it held for 80 to 92% on days it had not seen. That gap is the price of having only eight days of readings. So the page promises 8 in 10.")
         + snippet(WHEN, "  const step = 5 * MINUTE;", lines=11)),
        ("How the check was done", p("For each day, the pattern is made from earlier days only. Trips of 5 to 20 km are then driven at the speeds that buses really had at two moments of that day.") + snippet("experiments/leave_time.py", "    for day in sorted(", lines=3)
         + p(f"When at least 5 minutes were promised, {e['right']}% of the trips did save time and {e['worse']}% lost more than two minutes. <span class=\"chip measured\">measured</span>")),
    ]


# ---- traffic at a signal
def queues():
    return [
        ("Cars arrive", p("Nobody arrives evenly. Each second a random number of cars joins the queue, around a mean that changes with the hour, the day and the last quarter of an hour.")
         + eq(r"n \sim \text{Poisson}(\lambda), \; P(n) = \frac{\lambda^n e^{-\lambda}}{n!}", r"\lambda(\tau) = \text{demand}(\tau) \cdot e^{0.08 z} \cdot e^{s_i}", r"s_{i+1} = 0.6 s_i + 0.8 \cdot 0.12 \cdot z_i", where=[("z", "a random number from the bell curve"), ("s_i", "the surge in quarter hour i")])
         + p("A surge fades by 0.6 each quarter hour. Because 0.6² + 0.8² = 1, its size stays the same all day: it neither dies out nor blows up.")
         + snippet(ENGINE, "double u = uni(&traffic), p = chance[i][k]", lines=5)),
        ("Queues grow and empty", eq(r"q \leftarrow q + n - \min(q, g \cdot s)", r"\text{metres} = \frac{6.5 \cdot q}{\text{lanes}}", where=[("q", "cars waiting. A two-wheeler counts half, a bus about two"), ("s", "cars a second that get through at green"), ("g", "1 when green and the first 4 seconds are over, else 0")])
         + live("queue", "One road at a signal", [("rate", "cars arriving in an hour", 200, 1800, 20, 900), ("green", "green, % of the time", 10, 70, 1, 40)], [("room", "cars an hour it can pass"), ("load", "how full, %"), ("metres", "metres of queue after an hour")])
         + p("Two lanes that pass 1,800 cars an hour each while green, counted without luck. Below 100% the queue only breathes with the light. Above it, every car too many stays. That is why the last few cars decide.")
         + snippet(ENGINE, "s->q[k] -= go; s->passed[k] += go;", lines=1)),
        ("What a jam is", p("At 68 moments of the day, a quarter of an hour apart, look at the longest queue.")
         + eq(r"\text{jam time} = \frac{100}{68} \sum_{i=1}^{68} [ \max_{a} \text{metres}_a(i) \ge 250 ]", where=[("[ \\dots ]", "1 when true, 0 when not"), ("a", "every road into the junction")]) + snippet(ENGINE, "if (t % CHECK == CHECK / 2) {", lines=5)),
        ("Traffic that nobody counted", p("There are no public counts. Known are the signal plan and how often the police found a jam in each hour. So search for the traffic that jams the junction exactly as often: guess, simulate 24 days, compare, push.")
         + eq(r"\lambda_h \leftarrow \lambda_h \cdot e^{\eta ( J_h - \hat{J}_h )}", where=[("J_h", "jam share in the police log, hour h"), (r"\hat{J}_h", "jam share in the simulation"), (r"\eta", "step, from 0.35 down to 0.08")])
         + snippet(FIT, "        push = target - found", lines=4) + p("Many different traffics can give the same jams. That is why every junction is tested in several versions, and why this stays an estimate. <span class=\"chip assumed\">assumed</span>")),
        ("The classic plan", p("Webster’s formula from 1958 is still the starting point: the fuller the junction, the longer the round.")
         + eq(r"C = \frac{1.5 L + 5}{1 - Y}, \; Y = \sum_{j} \max_{k \in j} \frac{\lambda_k}{s_k}", r"g_j = \frac{y_j}{Y} (C - L)", where=[("C", "seconds for one round"), ("L", "seconds lost in it at yellow and all red"), ("Y", "share of time that must be green"), ("y_j", "the part of turn j")])
         + live("webster", "One round of the signal", [("y", "share that must be green, %", 20, 97, 1, 70), ("l", "lost seconds in a round", 8, 30, 1, 16)], [("cycle", "seconds a round"), ("wait", "red for a road with a quarter of the green")])
         + p("At Y = 1 the bottom becomes zero: no round is long enough. No signal, learned or not, gets past that. Then cars have to go elsewhere, or later.") + snippet(FIT, "cycle = np.clip((1.5 * fixed + 5)", lines=1)),
        ("Nobody waits for ever", p("The box limits every red to 230 seconds, whatever the controller wants. It counts back from the road that has waited longest.")
         + eq(r"\text{green left} \le \min_{k} [ 230 - w_k - b_k - 4 ]", where=[("w_k", "how long road k has waited"), ("b_k", "seconds the turns before it need at least")]) + snippet(ENGINE, "static double red_limit(", lines=14)),
        ("Is the camera lying?", p("During red the queue must grow about as on earlier days. If it hardly grew, that is a strike. Three strikes and the whole approach is treated as blind.")
         + eq(r"| q_{\text{end}} - q_{\text{start}} | < 0.12 \cdot \lambda_k \cdot \text{red} \; \Rightarrow \; \text{strike}") + snippet(ENGINE, "    if (usual > 3) s->strikes[k]", lines=2)),
    ]


# ---- learning to control
def learning():
    size = 16 * 10 + 10 + 16
    return [
        ("A very small brain", p("Sixteen numbers go in, one comes out. Below zero means: end this green.")
         + eq(r"y = v \cdot \tanh(W f) + u \cdot f", r"\text{end the green if} \; y < 0", where=[("f", "16 inputs, scaled to about 1"), ("W", "10 × 16 weights"), ("v", "10 weights"), ("u", "16 weights of a straight line past the hidden layer")])
         + p(f"16 · 10 + 10 + 16 = <strong>{size} numbers</strong>. The straight line handles the easy cases, the ten bent units the exceptions. One decision takes less than a millionth of a second on a laptop, so any small computer in the signal box can do it.")
         + snippet(ENGINE, "const double *w = o->w; double sum = 0;", lines=4)),
        ("What it sees", table(["Input", "How it is made"], [
            ["longest queue now green", m(r"6.5 q / \text{lanes} / 250") + ", so 1 is a jam"],
            ["how much of the green is used", "flow of the roads that still have cars, over the flow of all green roads"],
            ["queue when its turn comes", m(r"q + \lambda \cdot \text{seconds until green}") + ", in the same scale"],
            ["how full the junction is", m(r"\sum_{j} \max_{k} \lambda_k / s_k")],
            ["roads close to a jam", "0.5 for each road over 187 m"],
            ["how weak the roads are today", m(r"5 (\bar{s}_{\text{seen}} / \bar{s}_{\text{usual}} - 1)") + ", which shows rain"],
            ["what the next half hour brings", m(r"3 (\lambda(\tau + 30) / \lambda(\tau) - 1)")]]) + snippet(ENGINE, "    f[0] = cur; f[1]", lines=2)),
        ("Learning without a gradient", p("The score of a day jumps: a queue of 249 m is fine, 250 m is a jam. There is no slope to follow. So shake the weights and see which shakes help.")
         + eq(r"\hat{g} = \frac{1}{n \sigma} \sum_{i=1}^{n} ( R_i^+ - R_i^- ) \epsilon_i", r"R_i^{\pm} = \text{rank of cost}(w \pm \sigma \epsilon_i) \; \text{among all 56}", where=[(r"\epsilon_i", "a random direction, 28 of them"), (r"\sigma", "0.12, the size of the shake"), ("R", "rank from −0.5, best, to 0.5, worst")])
         + '<ol class="steps"><li><strong>Both ways.</strong> Each direction is tried forwards and backwards on the same days, so luck cancels out.</li><li><strong>Ranks, not scores.</strong> One terrible day cannot drag the weights away.</li><li><strong>Steps by Adam,</strong> with a rate that shrinks to 15%, and a running average of the weights is what is kept.</li></ol>'
         + snippet(EVOLVE, "            rank = np.argsort", lines=6)),
        ("What it is asked to make small", eq(r"\text{cost} = \text{jam time} + 0.15 \cdot \text{jammed roads} + 100 \cdot \frac{\text{hours waited}}{\text{cars through}}", where=[("0.15", "so that one long queue is not traded for four"), ("100", "about one point for each 36 seconds that a car waits")])
         + snippet(EVOLVE, "        fail = [0, 0, 0, sim.DARK", lines=4) + p("Half of the days have a broken camera. A brain that never saw one would trust it.")),
        ("Fitting it to one junction", p("A copy of the junction is made from what its cameras counted. Two things are tried on the copy: another order of the turns, and small changes to the weights. Both must win on days that were not used for tuning.")
         + eq(r"w \leftarrow w - 0.8 \cdot \frac{1}{n} \sum_{i} \frac{c_i^+ - c_i^-}{\bar{| c^+ - c^- |}} \epsilon_i".replace(r"\bar{| c^+ - c^- |}", r"\text{mean gap}"), where=[("c_i^+", "cost with the shake"), ("c_i^-", "cost with the opposite shake")])
         + snippet(TAILOR, "        for r in range(rounds):", lines=8)),
        ("When to ask drivers to wait", p("Every quarter of an hour, look 22 minutes ahead: will the green be enough? If not, ask the drivers of the roads that decide it.")
         + eq(r"\text{need} = \frac{\sum_{j} \max_{k \in j} \hat{\lambda}_k / \hat{s}_k}{1 - \text{fixed} / 230} > 0.95", where=[(r"\hat{\lambda}_k", "expected traffic, today’s mood included"), (r"\hat{s}_k", "how fast the road empties today"), (r"\text{fixed}", "seconds lost to yellow and to people on foot")])
         + snippet(ENGINE, "    for (int j = 0; j < g->phases; j++) need += y[j];", lines=5) + p("One in ten of those asked agrees and leaves half an hour later. When it is quiet again a third of the waiting cars returns each quarter hour, so they do not come back as a second rush.")),
        ("How sure is a number?", p("75 junctions are a sample. Draw 75 from them with repeats, take the mean, do it 4,000 times. The middle 95% of those means is the range on the Results page.")
         + eq(r"[ Q_{0.025}(\bar{x}^*), \; Q_{0.975}(\bar{x}^*) ]", where=[(r"\bar{x}^*", "mean of one redrawn set")]) + snippet("green/exam.py", "def interval(", lines=4)),
    ]


# ---- forecasting
def forecasting():
    half = math.log(5)
    return [
        ("From one reading to an hour", p("207 sensors, 12 readings five minutes apart go in. The next 12 come out, for every sensor, each with a middle and a width. The model is called ST-Mamba: it mixes over space, then over time, twice.")
         + eq(r"\hat{x}_{T+h} = x_T + \mu_h(X)", where=[("x_T", "the last reading"), (r"\mu_h", "the change the model expects after h steps")]) + p("It only learns the change. With nothing learned it already says “as now”, which is hard to beat in the first minutes.") + snippet("model/st_mamba.py", "mean = out[..., :P] + last.unsqueeze(-1)", lines=1)),
        ("Over space: attention", p("Each sensor asks all others: does your road matter to mine? The road map leans on the answer, but does not decide it.")
         + eq(r"a_{ij} = \softmax_j ( \frac{q_i \cdot k_j}{\sqrt{d}} + \gamma \log(A_{ij} + 10^{-4}) )".replace("10^{-4}", "0.0001"), r"A = 0.7 A_{\text{road}} + 0.3 A_{\text{now}}", where=[("q_i, k_j", "question of sensor i, key of sensor j"), (r"A_{\text{road}}", "who is joined to whom by road"), (r"A_{\text{now}}", "learned from the traffic at this moment"), (r"\gamma", "how much the map counts, learned")])
         + snippet("model/st_mamba.py", "s = q @ k.transpose(-1, -2)", lines=2)),
        ("Over time: a state that chooses", p("A state-space model reads the hour like a tape and keeps a small memory. The step size Δ depends on the input: a big step forgets and writes, a small one keeps what it has.")
         + eq(r"h_t = e^{\Delta_t A} \odot h_{t-1} + \Delta_t B_t x_t", r"y_t = C_t h_t + D x_t", where=[("h_t", "memory, 4 numbers for each channel"), (r"\Delta_t", "step size, made from the input, always above zero"), ("A", "always below zero, so memory can only fade")])
         + snippet("model/mamba_block.py", "dA = torch.exp(dt.unsqueeze(-1) * A)", lines=8)
         + p("Attention over time would compare every reading with every other. This passes over them once, so its cost grows with the length and not with its square.")),
        ("Saying how sure it is", p("The model gives a width b with each middle μ, and is trained to make what happened likely under the Laplace curve.")
         + eq(r"L = \frac{| x - \mu |}{b} + \log b", where=[(r"| x - \mu | / b", "being wrong is dear when you claimed to be sure"), (r"\log b", "claiming to be unsure costs too")]) + snippet("utils/metrics.py", "def laplace_nll", lines=6)
         + live("laplace", "A forecast of 40 mph", [("b", "width b, mph", 0.5, 12, 0.5, 3), ("x", "what happened, mph", 10, 65, 1, 34)], [("low", "80% band from"), ("high", "to"), ("loss", "loss")])
         + eq(r"80\% \; \text{band} = \mu \pm b \ln 5 \approx \mu \pm ".replace(r"\%", r"\text{%}") + f"{half:.2f} b")),
        ("Making the band true", p("A model can be wrong about its own doubt. So take days it was not trained on, measure how many widths the truth was away, and stretch the band until it would have held.")
         + eq(r"s_i = \frac{| x_i - \mu_i |}{b_i}, \; k = \lceil (n + 1)(1 - \alpha) \rceil", r"\text{band} = \mu \pm s_{(k)} \cdot b", where=[("s_{(k)}", "the k-th smallest of the n past misses"), (r"\alpha", "0.2 for an 80% band")])
         + snippet("utils/conformal.py", "rank = int(np.ceil(", lines=3) + p("If future days are like the ones it was set on, this holds for any model, good or bad. Traffic changes, so it holds only roughly.")),
        ("Is it worth it?", p("On the Los Angeles validation days the model is off by 2.82 mph over the next hour, saying “as now” by 3.85. In the Indian cities the best models still tie with the usual speed for the hour, because there are only days of readings and not months. So the map app leans on the pattern, and the forecast fills in the next hour. <span class=\"chip measured\">measured</span>")),
    ]


# ---- the code
def tour(box, arrow, figure):
    s = (box(20, 20, 220, 86, "Page", "MapApp.svelte", "soft") + box(330, 20, 260, 86, "Address", "app/api/route", "mist") + box(680, 20, 300, 86, "Reads the question", "api.ts", "mist")
         + box(680, 180, 300, 86, "Speeds at each hour", "flow.ts", "soft") + box(330, 180, 260, 86, "Seven ways", "search.ts", "acc") + box(20, 180, 220, 86, "Which one", "share.ts", "acc")
         + box(20, 340, 220, 86, "Price", "allocation.js", "dk") + box(330, 340, 260, 86, "Turns and minutes", "answer.ts", "mist") + box(680, 340, 300, 86, "Line on the map", "paint.js", "free")
         + arrow([(246, 63), (324, 63)]) + arrow([(596, 63), (674, 63)]) + arrow([(830, 112), (830, 174)]) + arrow([(674, 223), (596, 223)]) + arrow([(324, 223), (246, 223)]) + arrow([(130, 272), (130, 334)]) + arrow([(246, 383), (324, 383)]) + arrow([(596, 383), (674, 383)]))
    size = lambda f: f"{len((ROOT / f).read_text().splitlines()):,}"
    row = lambda f, what: [f"<code>{f}</code>", what, size(f)]
    return [
        ("One question, end to end", figure(1000, 450, "One question through the code", "From the page to the address, the question is read, speeds are looked up, ways are searched, one is picked by its price, and drawn.", s, "“Silk Board to Whitefield, now.” Nine files, about a quarter of a second on a laptop.", None)),
        ("1. The question comes in", p("One small function answers every address. It turns each mistake into one plain sentence, and keeps the private speeds on this computer unless the server was built for the web.") + snippet(API, "const answer = (work", lines=13)),
        ("2. Ways are found and one is picked", p("Ambulances get the quickest way. Everyone else gets the way that adds the least delay, among those at most 20% slower.") + snippet(SHARE, "  const found = several(g, away", lines=9) + '<p>The formulas: <a href="doc:maths-ways">finding the ways</a>, <a href="doc:maths-price">the price of a trip</a>.</p>'),
        ("3. A hundred drivers", p("The page shows how a hundred drivers would be shared out. The same rule, told only what the page shows anyway.") + snippet(SHARE, "export function crowd(", lines=9)),
        ("4. The signal box", p("The controller is one C file. This is the whole decision, taken every two seconds: guards first, then the brain.") + snippet(ENGINE, "static int fresh_ends(", lines=11) + '<p>The formulas: <a href="doc:maths-queues">traffic at a signal</a>, <a href="doc:maths-learning">learning to control</a>.</p>'),
        ("Every file that matters", table(["File", "What it does", "Lines"], [
            row(SEARCH, "quickest way, and ways that differ"), row(SHARE, "who gets which way; trips under way"), row(ALLOC, "the price of a trip"), row(FLOW, "how freely a street flows at any time"), row(WHEN, "when to leave"), row(GRAPH, "the streets of a city in memory"), row(API, "every address of the server"),
            row(CITY, "one hour of a whole city, nine times"), row(ENGINE, "traffic at a signal and all controllers"), row(EVOLVE, "trains the brain"), row(TAILOR, "fits it to one junction"), row(FIT, "finds the traffic behind a jam log"), row("green/exam.py", "locks everything, then scores once"),
            row("model/st_mamba.py", "the forecaster"), row("model/mamba_block.py", "its memory over time"), row("utils/conformal.py", "bands that hold"), row("india/flow.py", "puts bus readings onto streets"), row("green/site.py", "writes these pages")], (2,))
         + p("The code on these pages is read from the files when the pages are made. If a line changes, the page changes with it, and a test fails until it does.")),
    ]


def addresses(code):
    ask = '{ "city": "bengaluru", "who": "everyone",\n  "from": [77.6231, 12.9172], "to": [77.7499, 12.9856] }'
    say = '{ "minutes": 48, "km": 18.4,\n  "quickest": { "minutes": 46, "km": 17.9 },\n  "cars": 30,\n  "others": [ { "minutes": 49, "km": 19.2, "cars": 27, "line": [...] } ],\n  "steps": [ ... ], "line": [...],\n  "readings": { "at": 1798000000, "mode": "forecast" } }'
    fields = lambda rows: table(["Field", "What it is"], rows)
    return [
        ("All addresses", table(["Address", "How", "What it answers"], [["<code>/api/route</code>", "POST", "the way to take, up to three others, and how 100 drivers are shared out"], ["<code>/api/when</code>", "POST", "minutes at later times, or the latest time to leave"], ["<code>/api/start</code>", "POST", "a trip begins: its roads now count for the next asker"], ["<code>/api/stop</code>", "POST", "a trip ends"], ["<code>/api/search</code>", "GET", "up to eight places for a few letters, or the street at a point"], ["<code>/api/status</code>", "GET", "how old the readings of each city are"]])
         + p("Everything is JSON. Points are longitude first, then latitude.")),
        ("Ask for a way", code("the question", "json", ask) + fields([["<code>city</code>", "bengaluru, chennai, delhi, hyderabad or mumbai"], ["<code>who</code>", "everyone, cab, ambulance or fire"], ["<code>from</code>, <code>to</code>", "points at most 500 m from a street"], ["<code>go</code>", "true: start the trip with the same question"], ["<code>trip</code>", "the trip you are on, so that you are not counted against yourself"]])
         + code("the answer, shortened, with made-up numbers", "json", say) + fields([["<code>quickest</code>", "the quickest way, so that you can see what sharing costs you"], ["<code>cars</code>", "of 100 drivers who leave together, how many get this way"], ["<code>mode</code>", "forecast: fresh readings; typical: only the usual day; assumed: none"], ["<code>offer</code>", "hand it to <code>/api/start</code> within half an hour"]])),
        ("Ask when to leave", fields([["<code>after</code>", "“18:00”: compare the times from then on. Without it: from now on"], ["<code>by</code>", "“09:30”: the latest time to leave, with room for a bad day"]]) + code("the answer to “after”", "json", '{ "slots": [ { "at": 1798000200, "minutes": 48 }, ... ],\n  "best": { "at": 1798009200, "minutes": 40, "saves": 8 } }') + p("The trip must be at least 3 km long. <code>best</code> is null when going now is as good.")),
        ("When it says no", table(["Status", "Why"], [["400", "a point is missing, too far from a street, or both are the same"], ["403", "the server only answers its own computer"], ["404", "no way, or an offer that is too old"], ["429", "too many questions in a minute"], ["503", "no street file for this city"]]) + p("The body is always <code>{ \"error\": \"one plain sentence\" }</code>, ready to show.")),
    ]


def constants():
    c = constant
    rows = {
        "Roads and trips": [
            ("α, how much a full road slows", c(ALLOC, r"1 \+ ([\d.]+) \*"), "assumed", ALLOC), ("power of the curve", "2", "assumed", ALLOC), ("longest detour", f"{float(c(SHARE, r'DETOUR = ([0-9.]+)')) * 100:.0f}%", "chosen", SHARE),
            ("room of a motorway, trips in 5 min", c(SHARE, r"motorway: (\d+)"), "assumed", SHARE), ("room of a main road", c(SHARE, r"primary: (\d+)"), "assumed", SHARE), ("room of a small street", c(SHARE, r"residential: (\d+)"), "assumed", SHARE),
            ("other ways: extra price", c(SEARCH, r"\?\? 1\) \* ([\d.]+)"), "chosen", SEARCH), ("other ways: most shared length", c(SEARCH, r"same / long <= ([\d.]+)"), "chosen", SEARCH), ("fastest street, km/h", c(API, r"3\.6 / (\d+)"), "assumed", API)],
        "Time": [("part of a promise that is shown", c(WHEN, r"KEEPS = ([\d.]+)"), "measured", WHEN), ("smallest promise, min", c(WHEN, r"LEAST = (\d+)"), "measured", WHEN), ("minutes of waiting worth one on the road", c(WHEN, r"PATIENCE = 1 / (\d+)"), "chosen", WHEN), ("times that count as equal, min", c(WHEN, r"CLOSE = (\d+)"), "chosen", WHEN), ("readings are old after, min", c(FLOW, r"OLD = (\d+)"), "chosen", FLOW)],
        "Signals": [("lost seconds in each turn", c(ENGINE, r"define LOST ([\d.]+)"), "assumed", ENGINE), ("shortest green, s", c(ENGINE, r"define GREEN_MIN ([\d.]+)"), "chosen", ENGINE), ("longest red, s", c(ENGINE, r"RED_MAX = (\d+)"), "chosen", ENGINE), ("a jam, metres of queue", c(ENGINE, r"define JAM_M ([\d.]+)"), "measured", ENGINE), ("metres of lane for one car", c(ENGINE, r"define SPACE ([\d.]+)"), "assumed", ENGINE),
                    ("cameras see, m", c(ENGINE, r"define SIGHT_M ([\d.]+)"), "assumed", ENGINE), ("days differ by", c("green/sim.py", r"day_sd=([\d.]+)"), "assumed", "green/sim.py"), ("quarter hours differ by", c("green/sim.py", r"slot_sd=([\d.]+)"), "assumed", "green/sim.py"), ("share of rainy days", c("green/sim.py", r"rain=([\d.]+)"), "assumed", "green/sim.py")],
        "Learning": [("inputs, hidden units", ", ".join(re.search(r"IN, HID = (\d+), (\d+)", (ROOT / EVOLVE).read_text()).groups()), "chosen", EVOLVE), ("directions in a round", c(EVOLVE, r"half=(\d+)"), "chosen", EVOLVE), ("size of the shake", c(EVOLVE, r"sigma=([\d.]+)"), "chosen", EVOLVE), ("learning rate", c(EVOLVE, r"rate=([\d.]+)"), "chosen", EVOLVE), ("share of asked drivers who agree", c("green/exam.py", r"ASK = dict\(ask=([\d.]+)"), "assumed", "green/exam.py"), ("ask when the green is used to", c("green/exam.py", r"ask_level=([\d.]+)"), "chosen", "green/exam.py")],
    }
    chip = lambda k: f'<span class="chip {dict(chosen="built").get(k, k)}">{k}</span>'
    return [("Three kinds", '<ol class="steps"><li><strong>Measured.</strong> Comes out of data, and the page about it says which.</li><li><strong>Assumed.</strong> Someone has to measure it before this runs on a street.</li><li><strong>Chosen.</strong> A decision. Another city may decide otherwise.</li></ol>')] + [
        (name, table(["Number", "Value", "Kind", "File"], [[a, v.rstrip("0").rstrip(".") if "." in v else v, chip(k), f"<code>{Path(f).name}</code>"] for a, v, k, f in part], (1,))) for name, part in rows.items()]
