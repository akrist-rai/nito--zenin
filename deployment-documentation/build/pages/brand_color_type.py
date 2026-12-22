from lib.ui import callout, chip, snip, table

PAGE = dict(slug="brand-color-type", title="Color and type", lede=(
    "One saturated blue carries the identity. Everything else is navy, near-white or a traffic-light semantic color that always means "
    "the same thing. Type is condensed and uppercase for structure, a clean sans for reading, a monospace for anything technical, and "
    "a handwriting face reserved for diagrams."),
    tags=[chip("built", "12 color tokens"), chip("built", "4 type roles"), chip("measured", "WCAG ratios computed at build time")])

PALETTE = [
    ("Junction Blue", "#1100FF", "junction", "Primary. Links, marks, key numbers, primary buttons.", "#fff"),
    ("Deep Grid", "#0A0A7A", "deep-grid", "Large dark surfaces, footers, hero grounds.", "#fff"),
    ("Midnight", "#05052B", "midnight", "Sidebar, code-adjacent dark UI, darkest ground.", "#fff"),
    ("Halftone", "#7F7FFF", "halftone", "Dither and halftone highlights, secondary series.", "#05052B"),
    ("Mist", "#ECECFF", "mist", "Tinted panels, hover washes, inline code ground.", "#0C0C24"),
    ("Paper", "#FFFFFF", "paper", "Reading surface.", "#0C0C24"),
    ("Chalk", "#F6F6FB", "chalk", "Quiet panels on paper.", "#0C0C24"),
    ("Ink", "#0C0C24", "ink", "Body text on paper.", "#fff"),
    ("Slate", "#565A7C", "slate", "Secondary text, captions, axes.", "#fff"),
]
SEMANTIC = [
    ("Free-flow", "#00A86B", "free-flow", "Free-flowing, passing, better.", "#fff"),
    ("Slow", "#E89B00", "slow", "Slowing, assumed, caution.", "#0C0C24"),
    ("Jam", "#E8280F", "jam", "Congested, herding baseline, worse.", "#fff"),
]


