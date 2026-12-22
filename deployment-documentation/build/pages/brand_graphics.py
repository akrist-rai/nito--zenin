import json
from pathlib import Path

from lib.dia import Dia, dotci, hbar
from lib.ui import callout, chip, code_block, figure, icon, metrics, table

PAGE = dict(slug="brand-graphics", title="Graphics", lede=(
    "Three visual languages, each with a job. <strong>Halftone</strong> is the atmosphere: a dithered street map for grounds and heroes. "
    "<strong>Hand-drawn diagrams</strong> are the explanation: marker-filled objects with pictograms, drawn arrows and handwritten labels. "
    "<strong>Line icons</strong> are the interface: 31 two-pixel symbols on a 24 grid."),
    tags=[chip("built", "halftone generator"), chip("built", "diagram kit"), chip("built", "31 icons")])

NAMES = json.loads((Path(__file__).resolve().parents[1] / "icon_names.json").read_text())


def kit():
    d = Dia(1000, 470, "Diagram kit", "The objects, arrows, badges and zones used in every figure.")
    d.text(10, 24, "OBJECTS", "t-cap")
    kinds = [("plain", "plain", "road, step, class"), ("soft", "soft", "input, data, context"), ("acc", "acc", "the thing being explained"), ("dk", "dk", "edge, API, server"), ("jam", "jam", "problem or load"), ("free", "free", "good outcome")]
    for i, (k, t, s) in enumerate(kinds):
        d.obj(95 + i * 162, 98, ["route", "database", "split", "server", "signal", "check"][i], t, [s], k, r=30, room=150)
    d.text(10, 214, "ARROWS", "t-cap")
    d.arrow([(30, 262), (210, 262)], "acc", label="a flow", lpos=(120, 248))
    d.arrow([(260, 262), (440, 262)], "jam", label="a warning", lpos=(350, 248))
    d.arrow([(490, 262), (670, 262)], "dash", label="feeds back", lpos=(580, 248))
    d.arrow([(720, 262), (900, 262)], "free", label="a good path", lpos=(810, 248))
    d.text(10, 316, "BADGES AND ZONES", "t-cap")
    d.badge(40, 358, 1)
    d.badge(84, 358, 2)
    d.text(112, 364, "numbered steps", "t-sub")
    d.zone(300, 330, 330, 120, "A ZONE GROUPS A LAYER")
    d.obj(380, 400, "pin", "", [], "plain", r=22)
    d.obj(470, 400, "graph", "", [], "acc", r=22)
    d.obj(560, 400, "api", "", [], "dk", r=22)
    d.text(680, 364, "Rules", "t-h")
    for i, t in enumerate(["wobbly ink, never a straight edge", "one pictogram per object", "marker fill offset down-right", "handwriting for every label"]):
        d.text(680, 392 + i * 22, t, "t-sub")
    return d.svg()


def sample_charts():
    a = hbar([("coordinated", 5936, "acc"), ("split + wait", 5936, ""), ("logit riders", 5986, "mute"), ("fastest (herd)", 6478, "jam")], maxv=7000, w=680, label_w=170, bar_h=24, gap=12, title="Sample bars", fmt=lambda v: f"{int(v):,}")
    b = dotci([("5 s", 5.22, 5.12, 5.33), ("30 s", 0.18, 0.13, 0.23, "acc")], w=680, label_w=120, lo=-0.5, hi=6, unit="%", title="Sample intervals")
    return a, b


