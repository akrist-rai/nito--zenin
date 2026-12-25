"""Writes the documentation pages of the website from green/results.json, so that no number is typed twice.

    python -m green.site          writes src/lib/content/*.html, pages.json and search.json of deployment-documentation/app
"""

import html
import json
import re
from pathlib import Path

from green import explain

HERE = Path(__file__).parent
LIB = HERE.parent / "deployment-documentation/app/src/lib"
R = json.loads((HERE / "results.json").read_text())
ROW = {(r["group"], r["name"]): r for r in R["rows"]}
STEP = {s["name"]: s for s in R["steps"]}
MAIN = lambda n: ROW["main", n]["jam"][0]
POLICE, ACTUATED, LEARNED, FULL, FLOOR = MAIN("Police plan"), MAIN("Actuated"), MAIN("Learned"), STEP["everything"]["jam"][0], R["floor"]
CUT = 100 * (1 - FULL / POLICE)
SPREAD = json.loads((HERE / "spread.json").read_text())  # from experiments/city_spread.ts
LEAVE = json.loads((HERE / "leave.json").read_text())  # from experiments/leave_time.py
TRIPS = 20_000  # the hour that is drawn
fig = 0


# ---- drawing: plain shapes in the styles that app.css already has
def text(x, y, s, cls="", anchor="start"):
    return f'<text x="{x:.0f}" y="{y:.0f}" class="{cls}" text-anchor="{anchor}">{html.escape(str(s))}</text>'


def box(x, y, w, h, title, sub=(), cls=""):
    sub = [sub] if isinstance(sub, str) else list(sub)
    ink = "on-dk" if cls == "dk" else ""
    top = y + h / 2 - 12 * len(sub) + 8
    return (f'<g filter="url(#rough)"><rect class="mk {cls}" x="{x + 4}" y="{y + 5}" width="{w}" height="{h}" rx="10"/><rect class="ol" x="{x}" y="{y}" width="{w}" height="{h}" rx="10"/></g>'
            + text(x + w / 2, top, title, "t-h " + ink, "middle") + "".join(text(x + w / 2, top + 25 * (i + 1), s, ink or "t-sub", "middle") for i, s in enumerate(sub)))


def arrow(points, cls="acc", label=None, at=None, anchor="middle"):
    d = "M" + " L".join(f"{x} {y}" for x, y in points)
    return f'<path class="edge {cls}" d="{d}" marker-end="url(#a{fig}{cls})"/>' + (text(*at, label, "t-sub lab", anchor) if label else "")


def figure(w, h, title, desc, body, caption, tag="simulated"):
    marks = "".join(f'<marker id="a{fig}{c}" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="18" markerHeight="18" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path class="arrowhead {c}" d="M1.5 1.5 L10.5 6 L1.5 10.5"/></marker>' for c in ("acc", "jam", "dash"))
    chip = f' <span class="chip {tag}">{tag.replace("-", " ")}</span>' if tag else ""
    return (f'<figure><div class="stage"><svg class="dia" viewBox="0 0 {w} {h}" role="img" aria-label="{html.escape(title)}" xmlns="http://www.w3.org/2000/svg"><title>{html.escape(title)}</title>'
            f"<desc>{html.escape(desc)}</desc><defs>{marks}</defs>{body}</svg></div><figcaption><b>FIG {{fig}}</b>{caption}{chip}</figcaption></figure>")


def bars(rows, top, unit="%", left=330, line=None, gap=50):
    """rows: label, value or [value, low, high], colour, note"""
    out, scale, h = "", 560 / top, 20 + gap * len(rows)
    if line:
        out += f'<path class="edge dash" d="M{left + line[0] * scale:.1f} 6 V{h}"/>' + text(left + line[0] * scale, h + 26, line[1], "t-sub", "middle")
    for i, (name, v, cls, note) in enumerate(rows):
        v, lo, hi = v if isinstance(v, (list, tuple)) else (v, None, None)
        y = 18 + gap * i
        out += text(left - 16, y + 22, name, "", "end") + f'<rect class="mk bar {cls}" filter="url(#rough)" x="{left}" y="{y}" width="{max(3, v * scale):.1f}" height="30" rx="4"/>'
        end = left + v * scale
        if lo is not None:
            out += f'<path class="edge" style="stroke-width:2.2" d="M{left + lo * scale:.1f} {y + 15} H{left + hi * scale:.1f}"/>'
            end = left + hi * scale
        out += text(end + 12, y + 22, f"{v:.1f}{unit}", "t-num lab") + (text(end + 84, y + 22, note, "t-sub lab") if note else "")
    return out, h + (40 if line else 8)


def table(head, rows, num=()):
    c = lambda i: ' class="num"' if i in num else ""
    return ('<div class="tablewrap"><table><thead><tr>' + "".join(f"<th{c(i)}>{h}</th>" for i, h in enumerate(head)) + "</tr></thead><tbody>"
            + "".join("<tr>" + "".join(f"<td{c(i)}>{x}</td>" for i, x in enumerate(r)) + "</tr>" for r in rows) + "</tbody></table></div>")


def code(name, lang, body):
    lines = "".join(f'<span class="line">{f"<span class=c1>{html.escape(x)}</span>" if x.startswith("#") else html.escape(x)}</span>' for x in body.strip("\n").split("\n"))
    return f'<div class="code"><header><b>{name}</b><span class="lang">{lang}</span><button type="button">Copy</button></header><pre><code>{lines}</code></pre></div>'


chip = lambda k: f'<span class="chip {k}">{k.replace("-", " ")}</span>'
span = lambda v, d=1: f"{v[0]:.{d}f} [{v[1]:.{d}f}, {v[2]:.{d}f}]"
metric = lambda v, unit, what, tag: f'<div class="metric"><div class="v">{v}<small>{unit}</small></div><div class="l">{what}</div>{chip(tag)}</div>'
call = lambda title, body, kind="": f'<div class="callout {kind}"><b>{title}</b><p>{body}</p></div>'
card = lambda slug, k, name, what: f'<a class="card link" href="doc:{slug}"><div class="k">{k}</div><h4>{name}</h4><p>{what}</p><div class="go">Open →</div></a>'


