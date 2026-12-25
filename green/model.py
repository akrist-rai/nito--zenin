"""The documentation pages about the forecasting models: from a reading to a route, the data, ST-Mamba inside, and how good it is.
Every number is read from green/models.json (scripts/model_numbers.py) and green/stmamba.json (scripts/explain_st_mamba.py)."""

import json
import math
from pathlib import Path

from green.draw import arrow, bars, box, figure, heat, plot, table, text
from green.maths import eq, live, snippet

HERE = Path(__file__).parent
M = json.loads((HERE / "models.json").read_text())
T = json.loads((HERE / "stmamba.json").read_text())
LA, INDIA = M["los_angeles"], M["india"]
EXAM = {r["name"]: r for r in M["exam"]}
DEEP = {r["model"]: r for r in T["models"]["rows"]}
STEPS = T["window"]["minutes_ahead"]
AHEAD = [(15, "15"), (30, "30"), (45, "45"), (60, "60")]
p = lambda s: f"<p>{s}</p>"
miss = lambda name, i=2: EXAM[name]["mae"][i][0]
pct = lambda v, d=0: f"{100 * v:.{d}f}%"


def number(n, x, y):
    return f'<circle class="bdg" cx="{x}" cy="{y}" r="15"/><text class="bdg-t" x="{x}" y="{y + 6}" text-anchor="middle">{n}</text>'


# ---- from a reading to a route
def pipeline():
    s = text(20, 30, "about once an hour", "t-h") + text(20, 338, "every time somebody asks", "t-h")
    top = [("Bus speeds", ["stop to stop,", "past 60 minutes"], ""), ("Check", ["fresh? 3 buses?", "speed possible?"], "soft"), ("Learn", ["this hour and", "the hour after"], "soft"), ("Forecast", ["tree, or the", "usual speed"], "acc"), ("Table", ["26 numbers", "for a street"], "mist")]
    low = [("Question", ["from, to,", "leaving when"], ""), ("Ways", ["up to 7 that", "really differ"], "soft"), ("Price", ["the delay each", "adds for all"], "acc"), ("Answer", ["a way, minutes,", "a line to draw"], "free")]
    for i, (a, b, c) in enumerate(top):
        s += box(20 + 196 * i, 60, 160, 120, a, b, c) + number(i + 1, 26 + 196 * i, 60) + (arrow([(184 + 196 * i, 120), (212 + 196 * i, 120)]) if i < 4 else "")
    for i, (a, b, c) in enumerate(low):
        s += box(20 + 245 * i, 370, 190, 120, a, b, c) + number(i + 6, 26 + 245 * i, 370) + (arrow([(214 + 245 * i, 430), (261 + 245 * i, 430)]) if i < 3 else "")
    s += arrow([(884, 186), (884, 268), (360, 268), (360, 362)], "acc", "how fast is each street, at the minute you get there?", (622, 256))
    one = figure(1000, 510, "From a bus reading to a route", "Bus speeds are checked, paired with the hour after, forecast and written into a table once an hour. A question finds ways, prices them with that table and answers.", s, "The slow work happens before anybody asks. A question only reads the table, so no model has to run while you wait.")

    names = sorted(INDIA, key=lambda c: -len(INDIA[c]["pairs"]))
    X = lambda v: 60 + 880 * v / 90
    g = "".join(f'<rect class="mk {c}" filter="url(#rough)" x="{X(a):.0f}" y="70" width="{X(b) - X(a) - 6:.0f}" height="74" rx="8"/>' + text((X(a) + X(b)) / 2, 102, t, "t-h", "middle") + text((X(a) + X(b)) / 2, 128, u, "t-sub", "middle") for a, b, c, t, u in ((0, 24, "", "usual speed", "nothing is trained"), (24, 72, "acc", "a small tree", "if it beats the usual by 2%"), (72, 90, "mist", "a team", "one is a Mamba")))
    g += f'<path class="edge" style="stroke-width:2.6" d="M60 170 H940"/>' + "".join(f'<path class="edge" style="stroke-width:2.6" d="M{X(v):.0f} 164 V176"/>' + text(X(v), 200, v, "t-sub", "middle") for v in (0, 24, 72)) + text(500, 288, "pairs of snapshots an hour apart", "t-sub", "middle")
    low_, high_ = min(len(INDIA[c]["pairs"]) for c in names), max(len(INDIA[c]["pairs"]) for c in names)
    g += "".join(f'<circle class="dot-a" cx="{X(len(INDIA[c]["pairs"])):.0f}" cy="170" r="8"><title>{c.capitalize()}: {len(INDIA[c]["pairs"])}</title></circle>' for c in names) + text(X((low_ + high_) / 2), 240, f"all five cities: {low_} to {high_}", "t-h", "middle") + f'<path class="edge acc" d="M{X((low_ + high_) / 2):.0f} 216 V188" marker-end="url(#a-acc)"/>'
    gate = figure(1000, 300, "Which model may speak", f"Under 24 pairs the usual speed, from 24 a small tree if it is at least 2 percent better, from 72 a team of models. The cities have {low_} to {high_}.", g, "A bigger model has to wait until there is enough to learn from. The five dots are the cities on 24 December.")

    a = plot((0, 180), (0, 1.12), [("", "a", [(0, 1), (60, 0)]), ("", "c", [(0, 0), (60, 1)]), ("the usual hour", "b", [(60, 1), (180, 1)])], [(0, "now"), (60, "1 hour"), (120, "2 hours"), (180, "3 hours")], [(0, "0"), (0.5, "half"), (1, "all")], "when you drive over the street", "share in the speed", h=320, marks=lambda X, Y: text(X(63), Y(0.12), "the last reading, fading out", "lab") + text(X(63), Y(0.8), "the forecast, coming in", "lab"))[0]
    blend = figure(1000, 320, "What a speed is made of", "Now it is all reading; over the hour the forecast takes over; after an hour only the usual speed for that time counts.", a, "The speed of a street depends on the minute you reach it. If the last reading is over 90 minutes old, only the usual hours are used.")

    q = (box(20, 40, 170, 110, "12 readings", ["of each of", "207 detectors"]) + box(240, 40, 150, 110, "Mask", ["silent is not", "the same as 0"], "soft") + box(440, 40, 160, 110, "ST-Mamba", ["24,793", "numbers"], "acc") + box(650, 40, 150, 110, "Undo", ["back to", "miles an hour"], "soft") + box(850, 40, 130, 110, "Answer", ["speed", "and band"], "free")
         + "".join(arrow([(a, 95), (a + 40, 95)]) for a in (196, 396, 606, 806)))
    la = figure(1000, 170, "One forecast with ST-Mamba", "Twelve readings of 207 detectors, a mask for silent ones, ST-Mamba, back to miles an hour, speed and band.", q, "[12, 207] numbers in, two times [12, 207] out: a speed and a width for each detector and each of the next twelve five-minute steps.")
    return [("The whole way", one), ("Which model may speak", gate + p("The tree does not forecast the speed. It forecasts how far the next hour will be from usual, and with nothing to say it says zero. It is only used if it was at least 2% better on snapshots it had not seen, and no worse in unusual hours.") + snippet("india/models.py", 'if tail and errors["residual"] < 0.98 * errors[policy]', lines=2)),
            ("What a speed is made of", blend + snippet("route-server/lib/flow.ts", "const u = Math.max(0, age) / HOUR;", lines=2)),
            ("Where ST-Mamba runs", la + p("ST-Mamba is trained on Los Angeles, where every detector speaks every five minutes for four months. The map app does not use it: a bus speed here covers an hour, and there are days of them. So it runs on its own, behind the forecast service.")
             + table(["If this happens", "the service"], [["a detector is silent for the whole hour", "refuses the request"], ["over a tenth of the readings are missing", "answers, with a warning"], ["over half are missing", "refuses the request"], ["the last reading is missing", "starts from the average speed instead"]])),
            ("How long it takes", p("One forecast for all 207 detectors, one processor thread on a laptop.") + (lambda b: figure(1000, b[1], "Milliseconds per forecast", "ST-Mamba 16.7, LightGBM 3.0, graph network 0.6", b[0], "The exported ST-Mamba needs 122 MB of memory, in PyTorch it needs 571 MB. A second timing on the busy laptop gave 32 ms."))(bars([("ST-Mamba, exported", 16.7, "free", ""), ("LightGBM", 3.04, "", ""), ("graph network, exported", 0.61, "", "")], 20, unit=" ms")))]