def body():
    a, b = sample_charts()
    icons = "".join(f'<div>{icon(n, "")}<span>{n}</span></div>' for n in NAMES)
    button_row = '<p><a class="btn solid" href="#">Primary</a> &nbsp; <a class="btn" href="#" style="background:var(--nz-ink);border-color:var(--nz-ink)">Secondary</a></p>'
    sample_code = code_block("def score(path):\n    excess = marginal = eta = 0\n    for key in path:\n        road, added = links[key], loads[key]", "python", "controllers/coordination.py · L66-69", numbers=False)
    return f"""
<h2>Halftone</h2>
<p>A procedural street network (random grid, a few diagonals, wavy offsets) multiplied by blobs of &quot;congestion&quot; and thresholded against an 8 × 8 Bayer matrix. Two colors, no gradients, no anti-aliasing: it reads as printed halftone and stays cheap (one small canvas, redrawn on resize).</p>
<div class="grid c3">
<div class="dither"><canvas data-halftone='{{"seed":12,"scale":3,"blobs":5,"boost":1.05}}'></canvas></div>
<div class="dither" style="background:var(--nz-midnight)"><canvas data-halftone='{{"seed":31,"scale":3,"blobs":4,"boost":1.1,"base":[26,26,255],"hot":[127,127,255]}}'></canvas></div>
<div class="dither" style="background:var(--nz-mist)"><canvas data-halftone='{{"seed":5,"scale":4,"blobs":3,"boost":1.0,"base":[17,0,255],"hot":[10,10,122]}}'></canvas></div>
</div>
{table(["Parameter", "Range", "Effect"],
 [["<code>seed</code>", "any integer", "layout of streets and blobs; same seed, same picture"], ["<code>scale</code>", "2–5", "pixel size; 3 for heroes, 4 for small panels"],
  ["<code>blobs</code>", "2–6", "how many congestion hot spots brighten the streets"], ["<code>boost</code>", "0.9–1.2", "overall density; keep text zones under 1.0 or use a mask gradient"],
  ["<code>base</code>, <code>hot</code>", "RGB", "street color and hot-spot color; stay within the palette"]],
 caption="NZ_halftone(canvas, options) in assets/site.js, or put options in a data-halftone attribute")}
<p><strong>Rules.</strong> Halftone is for grounds only: heroes, footers and covers. It never sits behind running text without a gradient mask or a solid panel, and it never appears inside a diagram.</p>

<h2>Hand-drawn diagrams</h2>
<p>Every figure in the documentation follows one style: marker-filled objects, a thick wobbly ink outline with a second thinner pass, a pictogram inside, open hand-drawn arrowheads, and handwritten labels. No plain rectangles.</p>
{figure(kit(), "The complete kit. The generator (<code>build/lib/dia.py</code>) applies a seeded wobble and an SVG displacement filter, so the same source always draws the same figure.", "FIG 13.1")}
{table(["Kind", "Fill", "Use for"],
 [["<code>plain</code>", "grey marker", "ordinary steps, classes, roads"], ["<code>soft</code>", "pale grey", "inputs, data stores, context"], ["<code>acc</code>", "blue marker", "the thing the figure is about; at most one or two per figure"],
  ["<code>dk</code>", "solid ink, white pictogram", "edges of the system: servers, APIs, public interfaces"], ["<code>jam</code> · <code>free</code>", "red · green marker", "problems and good outcomes, as in the herd comparison"], ["zone", "dotted outline", "group a layer or a lane; carries a small-caps label"]])}
<h3>Charts</h3>
<p>Charts use the same hand: bars are marker blocks with a wobbly outline, intervals are drawn whiskers, lines are ink strokes. The color rules from the palette page still hold: blue for the subject, grey for baselines, red only for the failure case.</p>
{figure(a, "Horizontal bars: label on the left in handwriting, value at the bar end in bold handwriting, zero baseline always shown.", "FIG 13.2")}
{figure(b, "Point and interval: a dot with a whisker, a dashed zero line, the assumed value in blue.", "FIG 13.3")}
<div class="spec"><b>Chart rules</b><div class="sample"><ol style="margin:0;padding-left:18px"><li>Bars start at zero. Lines may start elsewhere but say so on the axis.</li><li>Direct labels over legends: write the series name at the end of its line.</li><li>One accent per chart. Baselines grey; the failure case red.</li><li>State the unit and the denominator in the caption, plus the number of runs.</li><li>Never encode meaning in color alone: values are printed.</li></ol></div></div>

<h2>Icons</h2>
<p>Thirty-one line icons on a 24-unit grid, 2 px stroke, round caps and joins, <code>currentColor</code>. They live in a single sprite (<code>assets/brand/icons.svg</code>) as <code>&lt;symbol id="i-name"&gt;</code> and as single files in <code>assets/brand/icons/</code>.</p>
<div class="icons">{icons}</div>
{table(["Rule", "Value"],
 [["Size", "18 / 24 / 30 px; never below 16"], ["Color", "<code>currentColor</code>: Junction on paper, white on midnight, ink in dense tables"], ["Use", "<code>&lt;svg&gt;&lt;use href=&quot;#i-route&quot;/&gt;&lt;/svg&gt;</code>"], ["New icons", "24 grid, 2 px stroke, 2 px padding, no fills except the dot"]])}

<h2>Layout</h2>
<div class="spec"><b>Shell</b><div class="sample">292 px midnight sidebar (halftone dot texture) · sticky top bar · reading column max 900 px · 232 px on-this-page rail at 1240 px and wider.</div></div>
<div class="spec"><b>Spacing</b><div class="sample">Base unit 8 px (<code>--nz-space</code>). Section gap 64 px above H2, 40 px above H3, 36 px around figures.</div></div>
<div class="spec"><b>Radius</b><div class="sample">4 px for controls and chips (<code>--nz-radius</code>), 14 px for app tiles (<code>--nz-radius-lg</code>), 2 px for buttons. Diagram objects use their own hand-drawn outline.</div></div>
<div class="spec"><b>Borders</b><div class="sample">1 px <code>#d3d3ec</code> on paper; 2 px ink rules under page heads and above metric strips; dotted leaders in the sidebar.</div></div>
<div class="spec"><b>Section chips</b><div class="sample">White-on-ink uppercase Oswald labels in the navigation, from the portal-style reference. They name the group (Understand, Engines, Operate, Apply, Brand, Resources).</div></div>

<h2>Components</h2>
{metrics([("2.816", "mph", "a key number: Oswald 300 in Junction, label in Roboto, an evidence chip beneath", "measured"), ("9.09", "%", "metrics sit in a four-up strip under a 2 px ink rule", "simulated")], dark_first=True)}
{callout("Callout", "<p>Callouts use a 4 px left rule and a tinted ground: note (blue), warning (amber), contract (amber).</p>", "note")}
<p>{chip("measured")} {chip("simulated")} {chip("assumed")} {chip("unproven")} {chip("not-built")} {chip("built")}</p>
{button_row}
{sample_code}
<p>Code blocks always show the file path and line range in the header, a language label, a copy button, and line numbers. Technical snippets are always followed by an <em>impact</em> panel.</p>

<h2>Motion</h2>
<p>Motion is minimal and functional: 120–200 ms transitions on hover and focus, a 2 px lift on cards and buttons, and a sidebar slide on mobile. There is no entrance animation. Under <code>prefers-reduced-motion: reduce</code> all animation and transition is turned off.</p>
{callout("Imagery that is out of bounds", "<p>No stock photography, no 3D renders, no gradients as decoration, no emoji in the interface, and no map tiles in marketing graphics: the halftone street network replaces them.</p>", "warn")}
"""