def hour(city, how, trips=TRIPS):
    return next(r for r in SPREAD[city] if r["trips"] == trips and r["how"] == how)


def photo(names, caption, tag="simulated"):
    """Pictures side by side: file, what it shows, a label under it. On a phone they stand below each other."""
    each = "".join(f'<div style="flex:1 1 {300 if len(names) > 1 else 600}px"><img src="asset:docs/{f}.webp" alt="{html.escape(alt)}" width="{w}" height="{h}" loading="lazy" style="display:block;width:100%;height:auto">' + (f'<p style="margin:7px 0 0"><b>{label}</b></p>' if label else "") + "</div>" for f, alt, label, w, h in names)
    chip_ = f' <span class="chip {tag}">{tag}</span>' if tag else ""
    return f'<figure><div style="display:flex;flex-wrap:wrap;gap:14px">{each}</div><figcaption><b>FIG {{fig}}</b>{caption}{chip_}</figcaption></figure>'


def pair(city, size):
    a, b = hour(city, "map"), hour(city, "shared")
    name = city.capitalize()
    return photo([(f"{city}-alone", f"Map of {name}: main roads red where more trips want them than they can take", f"{name}, each for itself: {a['full']:.0f} km over full", size, size),
                  (f"{city}-spread", f"The same map of {name} with the trips spread out: other roads are used", f"{name}, spread out: {b['full']:.0f} km over full", size, size)], "{caption}")


# ---- the pages: slug, name, title, section, short note, description, lede, [(heading, body)]
def home():
    a, b = hour("bengaluru", "map"), hour("bengaluru", "shared")
    first = pair("bengaluru", 1000).replace("{caption}", f"One hour, the same {TRIPS:,} trips, on the real streets of Bengaluru. Thick is many trips. Red is a road with more trips than it can take. Streets © OpenStreetMap contributors.")
    return [("One hour, twice", first + '<div class="metrics">' + metric(f"{100 * (1 - b['full'] / a['full']):.0f}", "%", f"less road over full in Bengaluru: {a['full']:.0f} km down to {b['full']:.0f} km", "simulated")
             + metric(f"{100 * (1 - b['hours'] / a['hours']):.0f}", "%", "less time spent driving, all trips together", "simulated") + metric("5", "cities", "in the map app: Bengaluru, Chennai, Delhi, Hyderabad, Mumbai", "built") + metric("0", "cities", "have tried it with real drivers", "not-built") + "</div>"),
            ("Three ways to spread it", '<div class="grid c3">' + card("spreading", "road", "Over more roads", "Trips that start together take different ways, so no road gets them all.") + card("leaving", "time", "Over more time", "The app says when to leave, and gives good times to different people.") + card("choke-points", "junction", "Through the choke points", f"Signals that watch the queue: {POLICE:.0f}% jam time down to {FULL:.0f}% in simulation.") + "</div>"),
            ("In the map app", photo([("app-spread", "The map app: 100 drivers from Silk Board to Whitefield on four different ways, drawn on a tilted street map of Bengaluru", "", 1366, 800)], "Silk Board to Whitefield. Of 100 drivers who leave together, 30 take the quickest way and 70 are shared out over three others. Streets © OpenStreetMap contributors, © OpenMapTiles.")),
            ("Where to go next", '<div class="grid c3">' + "".join(card(p[0], p[3], p[1], p[5]) for p in PAGES[1:]) + "</div>")]


def spreading():
    caption = f"One hour, {TRIPS:,} trips. Red: more trips than the road can take. Streets © OpenStreetMap contributors."
    names = [c for c in SPREAD if c != "bengaluru"]
    rows = []
    for c in SPREAD:
        m, o, t = (hour(c, k) for k in ("map", "alone", "shared"))
        rows.append([c.capitalize(), f"{m['full']:.0f} km", f"{o['full']:.0f} km", f"<strong>{t['full']:.0f} km</strong>", f"{m['fullest']:.1f} → {t['fullest']:.1f}", f"−{100 * (1 - t['hours'] / m['hours']):.0f}%", f"−{100 * (1 - t['hours'] / o['hours']):.1f}%"])
    more = [[f"{n:,}", *(f"{hour('bengaluru', k, n)['full']:.0f} km" for k in ("map", "alone", "shared")), f"−{100 * (1 - hour('bengaluru', 'shared', n)['hours'] / hour('bengaluru', 'map', n)['hours']):.0f}%"] for n in (10_000, 20_000, 40_000)]
    s = (box(20, 40, 200, 96, "A trip", "from A to B", "soft") + box(300, 40, 220, 96, "Up to five ways", "that really differ", "mist") + box(600, 40, 380, 96, "Price of each way", ["the delay it adds to everyone,", "not only to this trip"], "acc") + box(600, 200, 380, 96, "Cheapest one wins", "if it is at most 20% slower", "free")
         + arrow([(226, 88), (294, 88)]) + arrow([(526, 88), (594, 88)]) + arrow([(790, 142), (790, 194)]) + arrow([(594, 248), (120, 248), (120, 142)], "acc", "the roads are fuller now: next trip", (350, 234)))
    return [("Why a jam forms", "<p>When everyone takes the road that is quickest on an empty map, together they fill it, while other roads stay half empty.</p>" + pair("bengaluru", 1000).replace("{caption}", caption)),
            ("The rule", figure(1000, 310, "How a trip gets its way", "A trip, up to five different ways, the price of each way is the delay it adds to everyone, the cheapest wins if it is at most 20 percent slower. Then the next trip.", s, "One trip after another, so each sees the roads the earlier ones took. Nobody gets a way more than 20% slower than the quickest.", None)),
            ("Four more cities", "".join(pair(c, 640).replace("{caption}", caption) for c in names)),
            ("In numbers", table(["City", "Over full, each for itself", "Drivers who dodge jams", "Spread out", "Fullest road, times its room", "Driving time", "Against dodging"], rows, (1, 2, 3, 4, 5, 6)) + "<p>Most of the gain comes from using other roads at all. Drivers who dodge jams on their own already find much of it; sharing out takes another 1.5 to 2.4% off the driving time and leaves the fewest roads over full. In Mumbai and Chennai the red hardly gets shorter, only less full: there are few free roads beside the full ones. " + chip("simulated") + "</p>"),
            ("When it stops working", table(["Trips in the hour", "Each for itself", "Dodging", "Spread out", "Driving time"], more, (1, 2, 3, 4)) + "<p>Bengaluru. With 40,000 trips spreading still saves time, but the jam no longer goes away: more roads are over full, each of them less. What is left needs <a href=\"doc:leaving\">another time to leave</a>.</p>"),
            ("What is assumed", '<ol class="steps"><li><strong>The trips.</strong> 800 random pairs of places, 4 to 20 km apart. Nobody publishes who really drives where.</li><li><strong>The room on each road.</strong> Set by the kind of road, not counted.</li><li><strong>How a full road slows down.</strong> A curve that nobody has fitted to these cities.</li><li><strong>That drivers follow.</strong> All of them do here. Fewer will on a street.</li></ol><p>The streets and speed limits are real, from OpenStreetMap. No measured speeds are used on this page.</p>')]