# ---- the data
def city_map(x, y, size, links=True):
    lon, lat = zip(*LA["at"])
    k = math.cos(math.radians(34.1))
    wide = max((max(lon) - min(lon)) * k, max(lat) - min(lat))
    at = [(x + size * (a - min(lon)) * k / wide, y + size * (max(lat) - b) / wide) for a, b in LA["at"]]
    d = "".join(f"M{at[a][0]:.0f} {at[a][1]:.0f}L{at[b][0]:.0f} {at[b][1]:.0f}" for a, b in LA["links"]) if links else ""
    return at, f'<path class="road" d="{d}"/>'


def data():
    at, roads = city_map(250, 24, 520)
    low = max(b for _, b in at) + 30
    dots = roads + "".join(f'<circle class="pin" cx="{a:.0f}" cy="{b:.0f}" r="4.4"/>' for a, b in at)
    where = figure(1000, round(low), "207 detectors on the freeways of Los Angeles", "Each dot is a loop detector, each line joins two that are close along the road.", dots, "Each dot is a wire loop under a freeway that reports a speed every five minutes. Lines join detectors that are close along the road: this is the map the model gets.")

    days = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
    slow = [[max(0, 66 - v) for v in r] for r in LA["week"]]
    w = heat(slow, 90, 40, 38, 24, 3, 36) + "".join(text(78, 65 + 38 * i, d, "t-sub", "end") for i, d in enumerate(days)) + "".join(text(90 + 36 * h, 28, f"{h}:00", "t-sub") for h in (0, 6, 12, 18))
    worst = min((v, d, h) for d, r in enumerate(LA["week"]) for h, v in enumerate(r))
    week = figure(1000, 330, "The usual week", "Average speed for each weekday and hour; mornings and late afternoons of working days are slow.", w, f"The darker, the slower. Average of all detectors over the 83 training days. The slowest hour is {days[worst[1]]} {worst[2]}:00 with {worst[0]:.0f} mph. This table alone is already a forecast.")

    lost = LA["missing"]
    bx = lambda i: 60 + 7.5 * i
    m = "".join(f'<rect class="mk bar {"" if i < 83 else "mute" if i < 95 else "free"}" x="{bx(i):.1f}" y="{230 - 190 * v:.1f}" width="6" height="{max(1.5, 190 * v):.1f}"/>' for i, v in enumerate(lost)) + '<path class="edge" style="stroke-width:2.6" d="M56 232 H956"/>'
    m += "".join(text((bx(a) + bx(b)) / 2, 262, t, "t-h", "middle") + text((bx(a) + bx(b)) / 2, 288, u, "t-sub", "middle") for a, b, t, u in ((0, 83, "83 days to learn from", "1 March to 23 May 2012"), (83, 95, "12", "to choose"), (95, 119, "24: the exam", "opened once"))) + text(50, 46, "100%", "t-sub", "end") + text(50, 236, "0", "t-sub", "end")
    silent = figure(1000, 300, "Silent detectors, day by day", "Share of readings missing on each of the 119 days, in three blocks of time.", m, "Height: the share of readings that are missing on that day. Cut by time, never at random: at 9:05 a road is almost what it was at 9:00, and a model that has seen 9:00 would only have to remember.")

    h = LA["histogram"]
    total = sum(h)
    hx = "".join(f'<rect class="mk bar {"jam" if 5 * i < 35 else ""}" filter="url(#rough)" x="{120 + 50 * i}" y="{230 - 480 * v / total:.0f}" width="44" height="{480 * v / total:.0f}"/>' + (text(120 + 50 * i, 256, 5 * i, "t-sub", "middle") if i % 2 == 0 else "") for i, v in enumerate(h)) + '<path class="edge" style="stroke-width:2.6" d="M112 232 H880"/>' + text(495, 284, "miles an hour", "t-sub", "middle")
    jam = sum(h[:7]) / total
    shape = figure(1000, 295, "How often each speed occurs", f"Most readings are 60 to 70 mph; {pct(jam)} are under 35.", hx, f"Only {pct(jam)} of all readings are under 35 mph, in red. A model that is only good on free roads still gets a good average, so jams are scored separately on <a href=\"doc:models\">another page</a>.")

    c = "bengaluru"
    shots, pairs = INDIA[c]["snapshots"], INDIA[c]["pairs"]
    cx, cy = lambda t: 110 + 35 * t, lambda d: 40 + 34 * (d - 17)
    cal = "".join(text(98, cy(d) + 18, f"{d} Dec", "t-sub", "end") + f'<path class="grid-l" d="M110 {cy(d) + 12} H950"/>' for d in range(17, 25)) + "".join(text(cx(t), 24, f"{t}:00", "t-sub", "middle") for t in (0, 6, 12, 18, 24))
    cal += "".join(f'<path class="ln-a" style="stroke-width:9;stroke-opacity:.45" d="M{cx(a[1]):.0f} {cy(a[0]) + 12} H{cx(b[1]):.0f}"/>' for a, b in pairs if a[0] == b[0]) + "".join(f'<circle class="pin" cx="{cx(t):.0f}" cy="{cy(d) + 12}" r="4.6"/>' for d, t in shots)
    calendar = figure(1000, 325, "Every snapshot of Bengaluru", f"{len(shots)} snapshots over eight days, {len(pairs)} pairs an hour apart, nights almost empty.", cal, f"A dot is a snapshot of about {INDIA[c]['links']:,} links between bus stops, a blue bar joins two that are an hour apart. Only such pairs can teach a model what comes next: {len(pairs)} so far, and 72 are wanted.")

    d = [(int(k), v) for k, v in M["days"].items()]
    L = lambda v: math.log2(v)
    more, hm = plot((L(1.8), L(90)), (3, 5), [("", "a", [(L(k), v) for k, v in d])], [(L(k), k) for k, _ in d], [(3, "3"), (4, "4"), (5, "5")], "days to learn from, each step about double", "miss, mph", dots=True, right=80, h=340)
    enough = figure(1000, hm, "How much data is enough", "; ".join(f"{k} days {v:.2f} mph" for k, v in d), more, "LightGBM on Los Angeles, 60 minutes ahead, on the twelve days kept for choosing. One week brings most of it, four weeks nearly all. India has eight days with holes in them, so its models stay small.")
    total_shots, total_pairs = (sum(len(v[k]) for v in INDIA.values()) for k in ("snapshots", "pairs"))
    return [("Two kinds of eyes", table(["", "Los Angeles (METR-LA)", "Five Indian cities"], [["who measures", "207 loops under freeways", "buses, between two stops"], ["one value", "speed over 5 minutes", "speed over the past 60 minutes, 3 buses or more"], ["how much", "34,272 moments, 119 days of 2012", f"{total_shots} snapshots, 17 to 24 December 2026"], ["ready to learn from", "all of it", f"{total_pairs} pairs an hour apart"], ["used for", "ST-Mamba and every comparison", "the map app"]]) + p("The two are never mixed. Nothing learned on American freeways is used on an Indian street.") + where),
            ("What is usual", week), ("What is missing", silent + p("The file writes a silent detector as 0. Read as a speed, that is a jam that never was. So the model gets a second number beside each speed: was there a reading at all?")),
            ("What is rare", shape), ("The Indian archive", calendar + p("The feed keeps no history, so an hour that nobody collects is gone. A snapshot older than 30 minutes, or a link with fewer than 3 buses, is thrown away.")), ("How much is enough", enough)]


