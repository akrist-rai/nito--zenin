from lib.dia import Dia
from lib.ui import callout, card, chip, figure, grid, table

PAGE = dict(slug="brand", title="Identity", lede=(
    "The Nito Zenin identity is a single idea drawn three ways: an <strong>N built as a network</strong>. Four nodes at the corners, "
    "three edges for the strokes of the letter, and one hollow ring on the diagonal: the junction, the place where routes meet and "
    "someone has to decide. This page is the logo specification; color, type, graphics and voice follow."),
    tags=[chip("built", "symbol · lockups · tiles"), chip("built", "SVG, outlined type"), chip("built", "tokens in CSS and JSON")])

B = "assets/brand/"


def anatomy():
    d = Dia(1000, 440, "Logo anatomy", "The N symbol with its parts labelled: four nodes, three edges, one hollow junction ring.")
    d.raw(f'<image href="{B}symbol-blue.svg" x="340" y="30" width="320" height="320"/>')
    # symbol grid is 64; scale 5, origin (340,30)
    S = lambda x, y: (340 + x * 5, 30 + y * 5)
    nx, ny = S(11, 11)
    d.text(110, 70, "NODE", "t-cap")
    d.text(110, 94, "an origin or a destination", "t-sub")
    d.arrow([(250, 80), (nx - 24, ny - 4)], "")
    jx, jy = S(32, 32)
    d.text(780, 150, "JUNCTION", "t-cap")
    d.text(780, 174, "hollow ring: where routes are", "t-sub")
    d.text(780, 194, "priced and the batch is split", "t-sub")
    d.arrow([(770, 190), (jx + 40, jy + 6)], "jam")
    ex, ey = S(11, 38)
    d.text(60, 280, "EDGE", "t-cap")
    d.text(60, 304, "a road or a route;", "t-sub")
    d.text(60, 324, "three strokes make the N", "t-sub")
    d.arrow([(210, 290), (ex - 14, ey)], "")
    gx, gy = S(53, 53)
    d.text(720, 390, "GAP", "t-cap")
    d.text(720, 414, "the diagonal stops short of the nodes", "t-sub")
    d.arrow([(712, 400), (gx + 22, gy - 6)], "acc")
    return d.svg()


def logobox(src, cls, cap, h=None, w=None):
    st = f' style="{"height:" + str(h) + "px;" if h else ""}{"width:" + str(w) + "px;" if w else ""}"' if (h or w) else ""
    return f'<div class="logobox {cls}"><img src="{B}{src}" alt=""{st}><span class="cap">{cap}</span></div>'