def leaving():
    e = LEAVE["all"]
    low, high = (f(v["in_time"] for k, v in LEAVE.items() if k != "all") for f in (min, max))
    return [("One trip, many times", photo([("app-leave", "The map app says: if you can wait, leave at 22:15, about 40 minutes on the road, 8 less than at 19:00, with a bar for every quarter of an hour", "", 1366, 800)], "Silk Board to Whitefield for someone who is free from 19:00. One bar for each quarter of an hour. Streets © OpenStreetMap contributors, © OpenMapTiles.", "built")),
            ("What you can ask", table(["You say", "It says"], [["nothing", "the minutes now and for the next four hours"], ["not before 19:00", "the best time after that, if waiting saves enough to count on"], ["be there by 9:30", "the latest time to leave, with room for a slow day"], ["remind me", "a calendar entry that rings ten minutes before"]])),
            ("Not the same time for everyone", "<p>If all were told 20:15, then 20:15 would be the next rush. When several times are as good, each is given to a different person.</p>"),
            ("Does it hold?", f"<p>{e['trips']:,} trips were replayed on days that the hourly pattern had not seen.</p>" + table(["City", "It said", "It came", "Really saved time", "Over 2 min worse", "In time for an arrival"], [[c.capitalize(), f"{v['said']} min", f"{v['came']} min", f"{v['right']}%", f"{v['worse']}%", f"{v['in_time']}%"] for c, v in LEAVE.items() if c != "all"], (1, 2, 3, 4, 5))
             + f"<p>Counted where it promised 5 minutes or more. Only about 70% of a promise comes true, so only 70% is shown. Arrivals held for {low} to {high}% of trips, so the page promises 8 in 10. " + chip("measured") + "</p>"),
            ("Limits", '<ol class="steps"><li><strong>Buses, not cars.</strong> The speeds are those of city buses.</li><li><strong>Eight days.</strong> Few mornings, and no difference yet between a Sunday and a Monday.</li><li><strong>Small gains.</strong> In the evening about 8 to 11 minutes, often for a wait of two hours or more.</li></ol>')]


def problem():
    s = ('<path class="edge" d="M20 90 H800"/><path class="edge" d="M20 170 H800"/><path class="grid-l" d="M20 130 H800"/>' + "".join(f'<rect class="mk jam" x="{x}" y="{y}" width="34" height="24" rx="5"/><rect class="ol" style="stroke-width:2.4" x="{x}" y="{y}" width="34" height="24" rx="5"/>' for x in range(330, 790, 48) for y in (98, 138))
         + box(830, 80, 150, 100, "Signal", (), "dk") + '<path class="edge jam" d="M325 215 H800" /><path class="edge jam" d="M325 203 V227 M800 203 V227"/>' + text(562, 250, "250 m or more: jammed", "t-h", "middle") + text(20, 60, "one road into the junction", "t-sub"))
    one = figure(1000, 265, "What counts as jammed", "A road into a signal with a queue of at least 250 metres.", s, "A junction is <strong>jammed</strong> when the queue on any road into it reaches 250 m at a 15-minute check. The score is <strong>jam time</strong>: the share of checks, 06:00 to 23:00 on weekdays, that find a jam. It copies the yardstick of the Bengaluru Traffic Police log.", None)
    why = [("no surprise surges", 3.66), ("no rain", 5.09), ("roads as strong as the handbook", 6.38), ("longer turning lanes", 7.02), ("no red limit", 7.04), ("no breakdowns", 8.29), ("perfect cameras", 8.32)]
    b, h = bars([(n, v, "free" if v < 5.5 else "", "") for n, v in why], 9.5, line=(8.46, "as it is: 8.46%"), left=360)
    two = figure(1000, h, "Jam time that is left when one trouble is taken away", "; ".join(f"{n} {v}" for n, v in why), b, "Learned controller on training junctions kept back from training. Take away one trouble at a time: the surges and the rain matter, the cameras hardly do.")
    x = [(0, 8.46), (5, 5.35), (10, 2.94), (15, 1.51)]
    c, hc = bars([(f"{a}% fewer cars" if a else "today's traffic", v, "free" if a else "mute", "") for a, v in x], 9.5)
    three = figure(1000, hc, "Jam time against the number of cars", "; ".join(f"{a} percent fewer: {v}" for a, v in x), c, "Same controller, same junctions. A junction just over its limit needs only a few cars less.")
    return [("What jammed means", one),
            ("What is real here", table(["Part", "Where it comes from", "Kind"], [["Signal plans: phases and greens for each time of day", "Bengaluru Traffic Police, published. Most date from 2010", chip("measured")], ["How often a place is jammed, hour by hour", "Bengaluru Traffic Police log, via reclaim.city", chip("measured")],
                ["Which jam record belongs to which plan", "drawn at random: the new plans have no record of their own", chip("assumed")], ["Lanes", "drawn from 38 mapped junctions", chip("assumed")], ["Cars per hour on each road", "set so that the police plan is jammed as often as the record says", chip("simulated")],
                ["Rain on one day in five, surges, breakdowns, weak roads, short turning lanes", "our choice, harder than in most papers", chip("assumed")]])),
            ("Where the jam comes from", two + call("In one line", "What is left is not a control problem. Too many cars arrive at once, or rain makes the road weaker.")), ("Why a few cars matter", three)]