# ---- ST-Mamba
def hour(s, h=390, right=190, name=True):
    past = list(zip(range(-55, 5, 5), s["past"]))
    now = (0, s["past"][-1])
    mid = [now, *zip(STEPS, s["middle"])]
    wide = [(0, now[1], now[1]), *((t, m - 1.609 * b, m + 1.609 * b) for t, m, b in zip(STEPS, s["middle"], s["b"]))]
    lines = [("what happened", "b", [*past, *zip(STEPS, s["ahead"])]), ("ST-Mamba", "a", mid), ("“as now”", "e", [now, (60, now[1])]), ("usual speed", "d", [(0, s["usual"][0]), *zip(STEPS, s["usual"])])]
    return plot((-55, 60), (0, 80), lines if name else [(n, i, q) for n, i, q in lines], [(-55, "6:05"), (-30, "6:30"), (0, "7:00"), (30, "7:30"), (60, "8:00")], [(0, "0"), (20, "20"), (40, "40"), (60, "60"), (80, "80")], "24 May 2012", "mph", band=wide, h=h, right=right,
                marks=lambda X, Y: f'<path class="edge dash" style="stroke-width:3" d="M{X(0):.0f} {Y(80):.0f} V{Y(0):.0f}"/>' + text(X(0) - 8, Y(4), "it sees this", "t-sub lab", "end") + text(X(0) + 8, Y(4), "it does not", "t-sub lab"))


def st_mamba():
    s = T["window"]["sensors"][0]
    first = figure(1000, 390, "A jam that was not there yet", f"At 7:00 the road runs at {s['past'][-1]:.0f} mph. An hour later {s['ahead'][-1]:.0f} mph; the model said {s['middle'][-1]:.0f}.", hour(s)[0],
                   f"One detector on a Thursday morning. For an hour it reads about 69 mph, and nothing in its own numbers warns of a jam. ST-Mamba still says {s['middle'][5]:.0f} mph for 7:30 and {s['middle'][-1]:.0f} for 8:00; it was {s['ahead'][5]:.0f} and {s['ahead'][-1]:.0f}. It is too slow at first: the drop came at 7:15. Shaded: where it expects four of five outcomes. We picked this hour because a jam forms in it.")
    b = (box(20, 70, 140, 130, "Input", ["12 × 207 × 5", "speed, heard?,", "clock, weekday"]) + box(210, 70, 140, 130, "Lift", ["12 × 207 × 32", "+ who is this", "detector?"], "soft")
         + '<rect class="zone" x="386" y="26" width="362" height="222" rx="16"/>' + text(567, 18, "twice", "t-h", "middle") + box(404, 70, 150, 130, "Roads", ["attention", "207 × 207,", "each moment"], "acc") + box(588, 70, 144, 130, "Time", ["Mamba", "12 readings,", "each detector"], "mist")
         + box(790, 70, 190, 130, "Change", ["207 × 24", "12 changes,", "12 widths"], "free") + "".join(arrow([(a, 135), (c, 135)]) for a, c in ((166, 202), (356, 396), (560, 580), (738, 782)))
         + arrow([(90, 206), (90, 296), (885, 296), (885, 210)], "dash", "the last reading is added at the end", (487, 286)) + number(1, 26, 70) + number(2, 216, 70) + number(3, 410, 70) + number(4, 594, 70) + number(5, 796, 70))
    whole = figure(1000, 312, "ST-Mamba from end to end", "Input, lift to 32 channels, twice attention over roads then Mamba over time, then changes and widths. The last reading is added at the end.", b, "The shape under each name is what flows out of it for one forecast: readings × detectors × channels.")
    par = T["shape"]["parameters"]
    parts = [("who is this detector? 207 × 32", par["sensor embedding"], "free"), ("attention, both layers", 2 * par["layer 1: attention"], ""), ("Mamba, both layers", 2 * par["layer 1: selective scan"], ""), ("the map that changes", par["learned map (query)"] + par["gamma"], ""), ("output", par["head"], ""), ("input and scaling", par["input projection"] + 2 * par["layer 1: norms"] + 2 * par["layer 2: norms"] - 2 * par["layer 1: norms"] + par["final norm"], "")]
    assert sum(v for _, v, _ in parts) == T["shape"]["total"]
    out, hp = "", 20 + 46 * len(parts)
    for i, (n, v, c) in enumerate(parts):
        out += text(340, 40 + 46 * i, n, "", "end") + f'<rect class="mk bar {c}" filter="url(#rough)" x="356" y="{18 + 46 * i}" width="{v / 8256 * 480:.0f}" height="30" rx="4"/>' + text(368 + v / 8256 * 480, 40 + 46 * i, f"{v:,}", "t-num")
    size = figure(1000, hp, "Where the 24,793 numbers sit", "; ".join(f"{n} {v}" for n, v, _ in parts), out, "24,793 numbers in all. A quarter of them only say which detector is which. Graph WaveNet, a well-known rival, has 301,048.")
    off = T["error"]["ablations"]["switched_off"]["mae"]
    names = [("as trained", "as trained", "free"), ("each detector hears only itself", "attention: only itself", ""), ("no attention", "attention: removed", ""), ("memory wiped at each reading", "scan: state wiped at every reading", ""), ("no Mamba", "scan: removed", "jam")]
    cut = bars([(n, off[k][2], c, "") for n, k, c in names], 6.6, unit=" mph", left=350)
    kept = T["error"]["ablations"]["retrained"]["exam"]
    worth = (figure(1000, cut[1], "Switch a part off", "; ".join(f"{n} {off[k][2]}" for n, k, _ in names), cut[0], "Miss 60 minutes ahead when one part of the trained model is switched off. This shows what the model leans on. It does not show how well a model without the part could do.")
             + p(f"The fair test trains again without the part. Without any attention the miss on the exam days is {kept['no_attention'][2]:.2f} mph instead of {kept['full'][2]:.2f}: hearing other roads is worth {100 * (1 - kept['full'][2] / kept['no_attention'][2]):.0f}%. That is one training run against three. A version without Mamba was never trained."))
    runs = {r["run"]: r for r in T["error"]["training"]["runs"]}
    tr = plot((1, 47), (2.7, 3.7), [(n, i, [(e + 1, v) for e, v in enumerate(runs[k]["val_mae"])]) for n, i, k in (("ST-Mamba, 3 runs", "a", "stmamba-s1"), ("", "d", "stmamba-s2"), ("", "b", "stmamba-s3"), ("no attention", "c", "stmamba_nograph-s1"))], [(1, "1"), (10, "10"), (20, "20"), (30, "30"), (40, "40")], [(2.75, "2.75"), (3, "3.00"), (3.25, "3.25"), (3.5, "3.50")], "times through the training days", "miss, mph", h=360)
    curve = figure(1000, 360, "Three runs and one without attention", "Error on the twelve choosing days after each pass.", tr[0], "Average miss over the next hour on the twelve choosing days. The three runs differ only in their random start. The version from the best pass is kept.")
    joint, split = (12 * 207) ** 2, 12 * 207**2
    return [("What it can do", first), ("The whole model", whole
             + '<ol class="steps">' + "".join(f"<li><strong>{a}</strong> {c}</li>" for a, c in (("Input.", "Five numbers for each detector and moment: the speed, whether it was heard at all, the time as sine and cosine, and the weekday. Speeds are scaled: 0 is the average, 58.6 mph, and 1 is 12.8 mph more."), ("Lift.", "The five become 32 channels, and each detector adds its own 32 learned numbers. They let the model treat a ramp unlike an open stretch."), ("Roads.", f'At each moment every detector asks all others. <a href="doc:st-mamba-roads">Attention, step by step</a>.'), ("Time.", 'Then each detector reads its own twelve moments in order. <a href="doc:st-mamba-time">The memory, step by step</a>.'), ("Change.", 'What is left at the last moment becomes twelve changes and twelve widths. <a href="doc:st-mamba-doubt">What the width means</a>.'))) + "</ol>"),
            ("It only learns the change", eq(r"\hat{x}_{T+h} = x_T + \mu_h", where=[("x_T", "the last reading"), (r"\mu_h", "the change the model expects after h steps")]) + p("With nothing learned it already says “as now”, which is hard to beat for the next five minutes. All of its numbers can go into when that is wrong.") + snippet("model/st_mamba.py", "mean = out[..., :P] + last.unsqueeze(-1)", lines=1)),
            ("Why roads and time take turns", p(f"207 detectors at 12 moments are 2,484 points. If each point asked every other, one layer would need {joint / 1e6:.1f} million answers. Asking only within a moment needs {split / 1e3:.0f} thousand, and the walk through time adds little. What a road learns in the first round, the memory carries on, and in the second round the others can hear it.")
             + snippet("model/st_mamba.py", "x = x + self.drop(self.gat(self.n_s(x), bias))", lines=6)),
            ("What each part is worth", worth), ("Where its numbers sit", size), ("How it learned", curve)]