def lum(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def ratio(a, b):
    la, lb = lum(a), lum(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def mix(h, t):
    r, g, b = rgb(h)
    return "#%02X%02X%02X" % tuple(round(c + (255 - c) * t) for c in (r, g, b))


def sw(name, hexv, tok, role, fg):
    r, g, b = rgb(hexv)
    return (f'<div class="sw"><div class="chipc" style="background:{hexv};color:{fg}{";border-bottom:1px solid #cfcfe8" if hexv in ("#FFFFFF", "#F6F6FB", "#ECECFF") else ""}"><span>{name.split()[0]}</span><span style="font:400 11px var(--nz-font-mono)">{hexv}</span></div>'
            f'<div class="info"><b>{name}</b>RGB {r} {g} {b}<i>--nz-{tok}</i><i>{role}</i></div></div>')


def badge(v):
    k = "aaa" if v >= 7 else ("aa" if v >= 4.5 else "fail")
    lab = "AAA" if v >= 7 else ("AA" if v >= 4.5 else ("AA large" if v >= 3 else "fail"))
    if v < 4.5 and v >= 3:
        k = "aa"
    return f'<span class="ratio {k}">{v:.1f} · {lab}</span>'


def contrast_table():
    fg = [("Junction", "#1100FF"), ("Ink", "#0C0C24"), ("Slate", "#565A7C"), ("Halftone", "#7F7FFF"), ("Jam", "#E8280F"), ("Slow", "#E89B00"), ("Free-flow", "#00A86B"), ("White", "#FFFFFF")]
    bg = [("Paper", "#FFFFFF"), ("Chalk", "#F6F6FB"), ("Mist", "#ECECFF"), ("Junction", "#1100FF"), ("Midnight", "#05052B")]
    rows = []
    for n, f in fg:
        rows.append([f"<strong>{n}</strong>"] + [("—" if f.lower() == b.lower() else badge(ratio(f, b))) for _, b in bg])
    return table(["Text color"] + [f"on {n}" for n, _ in bg], rows)


def tints():
    out = ['<div class="swatches tints">']
    for name, h in (("Junction", "#1100FF"), ("Halftone", "#7F7FFF")):
        for t in (0, .2, .4, .6, .8, .92):
            c = mix(h, t)
            fg = "#fff" if ratio(c, "#FFFFFF") > 3 else "#0C0C24"
            out.append(f'<div class="sw" style="min-height:90px"><div class="chipc" style="background:{c};color:{fg};min-height:64px;font:400 11px var(--nz-font-mono)">{int(t * 100)}%</div><div class="info" style="padding:6px 10px"><b style="font-size:13px">{name}</b>{c}</div></div>')
    out.append("</div>")
    return "".join(out)


def body():
    pal = '<div class="swatches">' + "".join(sw(*p) for p in PALETTE) + "</div>"
    sem = '<div class="swatches">' + "".join(sw(*p) for p in SEMANTIC) + "</div>"
    return f"""
<h2>Palette</h2>
<p>Nine core colors. Blue is the only chromatic accent in the interface; the others are neutrals that lean blue, so the page never goes grey-brown next to the primary.</p>
{pal}
<div class="spec"><b>Proportion</b><div class="sample">About 70% paper and chalk, 20% ink and slate type, 8% blue, 2% everything else. On dark surfaces: midnight and deep grid ground, white type, blue and halftone as accents.</div></div>
<div class="spec"><b>Tints</b><div class="sample">Do not invent new blues. For a lighter blue use a tint of Junction or Halftone (below) or Mist.</div></div>
{tints()}

<h2>Semantic colors</h2>
<p>Three traffic-light colors carry meaning in charts, chips and callouts. They are never decorative: green is better, amber is caution or assumed, red is worse.</p>
{sem}
{table(["Evidence chip", "Style", "Means"],
 [[chip("measured"), "solid Junction fill, white text", "recorded on real data or hardware"], [chip("simulated"), "Junction outline, transparent", "result of a model this repository defines"],
  [chip("assumed"), "amber fill, ink text", "depends on a constant nobody has measured"], [chip("unproven"), "red outline", "claimed in design, not yet shown"],
  [chip("not-built"), "dashed grey", "specified but absent"], [chip("built"), "ink fill, white text", "code exists and is tested"]],
 caption="Evidence vocabulary. These six chips appear throughout the documentation.")}

<h2>Contrast</h2>
<p>Ratios are computed from the hex values above (WCAG 2.x relative luminance), not estimated. Body text needs 4.5 (AA); large text 3. Anything marked <em>fail</em> must not carry text.</p>
{contrast_table()}
{callout("Practical rules from the table", "<p>Ink and Junction pass AAA on paper, chalk and mist. Slate is for secondary text only on paper or chalk. <strong>Never set text in Halftone, Slow or Free-flow on white</strong>; use them as fills, with ink text on top where a label is needed. White on Junction is AAA.</p>", "note")}

<h2>Typography</h2>
<div class="spec"><b>Display</b><div class="sample"><span style="font:300 44px/1.05 var(--nz-font-display);letter-spacing:.02em;text-transform:uppercase">Route as one</span><small>Oswald 300 / 400 / 500 · condensed · uppercase for page and section titles, wide tracking on small caps</small></div></div>
<div class="spec"><b>Text</b><div class="sample"><span style="font:400 18px/1.6 var(--nz-font-text)">Coordinated routing splits a batch of trips over the routes so that shared links do not jam. Everything on the page you are reading is set in this face.</span><small>Roboto 400, 400 italic, 700 · 17 px body, 1.7 line height, a 900 px column with 40 px side padding</small></div></div>
<div class="spec"><b>Technical</b><div class="sample"><span style="font:500 22px var(--nz-font-mono);color:var(--nz-junction)"># Component view</span><br><span style="font:400 14px var(--nz-font-mono)">allocate(links, batches, detour=0.20)</span><small>Roboto Mono 400 / 500 / 700 · technical headings with a "# " prefix in Junction, all code, identifiers, numbers in tables</small></div></div>
<div class="spec"><b>Hand</b><div class="sample"><span style="font:700 24px var(--nz-font-hand)">District A → junction J</span><br><span style="font:400 17px var(--nz-font-hand)">expected wait · bypass carries the overflow</span><small>Kalam 400 / 700 · diagrams only: labels, captions and chart values. Never for UI or body text</small></div></div>

{table(["Role", "Face", "Size / line", "Notes"],
 [["Hero title", "Oswald 300", "clamp(54, 8.2vw, 108) px / .94", "uppercase; ghost wordmark behind at 17% halftone"], ["Page title", "Oswald 300", "clamp(44, 6.4vw, 78) px / .98", "uppercase, midnight"],
  ["H2", "Roboto Mono 700", "26 px / 1.25", "<code># </code> prefix in Junction"], ["H3", "Roboto Mono 700", "19 px / 1.25", "<code>### </code> prefix in Junction"],
  ["Body", "Roboto 400", "17 px / 1.7", "Ink on Paper"], ["Caption", "Kalam 400", "15 px / 1.45", "Slate; figure label in Kalam 700, Junction"],
  ["Code", "Roboto Mono 400", "13.5 px / 1.62", "on Midnight with violet-blue syntax tones"], ["Chip", "Roboto Mono 500", "10.5 px", "uppercase, tracking .09em, 1.5 px border"]])}
<h3>Font tokens</h3>
{snip('''--nz-font-display: 'Oswald', 'Arial Narrow', Impact, sans-serif;
--nz-font-text:    'Roboto', system-ui, -apple-system, 'Segoe UI', sans-serif;
--nz-font-hand:    'Kalam', 'Comic Sans MS', 'Segoe Print', cursive;
--nz-font-mono:    'Roboto Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;''', "css", "assets/brand/tokens.css")}
<p>Fonts are self-hosted as Latin-subset <code>woff2</code> in <code>assets/fonts/</code> and declared in <code>fonts.css</code>, so the site works offline and never calls a font CDN. All four families are open-licensed (SIL OFL).</p>
{callout("When the fonts are missing", "<p>The stacks degrade on purpose: Oswald to Arial Narrow or Impact, Roboto to the system UI face, Roboto Mono to any monospace. Layout is set so a fallback still fits; check a diagram with the hand font disabled before shipping one.</p>", "note")}
"""