def controller():
    s = (box(20, 20, 210, 96, "Look", ["queue on each road", "every 2 seconds"], "soft") + box(290, 20, 210, 96, "Compare", ["with the pattern", "of earlier days"], "mist") + box(560, 20, 190, 96, "Brain", ["16 numbers in,", "one score out"], "acc") + box(810, 20, 170, 96, "Score", "below zero?", "")
         + arrow([(236, 68), (284, 68)]) + arrow([(506, 68), (554, 68)]) + arrow([(756, 68), (804, 68)])
         + box(560, 200, 190, 80, "Box agrees?", (), "dk") + box(290, 200, 210, 80, "End the green", "next in the fixed order", "free") + arrow([(895, 122), (895, 240), (756, 240)], "acc", "yes", (872, 180)) + arrow([(554, 240), (506, 240)], "acc", "yes", (530, 228))
         + arrow([(655, 286), (655, 330), (125, 330), (125, 122)], "dash", "no: stay green and look again", (390, 322)))
    one = figure(1000, 345, "One decision, every two seconds", "Look at the queues, compare with the daily pattern, score, let the safety box check, then end the green or stay.", s, "The order of the turns never changes during the day, so drivers and people on foot can learn it.", None)
    red = [("180 s", 180), ("230 s", 230), ("300 s", 300)]
    rows = []
    for name, sec in red:
        a, l = (ACTUATED, LEARNED) if sec == 230 else (ROW["red limit", f"{sec} s, actuated"]["jam"][0], ROW["red limit", f"{sec} s, learned"]["jam"][0])
        rows += [(f"{name}: actuated", a, "mute", ""), (f"{name}: learned", l, "", "")]
    b, h = bars(rows, 14)
    two = figure(1000, h, "Jam time for three red limits", "; ".join(f"{n} {v:.1f}" for n, v, _, _ in rows), b, "Letting people wait longer at red empties the big roads better. We chose 230 s. A city can choose another point.")
    ask = [(a, ROW["asking", f"{a}% agree"]["jam"][0]) for a in (5, 10, 20, 30, 50)]
    c, hc = bars([("nobody is asked", LEARNED, "mute", "")] + [(f"{a} in 100 agree", v, "free" if v == min(x[1] for x in ask) else "" if v < LEARNED else "jam", "") for a, v in ask], 14, line=(LEARNED, "nobody asked"))
    e = STEP["everything"]
    three = figure(1000, hc, "Jam time against the share of asked drivers who agree", "; ".join(f"{a} percent {v:.1f}" for a, v in ask), c, "Ask too many and they come back as a second rush. The best answer is about one in ten.")
    o, w = STEP["new turn order"]["jam"][0], STEP["order and weights"]["jam"][0]
    return [("One decision", one),
            ("What the brain sees", table(["Group", "Inputs"], [["Now green", "the longest queue being served; how much of the green is really used; green so far; green compared with the stored plan"], ["Now red", "longest and second longest queue; the queue that gets green next; the longest wait"],
                ["Soon", "how long the queues will be when their green comes; seconds until then; more or less traffic in half an hour, from the pattern"], ["The junction", "how full it is; how strong the running roads are; how weak they are today, which shows rain; roads close to 250 m"]])
             + '<p>Ten small units mix the 16 numbers. A straight line past them handles the easy cases. That makes 186 numbers in all, in <code>green/engine.c</code>, function <code>brain()</code>.</p>'),
            ("What the box forbids", '<ol class="steps"><li><strong>A green too short to use.</strong> No green ends before its minimum, and people on foot get their turn in every round.</li><li><strong>A red without end.</strong> Nobody waits more than about 230 s, whatever the brain says.</li><li><strong>A new order.</strong> The brain decides when a turn ends, never which turn comes next.</li></ol>' + two),
            ("Fitting it to a junction", f"<p>A digital copy of the junction, which knows only the counted daily pattern, tries other turn orders and small changes of the weights. A new order is kept only if it is 5% better on the copy.</p>" + table(["Step", "Jam time", "Changed at"], [["one brain for all", f"{LEARNED:.1f}%", ""], ["new turn order", f"{o:.1f}%", f"{100 * R['order_changed']:.0f}% of junctions"], ["and own weights", f"{w:.1f}%", f"{100 * R['weights_changed']:.0f}%"]], (1, 2)) + "<p>" + chip("simulated") + "</p>"),
            ("Asking a few drivers", f"<p>Fifteen minutes ahead, the box works out how full the junction will be. Above 95% it asks drivers on the deciding roads to leave later. They come back when the road is quiet.</p>" + three
             + call("The price", f"In the full system {e['moved']:.1f}% of the day's cars leave later, by {e['wait_min']:.0f} minutes on average. That is a lot to ask, so it needs a reward, and nobody has tested whether drivers would accept.", "warn")),
            ("Ambulances", (lambda a, b, x: f"<p>With 60 s of warning the light turns green for the ambulance, then goes back to the turn it interrupted. The ambulance waits {b:.0f} s and not {a:.0f} s. The rest of the junction pays with {x:.1f} points more jam time. We had promised at most 1 point, so <a href=\"doc:results#eight-claims\">that claim failed</a>.</p>")(
                ROW["ambulance", "Learned"]["ambulance_s"], ROW["ambulance", "Learned, makes way"]["ambulance_s"], ROW["ambulance", "Learned, makes way"]["jam"][0] - ROW["ambulance", "Learned"]["jam"][0]))]