# ---- attention
def roads():
    ex = (box(20, 90, 190, 100, "Detector A", "asks: who is like me?", "acc") + "".join(box(420, 14 + 92 * i, 250, 74, n, sub, c) for i, (n, sub, c) in enumerate((("B, next on the road", "match 0.2, on the map", "mist"), ("C, far away", "match 1.5, not on the map", ""), ("D, far away", "match −0.4, not on the map", ""))))
          + "".join(arrow([(216, 140), (414, 51 + 92 * i)]) for i in range(3)))
    score = [0.2 + 0.4343 * math.log(0.3 + 1e-4), 1.5 + 0.4343 * math.log(0.005 + 1e-4), -0.4 + 0.4343 * math.log(0.005 + 1e-4)]
    part = [math.exp(v) for v in score]
    part = [v / sum(part) for v in part]
    ex += "".join(f'<rect class="mk bar {"free" if i == 0 else ""}" filter="url(#rough)" x="710" y="{36 + 92 * i}" width="{250 * v:.0f}" height="30" rx="4"/>' + text(722 + 250 * v, 58 + 92 * i, pct(v), "t-num") for i, v in enumerate(part))
    example = figure(1000, 290, "Who does A listen to?", "B matches little but is on the map, C matches well but is far away, D does neither.", ex, "A made-up example with the formula below. The road map gives B a head start, a good match lets C be heard all the same, and the shares always add up to 100%.")

    ids = {v: i for i, v in enumerate(LA["ids"])}
    who = T["attention"]["listeners"][0]
    at, road = city_map(40, 24, 520)
    me = at[ids[who["id"]]]
    lines = "".join(f'<path class="edge acc" style="stroke-width:{60 * t["weight"]:.1f};stroke-opacity:.75" d="M{me[0]:.0f} {me[1]:.0f} L{at[ids[t["id"]]][0]:.0f} {at[ids[t["id"]]][1]:.0f}"/><circle class="dot-a" cx="{at[ids[t["id"]]][0]:.0f}" cy="{at[ids[t["id"]]][1]:.0f}" r="8"><title>{pct(t["weight"], 1)}</title></circle>' for t in who["top"] if t["kind"] != "self")
    pic = road + "".join(f'<circle class="pin" style="fill-opacity:.45" cx="{a:.0f}" cy="{b:.0f}" r="3"/>' for a, b in at) + lines + f'<circle class="dot-c" cx="{me[0]:.0f}" cy="{me[1]:.0f}" r="11"/>'
    x = 640
    pic += '<circle class="dot-c" cx="%d" cy="60" r="11"/>' % x + text(x + 24, 67, "the detector that sees", "") + text(x + 24, 92, "the jam coming at 7:00", "") + '<circle class="dot-a" cx="%d" cy="140" r="8"/>' % x + text(x + 24, 147, "the eleven it hears most") + text(x, 215, f"itself: {pct(who['self'])}", "t-h") + text(x, 250, f"on the map: {pct(who['road'])}", "t-h") + text(x, 285, f"all others: {pct(who['far'])}", "t-h")
    hears = figure(1000, round(max(b for _, b in at) + 30), "Whom it hears at seven in the morning", "One detector and the eleven others with the largest weights, spread over the whole city.", pic, "The same detector and hour as in the forecast of the jam. Average over both layers, all heads and the twelve moments. Its ear is all over the city: probably because traffic elsewhere shows how far the morning rush has come.")

    sq = T["attention"]["square"]
    n = len(sq["ids"])
    pics = heat(sq["road"], 40, 60, 18, 0.2) + heat(sq["attention"], 530, 60, 18, 0.06) + text(40, 42, "the road map", "t-h") + text(530, 42, "what the model does with it", "t-h") + text(40, 60 + 18 * n + 28, "a row: who is heard by one detector", "t-sub") + text(530, 60 + 18 * n + 28, "own shades: dark is 6% or more", "t-sub")
    squares = figure(1000, 60 + 18 * n + 40, "The map and the attention", "Two squares of 24 by 24 neighbouring detectors; the attention follows the map only loosely.", pics, "24 detectors that are close along the road, average over many moments. Left, the map given to it: dark is 20% or more. Right, the weights it uses. Upright stripes are detectors that everybody listens to.")

    sh = T["attention"]["share"]
    out = ""
    for i, (nme, k) in enumerate((("the road map alone", "road_map_only"), ("map and learned map", "bias_only"), ("the trained model", "attention"), ("if all were heard alike", "if_equal"))):
        xx, y = 300, 20 + 56 * i
        out += text(284, y + 24, nme, "", "end")
        for key, c in (("self", "ink"), ("road", ""), ("far", "mute")):
            wide = 640 * sh[k][key]
            out += f'<rect class="mk bar {c}" x="{xx:.0f}" y="{y}" width="{max(0, wide - 3):.0f}" height="36" rx="3"/>' + (text(xx + wide / 2, y + 25, pct(sh[k][key]), "t-num", "middle") if wide > 60 else "")
            xx += wide
    out += "".join(f'<rect class="mk bar {c}" x="{a}" y="252" width="18" height="18" rx="3"/>' + text(a + 26, 267, t, "t-sub") for a, c, t in ((300, "ink", "itself"), (400, "", "joined by road"), (570, "mute", "all others")))
    shares = figure(1000, 285, "Where the attention goes", "; ".join(f"{k}: self {v['self']:.2f}, road {v['road']:.2f}, others {v['far']:.2f}" for k, v in sh.items() if isinstance(v, dict)), out, f"{pct(sh['attention']['far'])} of the attention goes to detectors that are not joined by road in either direction. Still, one neighbour is heard far more than one stranger: there are only about 13 neighbours and 193 others.")

    off = T["error"]["ablations"]["switched_off"]["mae"]
    who_ = [("all of them, as trained", "as trained", "free"), ("itself and all strangers", "attention: only itself and sensors far away", ""), ("itself and road neighbours", "attention: only itself and road neighbours", ""), ("only itself", "attention: only itself", "")]
    allowed = bars([(n, off[k][2], c, "") for n, k, c in who_], 4.6, unit=" mph", left=350)
    allow = figure(1000, allowed[1], "Whom it may hear", "; ".join(f"{n} {off[k][2]:.2f}" for n, k, _ in who_), allowed[0], f"The trained model with some of its ears closed, 60 minutes ahead. Closing it to its road neighbours costs little, closing it to the strangers costs a lot. For 15 minutes ahead it is the other way round: {off['attention: only itself and road neighbours'][0]:.2f} mph with neighbours only, {off['attention: only itself and sensors far away'][0]:.2f} with strangers only.")
    g = T["attention"]["gamma"]["value"]
    cost = plot((0, 1000), (0, 900), [("ST-Mamba", "a", [(207, 25), (500, 225), (1000, 819)])], [(207, "207"), (500, "500"), (1000, "1,000")], [(0, "0"), (400, "400"), (800, "800")], "detectors", "milliseconds", h=310, dots=True)
    return [("The question", p("Traffic on your road in half an hour is on other roads now. Which ones? Attention lets every detector ask all others, and learns whom to believe.") + example),
            ("In one formula", eq(r"a_{ij} = \softmax_j ( \frac{q_i \cdot k_j}{\sqrt{8}} + \gamma \log(A_{ij} + 0.0001) )", r"\text{heard}_i = \sum_j a_{ij} v_j", where=[("q_i", "what detector i asks for, 8 numbers made from its state"), ("k_j", "what detector j offers"), ("v_j", "what j tells if it is heard"), ("A_{ij}", "how close j is to i on the map"), (r"\gamma", f"how much the map counts: learned, from 1.00 down to {g:.2f}")])
             + p("Softmax turns any row of scores into shares that add up to 1, and makes large scores larger. Four such heads listen side by side, each for something else.") + snippet("model/st_mamba.py", "s = q @ k.transpose(-1, -2)", lines=3)
             + live("listen", "Four detectors: one that matches, one next door, two others", [("match", "match of the far one", 0, 6, 0.1, 2), ("road", "share of the one next door on the map, %", 0, 60, 1, 30), ("gamma", "how much the map counts", 0, 1, 0.01, 0.43)], [("far", "far, but matching"), ("near", "next door"), ("rest", "the other two")])),
            ("The map is advice", eq(r"A = 0.7 A_{\text{road}} + 0.3 A_{\text{now}}", where=[(r"A_{\text{road}}", "from distances along the road, never changes"), (r"A_{\text{now}}", "a second map, made anew from the traffic of each hour")]) + p("The map goes in as a logarithm, added to the match. Off the map is a handicap and not a ban, so strong evidence still gets through.") + snippet("model/st_mamba.py", "A = 0.7 * A + 0.3 * dyn", lines=2)),
            ("Whom it really hears", hears + shares + squares), ("What it is worth", allow + p("Trained without attention, the same model misses by 3.68 mph an hour ahead instead of 3.52, on the exam days. The gain grows with time: 0.10 mph at 15 minutes, 0.16 at 60. The next minutes are on your own road, the next hour is on others.")),
            ("What it costs", figure(1000, 310, "Twice the detectors, four times the work", "25 ms at 207 detectors, 225 at 500, 819 at 1,000.", cost[0], "One forecast in PyTorch on two threads. Everybody asks everybody, so the work grows with the square. An Indian city has about 4,000 links: far too many for this design as it is."))]