def body():
    return f"""
<h2>The idea</h2>
<p>Routing is usually drawn as a line from A to B. The problem this project solves lives where lines cross. The symbol therefore draws the <em>network</em> and spends its one hollow shape on the <em>junction</em>. A solid node is a place; the ring is a decision.</p>
{figure(anatomy(), "Construction on a 64-unit grid: node radius 7, stroke 6, junction ring radius 6.2 at the center, a 9.2-unit gap between the diagonal and the corner nodes.", "FIG 12.1")}
{grid(3,
 card("Four nodes", "<p>Corner nodes anchor the N and read as endpoints: origins and destinations.</p>", "Nodes", "dot-grid"),
 card("Three edges", "<p>The two verticals and the diagonal are the strokes of the letter and also the three links in a minimal network.</p>", "Edges", "route"),
 card("One ring", "<p>The only hollow shape, and the only one off the letter's skeleton. Never fill it and never add a second one.</p>", "Junction", "junction"))}

<h2>Primary lockups</h2>
<div class="grid c2">
{logobox("lockup-horizontal-blue.svg", "", "horizontal · blue on paper", h=72)}
{logobox("lockup-horizontal-white.svg", "blue", "horizontal · white on junction blue", h=72)}
{logobox("lockup-stacked-ink.svg", "mist", "stacked · ink on mist", h=130)}
{logobox("lockup-stacked-white.svg", "mid", "stacked · white on midnight", h=130)}
</div>
<p>Use the <strong>horizontal</strong> lockup wherever there is width (headers, README, slide footers). Use the <strong>stacked</strong> lockup for square or tall spaces (covers, posters, social avatars). Use the <strong>symbol alone</strong> when the name is already present or space is below 120 px wide.</p>

<h2>Symbol and tile</h2>
<div class="grid c3">
{logobox("symbol-blue.svg", "", "symbol · blue", h=120)}
{logobox("symbol-white.svg", "blue", "symbol · white", h=120)}
{logobox("tile-midnight.svg", "mist", "app tile · midnight", h=120)}
</div>
<p>The <em>app tile</em> places the symbol on a rounded square for icons, avatars and favicons. The <em>small symbol</em> (<code>symbol-small.svg</code>) has an 8-unit stroke and is the only version to use below 32 px.</p>

<h2>Clear space and minimum size</h2>
<div class="spec"><b>Clear space</b><div class="sample">Keep free space of at least one node diameter (14 units on the 64 grid, about 22% of the symbol's height) on every side of any lockup. Nothing else, including other logos, text or image edges, enters that zone.</div></div>
<div class="spec"><b>Minimum size</b><div class="sample">Symbol 16 px (use <code>symbol-small.svg</code> under 32 px) · horizontal lockup 120 px wide · stacked lockup 80 px wide · print: symbol 6 mm, lockup 30 mm.</div></div>
<div class="spec"><b>Placement</b><div class="sample">Top-left in headers; centered on covers. Do not rotate the symbol; do not place it on a halftone area unless the area is covered by a solid ground.</div></div>

<h2>Colorways</h2>
{table(["Ground", "Use", "Files"],
 [["Paper <code>#FFFFFF</code> or Chalk <code>#F6F6FB</code>", "blue lockup (default) or ink for monochrome print", "<code>lockup-horizontal-blue.svg</code> · <code>-ink.svg</code>"],
  ["Mist <code>#ECECFF</code>", "ink or blue", "<code>lockup-stacked-ink.svg</code>"],
  ["Junction <code>#1100FF</code> or Deep Grid <code>#0A0A7A</code>", "white", "<code>lockup-horizontal-white.svg</code>"],
  ["Midnight <code>#05052B</code>", "white (or blue tile)", "<code>lockup-stacked-white.svg</code> · <code>tile-blue.svg</code>"],
  ["Photography or busy graphics", "place on a solid blue or white panel first", "—"]])}

<h2>Misuse</h2>
<div class="dd">
<figure class="no"><div class="stage"><img src="{B}symbol-blue.svg" alt="" style="height:80px;transform:scaleX(1.6)"></div><figcaption><b>NO</b>Stretching</figcaption></figure>
<figure class="no"><div class="stage"><img src="{B}symbol-blue.svg" alt="" style="height:80px;transform:rotate(22deg)"></div><figcaption><b>NO</b>Rotating</figcaption></figure>
<figure class="no"><div class="stage"><img src="{B}symbol-blue.svg" alt="" style="height:80px;filter:hue-rotate(110deg)"></div><figcaption><b>NO</b>Off-palette color</figcaption></figure>
<figure class="no"><div class="stage"><img src="{B}symbol-blue.svg" alt="" style="height:80px;filter:drop-shadow(6px 6px 0 #E8280F)"></div><figcaption><b>NO</b>Shadows or effects</figcaption></figure>
<figure class="no"><div class="stage" style="background:#7F7FFF"><img src="{B}symbol-blue.svg" alt="" style="height:80px"></div><figcaption><b>NO</b>Low contrast ground</figcaption></figure>
<figure class="yes"><div class="stage"><img src="{B}symbol-blue.svg" alt="" style="height:80px"></div><figcaption><b>YES</b>As supplied</figcaption></figure>
</div>
<p>Also: do not redraw the N from a font, do not fill the ring, do not add a second ring, do not outline the lockup, and do not set the wordmark in a different typeface. The lockups use outlined Oswald Medium; the SVGs contain no live text.</p>

<h2>Name and tagline</h2>
{table(["Element", "Rule"],
 [["Product name", "<strong>Nito Zenin</strong>: two words, both capitalized, never abbreviated to “NZ” in prose (NZ is fine in CSS and token prefixes)"],
  ["Tagline", "<strong>Route as one.</strong> Sentence case, with a full stop; use it once per surface, never inside the lockup"],
  ["Descriptor", "“Coordinated routing and traffic forecasting.” Use it under the name on covers and in package descriptions"],
  ["Token prefix", "<code>--nz-*</code> in CSS, <code>nz-</code> in class names"]])}
{callout("About the name", "<p>The project does not record a meaning for the name, so this guide does not give one. Keep it that way in copy: describe what the product does, not what the name might mean.</p>", "note")}

<h2>Downloads</h2>
{table(["Asset", "Files", "Notes"],
 [["Symbol", "<a href='assets/brand/symbol-blue.svg'>blue</a> · <a href='assets/brand/symbol-ink.svg'>ink</a> · <a href='assets/brand/symbol-white.svg'>white</a> · <a href='assets/brand/symbol-small.svg'>small</a>", "64 × 64 viewBox, stroke-based, no fonts"],
  ["Horizontal lockup", "<a href='assets/brand/lockup-horizontal-blue.svg'>blue</a> · <a href='assets/brand/lockup-horizontal-ink.svg'>ink</a> · <a href='assets/brand/lockup-horizontal-white.svg'>white</a>", "outlined Oswald Medium"],
  ["Stacked lockup", "<a href='assets/brand/lockup-stacked-blue.svg'>blue</a> · <a href='assets/brand/lockup-stacked-ink.svg'>ink</a> · <a href='assets/brand/lockup-stacked-white.svg'>white</a>", ""],
  ["Wordmark", "<a href='assets/brand/wordmark-blue.svg'>blue</a> · <a href='assets/brand/wordmark-ink.svg'>ink</a> · <a href='assets/brand/wordmark-white.svg'>white</a>", "name only; use when the symbol is adjacent"],
  ["App tile", "<a href='assets/brand/tile-blue.svg'>blue</a> · <a href='assets/brand/tile-midnight.svg'>midnight</a> · <a href='assets/brand/tile-white.svg'>white</a>", "icons and avatars"],
  ["Favicon", "<a href='favicon.svg'>favicon.svg</a>", "SVG favicon"],
  ["Icons", "<a href='assets/brand/icons.svg'>sprite</a> · <a href='assets/brand/icons/'>31 single SVGs</a>", "see Graphics"],
  ["Tokens", "<a href='assets/brand/tokens.css'>tokens.css</a> · <a href='assets/brand/tokens.json'>tokens.json</a>", "colors, fonts, spacing"]])}
"""