def training():
    s = (box(20, 20, 200, 90, "186 numbers", "the brain", "acc") + box(290, 20, 210, 90, "56 variants", "small random changes", "soft") + box(570, 20, 190, 90, "Play days", "28 junctions each", "") + box(820, 20, 160, 90, "Rank", "less jam wins", "free")
         + arrow([(226, 65), (284, 65)]) + arrow([(506, 65), (564, 65)]) + arrow([(766, 65), (814, 65)]) + arrow([(900, 116), (900, 180), (120, 180), (120, 116)], "acc", "move a small step towards the winners, again and again", (510, 170)))
    one = figure(1000, 200, "Training by evolution", "Change the 186 numbers a little in 56 ways, play days with each, rank them, move towards the winners.", s, "No gradients and no graphics card. Half of the practice junctions have a broken camera, so the brain learns to live with one.", None)
    runs = [("skipping allowed, then taken out", 8.46, "mute"), ("fresh start A", 8.50, ""), ("fresh start B", 8.43, ""), ("without the five late inputs", 8.36, "")]
    tried = [["Learned brain, trained by evolution", "10.1 → 8.4", "kept"], ["Asking about 1 driver in 10 to leave later", "8.5 → 7.3", "kept"], ["A turn order and weights for each junction", "8.1 → 7.7", "kept"], ["Longer red limit, 300 s", "8.4 → 7.2", "left to the city"],
             ["Phone speeds as a second eye when a camera dies", "see <a href=\"doc:failures\">failures</a>", "kept as an option"], ["Planning ahead by trying out futures", "worse than actuated, 100 times slower", "dropped"], ["Yesterday's hand-made controller", "worse than actuated in the harder world", "dropped"],
             ["Skipping turns nobody needs", "9.2 → 9.9", "dropped"], ["Five more inputs", "no gain", "dropped next time"], ["Asking 3 drivers in 10", "8.5 → 9.5", "dropped"], ["Max pressure, the research favourite", "far behind actuated", "rival only"]]
    return [("The loop", one), ("Three piles of junctions", table(["Pile", "Junctions", "Used for"], [["Training", "113, of which a sixth kept back", "learning, and choosing between ideas"], ["Exam", f"{R['junctions']}", f"scored once, on {R['taken'][8:].lstrip('0')} December 2026, after everything was locked"], ["Old", "38", "used up by an earlier study, not scored here"]])
             + call("Why once", "Every look at the exam teaches something about it. After the second look the score flatters.")),
            ("What we tried", "<p>Jam time in percent on junctions kept back from training. Lower is better.</p>" + table(["Idea", "Jam time", "Verdict"], tried)),
            ("Why we stopped", "<p>Separate training runs all end at the same place.</p>" + (lambda b: figure(1000, b[1], "Four training runs end at the same score", "Between 8.36 and 8.50 percent; the actuated signal is at 10.12.", b[0], "Four runs, four ways to start, 0.14 points apart."))(bars([(n, v, c, "") for n, v, c in runs], 11.5, left=390, line=(10.12, "actuated: 10.1%")))
             + "<p>A bigger gain has to come from fewer cars or stronger roads, as <a href=\"doc:choke-points#where-the-jam-comes-from\">the breakdown of the rest</a> shows.</p>")]


def results():
    names = [("Police plan", "jam"), ("Retimed plan", "mute"), ("Max pressure", "mute"), ("Choke Guard", "mute"), ("Actuated", "mute"), ("Learned", "")]
    b, h = bars([(n if n != "Choke Guard" else "hand-made controller", ROW["main", n]["jam"], c, "") for n, c in names] + [("Everything together", STEP["everything"]["jam"], "free", "")], 30)
    one = figure(1000, h, "Jam time on the exam junctions", "; ".join(f"{n} {MAIN(n):.1f}" for n, _ in names), b, f"Average of {R['junctions']} junctions, six days for each of two guesses of the traffic. Lines: 95% range over junctions. All signals here obey the same red limit, except the police plan, which has its own fixed times, and max pressure.")
    each, k = R["each"], 940 / len(R["each"])
    y = lambda v: 300 - v * 3.2
    s = "".join(f'<path class="grid-l" d="M50 {y(v):.0f} H995"/>' + text(42, y(v) + 6, f"{v}%", "t-sub", "end") for v in (0, 20, 40, 60, 80) if v <= max(e[0] for e in each) + 12)
    s += "".join(f'<path class="edge" style="stroke-width:1.6;opacity:.45" d="M{56 + k * i:.1f} {y(e[0]):.1f} V{y(e[3]):.1f}"/><circle cx="{56 + k * i:.1f}" cy="{y(e[0]):.1f}" r="5" fill="#B8232D"/><circle cx="{56 + k * i:.1f}" cy="{y(e[3]):.1f}" r="5" fill="#0B4FD9"/>' for i, e in enumerate(each))
    s += '<circle cx="640" cy="28" r="6" fill="#B8232D"/>' + text(654, 34, "police plan", "") + '<circle cx="790" cy="28" r="6" fill="#0B4FD9"/>' + text(804, 34, "everything together", "")
    two = figure(1000, 320, "Every exam junction, before and after", "One line for each junction, from the police plan down to the full system.", s, f"One line is one junction. All {len(each)} got better. The worst fifth hold {100 * sum(sorted((e[3] for e in each), reverse=True)[:len(each) // 5]) / sum(e[3] for e in each):.0f}% of the jam that is left.")
    main = table(["Signal", "Jam time, %", "Waiting, vehicle-hours a day", "Longest red"], [[n if n != "Choke Guard" else "Hand-made controller", span(r["jam"]), f"{r['waited_h']:,.0f}", f"{r['longest_red_s']:.0f} s"] for n in ("Police plan", "Retimed plan", "Max pressure", "Choke Guard", "Actuated", "Actuated, no red limit", "Learned") for r in [ROW["main", n]]], (1, 2, 3))
    un = R["over_unlimited"]
    claims = table(["Promise, written before the exam", "What came out", ""], [[c["claim"][2:].capitalize(), c["value"], '<span class="chip built">held</span>' if c["held"] else '<span class="chip unproven">failed</span>'] for c in R["claims"]])
    out = [("The score", one + main + f"<p>An actuated signal without any red limit is the closest rival: {un[0]:.1f} points behind, range {un[1]:.1f} to {un[2]:.1f}. That may be a tie. It also leaves people at red for up to {ROW['main', 'Actuated, no red limit']['longest_red_s'] / 60:.0f} minutes.</p>"),
           ("Junction by junction", two), ("Eight claims", claims)]
    if "sumo" in R:
        x = R["sumo"]
        b, h = bars([(r["name"] if r["name"] != "Choke Guard" else "hand-made controller", r["jam"], {"Police plan": "jam", "Learned": ""}.get(r["name"], "mute"), "") for r in x["rows"]], max(r["jam"][2] for r in x["rows"]) * 1.25)
        lead, gain = x["lead"], x["lead_police"]
        held = f"<strong>What holds:</strong> the learned controller has {gain[0]:.1f} points less jam than the police plan, range {gain[1]:.1f} to {gain[2]:.1f}. {x['worse_than_police']} of {x['junctions']} junctions did worse than under the police plan. "
        verdict = held + "<strong>The lead over simpler signals:</strong> " + (f"The learned controller is {lead[0]:.1f} points ahead of the actuated signal, range {lead[1]:.1f} to {lead[2]:.1f}." if lead[1] > 0 else f"it does not show up here. Between the learned controller and the actuated signal the gap is {lead[0]:.1f} points, range {lead[1]:.1f} to {lead[2]:.1f}, a tie. The hand-made controller is level with both. So the lead in our own simulator may come partly from learning in it.")
        out.append(("A second simulator", "<p>Our engine counts cars. <a href=\"https://eclipse.dev/sumo/\" target=\"_blank\" rel=\"noreferrer\">SUMO</a> moves every motorbike, auto, car and bus by itself. The controllers were not trained in it and not changed for it.</p>"
                    + figure(1000, h, "Jam time in SUMO", "; ".join(f"{r['name']} {r['jam'][0]:.1f}" for r in x["rows"]), b, f"{x['junctions']} exam junctions, 16:30 to 20:00, two evenings each. Without tailoring or asking drivers. After fitting, the police plan in SUMO misses the jam log by {x['miss']:.0f} points on average.") + f"<p>{verdict}</p>"))
    return out