# ---- memory
def memory():
    s = text(20, 40, "readings", "t-h") + text(20, 168, "memory", "t-h")
    speeds = (67, 66, 52, 37, 34, 27)
    for i, v in enumerate(speeds):
        x = 150 + 140 * i
        s += f'<rect class="mk {"jam" if v < 35 else "soft"}" x="{x}" y="14" width="96" height="48" rx="8"/><rect class="ol" style="stroke-width:2.8" x="{x}" y="14" width="96" height="48" rx="8"/>' + text(x + 48, 45, f"{v} mph", "t-num", "middle")
        s += f'<circle class="mk acc" cx="{x + 48}" cy="162" r="32"/><circle class="ol" style="stroke-width:2.8" cx="{x + 48}" cy="162" r="32"/>' + text(x + 48, 169, f"h{chr(8321 + i)}", "t-num", "middle") + arrow([(x + 48, 66), (x + 48, 124)], "acc")
        if i < 5:
            s += arrow([(x + 84, 162), (x + 150, 162)], "dash")
    s += text(212, 102, "write", "t-sub") + text(258, 216, "fade", "t-sub", "middle") + arrow([(898, 200), (898, 252)]) + text(882, 246, "only the last one speaks", "t-sub", "end")
    tape = figure(1000, 262, "A memory that walks through the hour", "Each reading is written into a small memory, which fades a little before the next one.", s, "Each reading is written into the memory, and before the next one the memory fades a little. The model decides anew each time how much to fade and how much to write.")

    ch = T["memory"]["channels"]
    left = lambda c: c["left_after_an_hour"]
    keep = plot((0, 60), (0, 1.05), [(n, i, [(5 * k, left(c) ** (k / 12)) for k in range(13)]) for n, i, c in (("keeps", "a", ch[0]), ("the middle one", "d", ch[1]), ("forgets", "c", ch[2]))], [(0, "0"), (15, "15"), (30, "30"), (45, "45"), (60, "60")], [(0, "0"), (0.5, "50%"), (1, "100%")], "minutes later", "still there", h=330)
    fading = figure(1000, 330, "Three of its 64 memories", f"After an hour {pct(left(ch[0]), 1)}, {pct(left(ch[1]))} and {pct(left(ch[2]), 1)} are left.", keep[0], f"Average fading in the trained model: the slowest, the middle and the fastest of the 32 channels that say most. Nobody set these: one channel keeps the whole hour, one lets go of half in {ch[2]['half_life_minutes']:.0f} minutes.")

    hl = T["memory"]["half_life"]["all_minutes"]
    edges = [(0, 30, "under 30 min"), (30, 60, "30 to 60 min"), (60, 120, "1 to 2 hours"), (120, 360, "2 to 6 hours"), (360, 1e9, "longer")]
    count = [(t, sum(a <= v < b for v in hl)) for a, b, t in edges]
    hb = "".join(text(284, 40 + 44 * i, t, "", "end") + f'<rect class="mk bar" filter="url(#rough)" x="300" y="{18 + 44 * i}" width="{28 * c}" height="30" rx="4"/>' + text(312 + 28 * c, 40 + 44 * i, c, "t-num") for i, (t, c) in enumerate(count))
    halves = figure(1000, 245, "How long the channels remember", "; ".join(f"{t}: {c}" for t, c in count), hb, f"The time until half is forgotten, for each of the 64 channels. {sum(v > 60 for v in hl)} of them hold on for longer than the hour they are shown: they add up, the others react.")

    sens = {x["id"]: x["delta"] for x in ch[2]["sensors"]}
    dl = plot((-55, 0), (0, 0.3), [(n, i, list(zip(range(-55, 5, 5), sens[k]))) for n, i, k in (("steady free road", "b", 764424), ("slow, speeding up", "d", 769373), ("jam comes soon", "a", 717462), ("already in a jam", "c", 717504))], [(-55, "6:05"), (-30, "6:30"), (0, "7:00")], [(0, "0"), (0.1, "0.1"), (0.2, "0.2"), (0.3, "0.3")], "the hour it reads", "step size Δ", h=350, right=240)
    choose = figure(1000, 350, "The same channel on four roads", "The step size stays high on a steady free road and falls to almost nothing on the roads with a jam or before one.", dl[0], "The fastest channel, on four roads in the same hour. On a steady free road Δ stays large: old readings are replaced all the time. On the road in a jam, and on the one where a jam is about to start, Δ falls close to zero: hold on to what you have. This is what “selective” means. This is one channel in one hour.")

    wh = T["memory"]["delta_when"]["groups"]
    rs = T["memory"]["reading_share"]["layer2"]
    rb = "".join(f'<rect class="mk bar {"free" if i == 11 else ""}" filter="url(#rough)" x="{90 + 70 * i}" y="{230 - 900 * v:.0f}" width="56" height="{900 * v:.0f}" rx="3"/>' + text(118 + 70 * i, 222 - 900 * v, pct(v), "t-sub", "middle") + text(118 + 70 * i, 258, "now" if i == 11 else f"−{55 - 5 * i}", "t-sub", "middle") for i, v in enumerate(rs)) + '<path class="edge" style="stroke-width:2.6" d="M80 232 H936"/>' + text(505, 286, "minutes before the forecast", "t-sub", "middle")
    share = figure(1000, 296, "Which readings are still in the memory", "; ".join(f"{pct(v, 1)}" for v in rs), rb, f"What each reading adds to the final state, second layer. The last three make up {pct(sum(rs[-3:]))}, the first half hour {pct(sum(rs[:6]))}.")
    on = T["memory"]["only_newest_readings"]
    kn = plot((1, 12), (2.4, 3.8), [(f"{m} minutes ahead", i, [(k, r[j]) for k, r in zip(on["k"], on["mae"])]) for j, (m, i) in enumerate(((15, "d"), (30, "b"), (60, "a")))], [(1, "5 min"), (3, "15"), (6, "30"), (9, "45"), (12, "60 min")], [(2.5, "2.5"), (3, "3.0"), (3.5, "3.5")], "how much of the past it is shown", "miss, mph", h=340, right=240, dots=True)
    a, z = on["mae"][0][2], on["mae"][-1][2]
    enough = figure(1000, 340, "How much past it needs", f"One reading: {a:.2f} mph an hour ahead; all twelve: {z:.2f}.", kn[0], f"The older readings are marked as silent. With only the last reading the model misses by {a:.2f} mph an hour ahead, with three by {on['mae'][2][2]:.2f}, with all twelve by {z:.2f}.")
    return [("The idea", tape), ("In one formula", eq(r"h_t = e^{-\Delta_t a} h_{t-1} + \Delta_t B_t x_t", r"y_t = C_t \cdot h_t + D x_t", where=[("h_t", "the memory after reading t: 4 numbers for each of 32 channels"), (r"\Delta_t", "the step size, made from the reading, always above zero"), ("a", "how fast this memory fades: learned, always above zero"), ("B_t, C_t", "what to write and what to read out, made from the reading too"), ("D", "a direct way past the memory")])
             + p("If Δ is large, the exponential is close to 0: the past is gone and the new reading fills the memory. If Δ is small, the memory stays and the reading leaves hardly a trace.") + live("fade", "How fast a memory fades", [("delta", "step size Δ", 0.001, 0.5, 0.001, 0.02), ("a", "fading a", 0.2, 4, 0.1, 1.8)], [("once", "left after one reading"), ("hour", "left after the hour"), ("half", "until half is gone")])
             + snippet("model/mamba_block.py", "dt, Bm, Cm = self.x_proj(x)", lines=10)),
            ("Some keep, some forget", fading + halves), ("It chooses", choose + p(f"Over all channels and {wh[0]['count'] + wh[1]['count'] + wh[2]['count']:,} readings the effect is small: in the second layer the average step is {wh[0]['layer2']:.3f} when the speed is calm and {wh[1]['layer2']:.3f} when it falls by 10 mph or more within five minutes. So Δ is not a jam alarm. Each channel has found its own use for it.")), ("What is left at the end", share + enough),
            ("Why not something else", table(["Instead", "What is different", "Miss at 60 min"], [["GRU, the classic memory", "one gate for everything; here it also did not know which detector it reads", f"{miss('GRU'):.2f} mph"], ["Mamba without the roads", "the same memory, each detector on its own", f"{miss('Mamba, no road map'):.2f} mph"], ["ST-Mamba", "memory and roads", f"{miss('ST-Mamba'):.2f} mph"]], (2,)) + p("Attention over time would compare each reading with every other. The memory walks past each one once, so its work grows with the length of the past and not with its square. With 12 readings that hardly matters. With a day of 288 it would."))]


# ---- doubt
def doubt():
    half = math.log(5)
    lap = lambda b: [(x / 4, math.exp(-abs(x / 4 - 40) / b) / (2 * b)) for x in range(40, 281)]
    curves = plot((10, 70), (0, 0.18), [("sure, b = 3", "a", lap(3)), ("not sure, b = 9", "d", lap(9))], [(10, "10"), (25, "25"), (40, "40"), (55, "55"), (70, "70")], [], "speed in an hour, mph", "how likely", h=320)
    shape = figure(1000, 320, "Two forecasts of 40 mph", "A narrow and a wide peak at 40.", curves[0], "Both say 40 mph. One is sure, the other is not. For a driver with a train to catch, that is not the same forecast.")
    calm, wild = T["window"]["sensors"][3], T["window"]["sensors"][0]
    w = plot((0, 60), (0, 62), [(n, i, [(t, 2 * half * b) for t, b in zip(STEPS, s["b"])]) for n, i, s in (("where a jam comes", "c", wild), ("already in a jam", "b", T["window"]["sensors"][2]), ("steady free road", "a", calm))], [(0, "0"), (15, "15"), (30, "30"), (45, "45"), (60, "60")], [(0, "0"), (20, "20"), (40, "40"), (60, "60")], "minutes ahead", "width of the band, mph", h=340, right=240)
    ways = figure(1000, 340, "It knows where it does not know", "The band is wide where a jam is about to start and narrow on the steady road.", w[0], f"Width of the 80% band at the same moment on three roads. On the steady one it is {2 * half * calm['b'][-1]:.0f} mph after an hour. Where the jam is about to start it reaches {2 * half * max(wild['b']):.0f} mph after 20 minutes, just when the speed falls.")
    B = T["error"]["bands"]
    b1 = [("all roads and moments", 84.0, "free", ""), ("when it was really slow", 100 * B["before"]["real_speed_under_35"], "", ""), ("when a free road jammed", 43.8, "jam", "")]
    held = bars([(n, v, c, "") for n, v, c, _ in b1], 105, left=330, line=(80, "promised: 80%"))
    keep = figure(1000, held[1], "How often the truth was inside", "; ".join(f"{n} {v:.0f}%" for n, v, _, _ in b1), held[0], "The band should hold 80% of outcomes. Over all it holds a little more. When a free road jams within the hour it holds less than half: the model is most often wrong about its doubt when it matters most. The two lower bars pick cases by how they ended, so they show the weak spot and are no test of the 80%.")
    fix = table(["80% band, 60 minutes ahead", "Holds", "Average width"], [["as the model gives it", pct(B["before"]["coverage"][-1]), f"{B['before']['width_mph'][-1]:.1f} mph"], ["adjusted on earlier days", pct(B["after"]["coverage"][-1]), f"{B['after']['width_mph'][-1]:.1f} mph"]], (1, 2))
    return [("Two numbers, not one", shape), ("How it learns to doubt", p("The model gives a width b with each speed μ, and is trained to make what then happened likely.") + eq(r"L = \frac{| x - \mu |}{b} + \log b", where=[(r"| x - \mu | / b", "being wrong is dear if you claimed to be sure"), (r"\log b", "claiming to be unsure costs too")]) + live("laplace", "A forecast of 40 mph", [("b", "width b, mph", 0.5, 12, 0.5, 3), ("x", "what happened, mph", 10, 65, 1, 34)], [("low", "80% band from"), ("high", "to"), ("loss", "loss")]) + eq(r"\text{80%} \; \text{band} = \mu \pm b \ln 5 \approx \mu \pm " + f"{half:.2f} b") + snippet("utils/metrics.py", "def laplace_nll", lines=6)),
            ("Where it is unsure", ways), ("Is the band true?", keep), ("Making it true", p("Take days the model was not trained on, measure how many widths the truth was away each time, and stretch or shrink every band until 80% would have been inside.") + eq(r"s_i = \frac{| x_i - \mu_i |}{b_i}, \; k = \lceil (n + 1)(1 - \alpha) \rceil", r"\text{band} = \mu \pm s_{(k)} \cdot b", where=[("s_{(k)}", "the k-th smallest of the n past misses"), (r"\alpha", "0.2 for an 80% band")]) + snippet("utils/conformal.py", "rank = int(np.ceil(", lines=3) + fix
             + p(f"Set on the first six of the twelve choosing days, measured on the rest. The band gets narrower and holds what it promises on average. It does not help with new jams: there it holds {pct(B['after']['free_now_jammed_then'])}."))]