def failures():
    s = (box(20, 20, 270, 84, "A camera goes dark", "one road is blind", "jam") + box(365, 20, 270, 84, "Daily pattern", "guess the queue, a bit high", "mist") + box(710, 20, 270, 84, "Phone speeds", "if a feed is bought", "free") + arrow([(296, 62), (359, 62)], "jam") + arrow([(641, 62), (704, 62)], "acc")
         + box(20, 130, 270, 84, "Most cameras dark", "half of the junction is blind", "jam") + box(365, 130, 270, 84, "Stored plan", "retimed from the pattern", "mist") + arrow([(296, 172), (359, 172)], "jam")
         + box(20, 240, 270, 84, "The computer crashes", "cameras still work", "jam") + box(365, 240, 270, 84, "Simple rule", "stay green while cars wait", "mist") + arrow([(296, 282), (359, 282)], "jam") + text(724, 180, "no learning needed:", "t-sub") + text(724, 206, "runs in the signal box itself", "t-sub"))
    one = figure(1000, 335, "What takes over when something breaks", "Three failures and what replaces the broken part.", s, "Every step down is simpler than the one above it, and needs less to work.", None)
    rows = []
    for g in ("one camera dark", "one camera stuck", "all cameras dark", "computer crash", "camera misses half", "festival"):
        rows.append([g.capitalize()] + [f"{ROW[g, n]['jam'][0]:.1f}" for n in ("Police plan", "Actuated", "Learned, no fallback", "Learned", "Learned, second eye")])
    b, h = bars([x for g in ("one camera dark", "all cameras dark", "computer crash") for x in ((f"{g}: no fallback", ROW[g, "Learned, no fallback"]["jam"][0], "jam", ""), ("with fallback", ROW[g, "Learned"]["jam"][0], "", ""), ("and phone speeds", ROW[g, "Learned, second eye"]["jam"][0], "free", ""))], 46, left=380, line=(POLICE, f"police plan: {POLICE:.1f}%"), gap=44)
    w = R["worse_than_police"]
    n = R["junctions"]
    return [("The ladder", one), ("What it saves", figure(1000, h, "Jam time during three failures", "With and without the fallback.", b, "Each failure lasts 12 hours, 08:00 to 20:00, on the busiest road of the junction.")),
            ("Every failure", table(["Failure", "Police plan", "Actuated", "No fallback", "Fallback", "And phone speeds"], rows, (1, 2, 3, 4, 5)) + "<p>Jam time in percent. " + chip("simulated") + "</p>"
             + call("Two weak spots", f"A camera that is stuck on an old picture is hard to notice: there the fallback makes things worse, {ROW['one camera stuck', 'Learned']['jam'][0]:.1f}% and not {ROW['one camera stuck', 'Learned, no fallback']['jam'][0]:.1f}%. And an average hides places: with one dark camera {w['one camera dark'][0]} of {n} junctions did worse than the police plan, with all cameras dark {w['all cameras dark'][0]}. With phone speeds, none did.", "warn")),
            ("Rain and festivals", table(["Day", "Police plan", "Actuated", "Learned"], [["Rain all day", *(f"{ROW['world', x]['jam'][0]:.1f}" for x in ("always rain, police", "always rain, actuated", "always rain"))], ["Festival crowd", *(f"{ROW['festival', x]['jam'][0]:.1f}" for x in ("Police plan", "Actuated", "Learned"))]], (1, 2, 3)) + "<p>No signal clears a festival. It does cut the jam by more than half.</p>")]


def second_look():
    if "sumo" not in R:
        return ""
    x = R["sumo"]
    jam = {r["name"]: r["jam"][0] for r in x["rows"]}
    return f"In <a href=\"route:/docs/results\">a second simulator</a>, on {x['junctions']} of the junctions, the learned controller again beat the police plan ({jam['Police plan']:.1f}% down to {jam['Learned']:.1f}%), but only tied with the actuated signal ({jam['Actuated']:.1f}%)."


def limits():
    s = "".join((f'<rect class="mk {"acc" if (d + w) % 2 else ""}" x="{170 + d * 112}" y="{20 + w * 52}" width="100" height="40" rx="6"/>' + text(220 + d * 112, 46 + w * 52, "new" if (d + w) % 2 else "old", "", "middle")) for w in range(4) for d in range(7)) + "".join(text(20, 46 + w * 52, f"week {w + 1}", "t-sub") for w in range(4))
    return [("What nobody knows yet", '<ol class="steps"><li><strong>Whether a street behaves like this.</strong> No signal runs this controller. All savings are simulated, and the exam ran in the same simulator that the controller learned in. ' + second_look() + '</li><li><strong>How many cars there are.</strong> No public counts exist for these junctions, so the traffic is fitted to the jam log.</li><li><strong>Whether each plan met the right jam record.</strong> Plans and records are real, their pairing is random.</li><li><strong>What the neighbours feel.</strong> Every junction is simulated alone. Letting cars through faster can move the queue to the next signal.</li><li><strong>Whether drivers would wait.</strong> That 1 in 10 agrees is assumed.</li><li><strong>How people on foot fare.</strong> They get their turn in every round, but their waiting is not scored.</li></ol>'),
            ("The next proof", "<p>One junction, four weeks. The old plan and the new one take turns day by day, and the police log keeps the score.</p>" + figure(1000, 232, "A four-week street test", "Old and new plan on alternate days; every weekday gets each plan twice.", s, "Every weekday gets both plans twice, so a quiet Sunday cannot help either side.", "not-built")
             + '<p>Before it starts: permission from the traffic police, an officer who can switch back at any time, and a rule for stopping early. Simulated savings usually shrink on a street.</p>'),
            ("Who else does this", table(["System", "What is known"], [["Bengaluru and Chennai adaptive signals", "running on streets; we found no independent test"], ["<a href=\"https://sites.research.google/greenlight/\" target=\"_blank\" rel=\"noreferrer\">Google Green Light</a>", "suggests better fixed timings, also in Bengaluru, Hyderabad and Kolkata"],
                ["<a href=\"https://doi.org/10.1371/journal.pone.0230598\" target=\"_blank\" rel=\"noreferrer\">Dixit et al., 2020</a>", "street test in two Indian cities: signals timed from phone delay data"], ["<a href=\"https://www.thetraffic.in/signals\" target=\"_blank\" rel=\"noreferrer\">thetraffic.in</a>", "shows the published signal plans; controls nothing"]]))]


def run_it():
    return [("Run it", code("quick start", "bash", """
# needs gcc, Python 3.12, numpy, scipy
python -m green.exam rehearse                # every test on training junctions
python -m green.evolve my-run 40             # train a new brain, 40 minutes
python -m green.exam show output/green/exam.json
python -m pytest -q tests/test_green.py""") + call("What is missing", "The junction files hold police records, so they are not in the repository. The code, the averages and the unnamed junction scores are.")),
            ("Where things are", table(["File", "What it does"], [["<code>green/engine.c</code>", "the simulator and all controllers. One junction-day takes milliseconds"], ["<code>green/evolve.py</code>", "training"], ["<code>green/tailor.py</code>", "turn order and weights for one junction"], ["<code>green/ceiling.py</code>", "the floor: a planner that knows the future"],
                ["<code>green/exam.py</code>", "rehearse, lock, exam. It refuses a second exam"], ["<code>green/sumo_check.py</code>", "the same controllers in SUMO"], ["<code>green/results.json</code>", "every number on these pages"], ["<code>green/site.py</code>", "writes these pages from that file"]])),
            ("Settings", table(["Setting", "Value", "Why"], [["jam line", "250 m", "about where the police log starts"], ["look again", "2 s", "faster looks tell nothing new"], ["red limit", "230 s", "three choices were tested"], ["ask when", "95% full, 15 min ahead", "early enough to stay at home"], ["who agrees", "10% of those asked", "assumed; more than 20% does harm"], ["pattern while blind", "1.25 times", "a blind road is guessed a little too full, on purpose"]], (1,))),
            ("Principles to keep", '<ol class="steps">' + "".join(f"<li><strong>{a}</strong> {b}</li>" for a, b in (("Score what hurts.", "The target is time with a jam, not speed. A target you do not care about gets you something you do not want."), ("Make the world harder first.", "Yesterday's winner lost as soon as roads got weaker and rain fell."), ("Give rivals the same rules.", "The actuated signal looks different once it must obey the red limit too."), ("Let a simple box guard a clever brain.", "The brain may be wrong. The box may not."), ("Work out the floor.", "It tells you when to stop improving."), ("Write the promises down before the exam.", "One of ours failed, and it stays on the page."))) + "</ol>")]


def routes():
    old = (HERE / "allocator.html").read_text()
    return [("Splitting trips", "<p>If everybody takes the fastest road, it stops being the fastest. The allocator charges each trip for the delay it adds to everyone, and never offers a way more than 20% slower. The <a href=\"route:/proof\">proof page</a> runs it on two published road networks.</p>" + old.split("<!--widget-->")[0]), ("Try the split", old.split("<!--widget-->")[1]),
            ("Forecasting speed", "<p>One hour ahead on 207 Los Angeles road sensors, on 24 days no model had seen.</p>" + table(["Model", "Average miss"], [["Average of the three best", "3.43 mph"], ["ST-Mamba", "3.52 mph"], ["LightGBM", "3.52 mph"], ["Last speed repeated", "5.33 mph"]], (1,)) + "<p>" + chip("measured") + "</p>"
             + call("Why signals come first now", "With one driver in five taking part, better routes saved under 0.4% of all driving time in simulation. At choke points there was far more to win.")),
            ("What still uses it", "<p>The landing page, the city page and the proof page show this earlier work. The controller for choke points does not need a speed forecast: it uses cameras and the daily pattern.</p>")]