# ---- all the models
def models():
    ink = [("as now", "e", "as now"), ("GRU", "c", "GRU"), ("the usual speed", "d", "usual speed"), ("LightGBM", "b", "LightGBM"), ("ST-Mamba", "a", "ST-Mamba")]
    e = plot((13, 60), (2.4, 5.6), [(n, i, [(m, v[0]) for m, v in zip(EXAM[k]["minutes"], EXAM[k]["mae"])]) for k, i, n in ink], AHEAD, [(3, "3"), (4, "4"), (5, "5")], "minutes ahead", "miss, mph", h=390, dots=True)
    ahead = figure(1000, 390, "The further ahead, the harder", "; ".join(f"{k}: " + ", ".join(f"{v[0]:.2f}" for v in EXAM[k]["mae"]) for k, _, _ in ink), e[0], "Average miss on the 24 exam days, which no model had seen. “As now” is good for minutes and useless for an hour. The usual speed is never good and never gets worse. A trained model joins the two.")
    order = sorted(M["exam"], key=lambda r: r["mae"][2][0])
    X = lambda v: 260 + (v - 3) * 250
    dp = "".join(f'<path class="grid-l" d="M{X(v)} 14 V{40 * len(order) + 8}"/>' + text(X(v), 40 * len(order) + 34, f"{v} mph", "t-sub", "middle") for v in (3, 4, 5))
    for i, r in enumerate(order):
        v, lo, hi = r["mae"][2]
        me = r["name"] == "ST-Mamba"
        y = 30 + 40 * i
        dp += text(244, y + 6, r["name"], "t-num" if me else "", "end") + f'<path class="ln-{"a" if me else "e"}" d="M{X(lo):.0f} {y} H{X(hi):.0f}"/><circle class="dot-{"a" if me else "b"}" cx="{X(v):.0f}" cy="{y}" r="7"/>' + text(X(hi) + 14, y + 6, f"{v:.2f}", "t-num" if me else "t-sub")
    rank = figure(1000, 40 * len(order) + 46, "One hour ahead, on the exam days", "; ".join(f"{r['name']} {r['mae'][2][0]:.2f}" for r in order), dp, "Dot: average miss. Line: where the average would fall with other days like these, 95 times in 100. The lines overlap because all models find the same days hard. Compared day by day, ST-Mamba and LightGBM tie: 0.2% apart, and it could be anything from 2.0% worse to 1.1% better.")
    kinds = [["the usual speed", "nothing but the clock", "average of that weekday and hour"], ["linear", "own hour, neighbours, clock", "a straight line"], ["random forest, XGBoost, LightGBM", "own hour, neighbours, clock, usual speed", "many small decision trees"], ["GRU", "own hour", "a classic memory, the same for all detectors"], ["STID, MLP per sensor", "own hour, clock, who it is", "plain layers"], ["graph network", "own hour and road neighbours", "neighbours are averaged once, then plain layers"], ["Mamba, no road map", "own hour, who it is", "ST-Mamba without attention"], ["ST-Mamba", "everybody's hour", "attention over roads, memory over time"], ["average of three", "all of these", "ST-Mamba, its larger sister and XGBoost"]]
    hrs = plot((0, 23), (0, 10), [(n, i, list(enumerate(M["hours"][k]))) for k, i, n in (("persistence", "e", "as now"), ("usual", "d", "usual speed"), ("lightgbm", "b", "LightGBM"), ("st_mamba", "a", "ST-Mamba"))], [(0, "0:00"), (6, "6:00"), (12, "12:00"), (18, "18:00"), (23, "23:00")], [(0, "0"), (5, "5"), (10, "10")], "time of the forecast", "miss, mph", h=380)
    w8, l8, m18 = M["hours"]["st_mamba"][8], M["hours"]["lightgbm"][8], M["hours"]["st_mamba"][18]
    clock = figure(1000, 380, "When it goes wrong", "Error by hour of the day for four models.", hrs[0], f"One hour ahead, exam days. At night all are close. The evening is hardest, with {m18:.1f} mph at 18:00. At 8:00 LightGBM is clearly better than ST-Mamba, {l8:.1f} against {w8:.1f}; around noon and in the evening ST-Mamba is slightly ahead.")
    st, nj = M["states"], M["new_jam"]
    states = table(["Road now", "As now", "Usual speed", "LightGBM", "ST-Mamba"], [[n, *(f"{'<strong>' if st[k][i] == min(st[q][i] for q in ('persistence', 'usual', 'lightgbm', 'st_mamba')) else ''}{st[k][i]:.1f}{'</strong>' if st[k][i] == min(st[q][i] for q in ('persistence', 'usual', 'lightgbm', 'st_mamba')) else ''}" for k in ("persistence", "usual", "lightgbm", "st_mamba"))] for i, n in enumerate(("under 35 mph", "35 to 50 mph", "over 50 mph"))] + [["over 50, but jammed an hour later", f"{nj['persistence'][0]:.1f}", f"<strong>{nj['usual'][0]:.1f}</strong>", f"{nj['lightgbm'][0]:.1f}", f"{nj['st_mamba'][0]:.1f}"]], (1, 2, 3, 4))
    J = M["jam"]["models"]
    thin = lambda f, t: [(0, 0), *[(a, b) for a, b in list(zip(f, t))[::4]], (1, 1)]
    roc = lambda new: [(f"{n}, {J[k]['new_auc' if new else 'auc']:.2f}", i, thin(*((J[k]["new_curve"]["fpr"], J[k]["new_curve"]["tpr"]) if new else (J[k]["fpr"], J[k]["tpr"])))) for k, i, n in (("lgbm_jam", "c", "trained as an alarm"), ("usual", "d", "usual speed"), ("st_mamba", "a", "ST-Mamba"), ("persistence", "e", "as now"))]
    ticks = [(0, "0"), (0.5, "50%"), (1, "100%")]
    alarm = lambda new, cap, title: figure(1000, 420, title, "; ".join(n for n, _, _ in roc(new)), plot((0, 1), (0, 1), [(n, i, q[:-1]) if False else (n, i, q) for n, i, q in roc(new)], ticks, ticks, "false alarms, of all roads that stayed free", "jams it saw coming", h=420, right=330)[0], cap)
    nice = {"graph_wavenet": "Graph WaveNet", "st_mamba": "ST-Mamba", "staeformer": "STAEformer", "mamba_emb": "ST-Mamba, larger", "hist_boosting": "histogram boosting", "catboost": "CatBoost", "xgboost": "XGBoost", "lightgbm": "LightGBM", "lgbm_memory": "LightGBM with memory", "lgbm_routing": "LightGBM for routing", "graph_risk": "graph network, alarm", "graph_net": "graph network", "dcrnn": "DCRNN", "stid": "STID"}
    rh = [r for r in M["rehearsal"] if r["name"] in nice]
    rb = "".join(text(300, 36 + 36 * i, nice[r["name"]], "t-num" if r["name"] == "st_mamba" else "", "end") + f'<circle class="dot-{"a" if r["name"] == "st_mamba" else "b"}" cx="{330 + (r["mae"][0] - 3.1) * 1500:.0f}" cy="{30 + 36 * i}" r="7"/><path class="grid-l" d="M330 {30 + 36 * i} H{318 + (r["mae"][0] - 3.1) * 1500:.0f}"/>' + text(346 + (r["mae"][0] - 3.1) * 1500, 36 + 36 * i, f"{r['mae'][0]:.2f}", "t-sub") for i, r in enumerate(rh))
    papers = figure(1000, 36 * len(rh) + 14, "Against models from research papers", "; ".join(f"{nice[r['name']]} {r['mae'][0]:.2f}" for r in rh), rb, "One hour ahead, on the twelve choosing days; the best 14 of 30. The scale starts at 3.1 mph to show the small gaps. We rebuilt the paper models from their description. Graph WaveNet came first here, but it was added after the exam was locked, so it never sat it.")
    ind = [("average of the models", 2.555, "free"), ("LightGBM", 2.562, ""), ("Mamba, neighbours averaged", 2.581, ""), ("usual speed", 2.739, "mute"), ("Mamba on its own", 2.820, ""), ("as now", 3.539, "mute")]
    ib = "".join(text(320, 40 + 46 * i, n, "", "end") + f'<rect class="mk bar {c}" filter="url(#rough)" x="336" y="{18 + 46 * i}" width="{v * 145:.0f}" height="30" rx="4"/>' + text(348 + v * 145, 40 + 46 * i, f"{v:.2f} km/h", "t-num") for i, (n, v, c) in enumerate(ind))
    india = figure(1000, 46 * len(ind) + 20, "The same race on Indian buses", "; ".join(f"{n} {v}" for n, v, _ in ind), ib, "One hour ahead, 119 test hours in five cities, with only days to learn from. LightGBM is 6.5% better than the usual speed, and that gap is real (3.9 to 9.6%). The best three are too close to call. With so little data a Mamba on its own is worse than the usual speed.")
    return [("Further ahead", ahead), ("Everybody on one line", rank + p(f"ST-Mamba is one of the best single models and not the best thing to run: averaging three different models gives {miss('average of three'):.2f} mph instead of {miss('ST-Mamba'):.2f}, because they are wrong at different times.")), ("Who sees what", table(["Model", "What it sees", "What it is"], kinds)),
            ("When it goes wrong", clock + p("Average miss in mph one hour ahead, by what the road is doing now.") + states + p("New jams are the hard part. If a free road jams within the hour, everybody is off by about 20 mph or more, and the plain usual speed is the least wrong: it knows when the rush begins.")),
            ("Seeing a jam coming", p("Will this road be under 35 mph in an hour? Every model can be more or less careful, and each choice is a point on its curve. Up and to the left is better; the number is the area under the curve, and 0.50 is a coin.") + alarm(False, "All roads. ST-Mamba is no better than the usual speed here. A model trained for exactly this question beats them both.", "Will it be jammed in an hour?") + alarm(True, "Only roads that are free now: can it see a new jam? Here the gaps open. If you want an alarm, train an alarm and not a better speed.", "Will a free road jam?")),
            ("Models from research", papers), ("On Indian streets", india)]