PAGES = [("docs", "Docs home", "Nito Zenin", "start", "", "Fewer jams by spreading a city's traffic over its roads and over time.", "A city jams because everyone takes the same road at the same time. Nito Zenin spreads the trips over more roads and more hours, and keeps the choke points moving.", home),
         ("spreading", "Spread over roads", "Spread the traffic", "the idea", "start here", "The same trips on more roads: maps of five cities before and after, and when it stops working.", "Same city, same trips, other roads.", spreading),
         ("leaving", "Spread over time", "When to leave", "the idea", "in the map app", "The best time to go, the latest time to be there, and how often it was right.", "When every road is full, the only free space is another hour.", leaving),
         ("choke-points", "Choke points", "Choke points", "the idea", "the junctions", "What counts as a jam, which data is real, and where the jam comes from.", "A choke point is a junction where the queue grows faster than the green can empty it.", problem),
         ("controller", "The controller", "The controller", "the idea", "how it works", "One decision every two seconds, the box that guards it, and when drivers are asked.", "Every two seconds one question: end this green, or let it run?", controller),
         ("maths-price", "The price of a trip", "The price of a trip", "the maths", "start here", "Why the quickest road is the wrong one, in one factor of three.", "Your trip costs you some minutes. It costs everyone else some too. Count both, and another road is often the better one.", explain.price),
         ("maths-ways", "Finding the ways", "Finding the ways", "the maths", "search", "Quickest ways when the traffic changes on the way, and others that really differ.", "Before trips can be shared out, there must be several good ways to share them over.", explain.ways),
         ("maths-leaving", "The best hour", "The best hour", "the maths", "time", "How much of a promised saving to believe, and how much room a bad day needs.", "A pattern of past days says when to go. This page is about how far to trust it.", explain.leaving),
         ("maths-queues", "Traffic at a signal", "Traffic at a signal", "the maths", "queues", "Arrivals, queues, jams, and the traffic behind a police log.", "A signal is a tap. Cars run in all the time and run out only at green.", explain.queues),
         ("maths-learning", "Learning to control", "Learning to control", "the maths", "186 numbers", "A small brain, trained by shaking it and keeping what helps.", "No slope to follow, no graphics card, no big network: only many simulated days.", explain.learning),
         ("maths-forecast", "Forecasting", "Forecasting", "the maths", "ST-Mamba", "Attention over the roads, a memory over time, and an honest width.", "What will the road be like when you get there? And how sure is that?", explain.forecasting),
         ("code", "A tour of the code", "A tour of the code", "the code", "start here", "One question followed through every file it touches.", "Follow one question, from the button to the line on the map.", lambda: explain.tour(box, arrow, figure)),
         ("api", "Addresses", "Addresses", "the code", "the server", "What the route server answers, field by field.", "Six addresses, plain JSON, and errors you can show to people.", lambda: explain.addresses(code)),
         ("constants", "Every number", "Every number", "the code", "what is assumed", "Every constant, read from the source: measured, assumed or chosen.", "A model is only as good as the numbers somebody typed into it. Here are all that matter.", explain.constants),
         ("run", "Run it", "Run it", "the code", "commands and files", "Commands, files, settings and the principles behind them.", "The whole system is a C file and a few short Python files.", run_it),
         ("training", "Training", "Training", "the evidence", "what was tried", "How 186 numbers were learned, eleven ideas and their verdicts, and why we stopped.", "The controller learned by playing simulated days, breaking cameras included. Most ideas did not survive.", training),
         ("results", "Results", "Results", "the evidence", "the exam", f"{R['junctions']} new junctions, scored once: the score, every junction, and eight promises.", f"Everything was locked first. Then {R['junctions']} junctions that nobody had looked at were scored, once.", results),
         ("failures", "When things break", "When things break", "the evidence", "the fallbacks", "Dark cameras, a crashed computer, rain and festivals.", "Cameras fail, computers crash, festivals happen. The goal: stay at least as good as the plan it replaced.", failures),
         ("limits", "Limits", "Limits", "the evidence", "read before quoting", "What nobody knows yet, and the street test that would settle it.", "This is a strong simulation, not a proof from a street.", limits),
         ("routes", "Routes and forecasts", "Earlier work", "the evidence", "earlier work", "Splitting trips over several ways, and forecasting speed.", "Before the signals, Nito Zenin split trips and forecast speeds. This is what remains useful.", routes)]


def main():
    global fig
    pages, search = [], []
    for n, (slug, name, title, section, note, desc, lede, body) in enumerate(PAGES):
        fig = n
        parts, toc = [], []
        for head, text_ in body():
            anchor = re.sub(r"[^a-z0-9]+", "-", head.lower()).strip("-")
            toc.append({"id": anchor, "text": head, "sub": False})
            parts.append(f'<h2 id="{anchor}">{head}<a class="anchor" href="#{anchor}" aria-label="Link to this section">#</a></h2>\n{text_}')
        page = f'<header class="pagehead"><p class="lede">{lede}</p></header>\n\n' + "\n\n".join(parts) + "\n"
        count = iter(range(1, 99))
        page = re.sub(r"\{fig\}", lambda _: f"{n}.{next(count)}", page)
        (LIB / "content" / f"{slug}.html").write_text(page)
        pages.append(dict(slug=slug, name=name, title=title, section=section, note=note, desc=desc, toc=toc))
        plain = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"<(svg|math|pre)\b.*?</\1>", " ", page, flags=re.S))))
        search.append(dict(t=title, s=section.capitalize(), h=" ".join(t["text"] for t in toc), x=plain[:3000].strip(), u=f"{slug}.html"))
    for old in (LIB / "content").glob("*.html"):
        if old.stem not in {p["slug"] for p in pages}:
            print("left over:", old.name)
    (LIB / "pages.json").write_text(json.dumps(pages, ensure_ascii=False, indent=1) + "\n")
    (LIB / "search.json").write_text(json.dumps(search, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
