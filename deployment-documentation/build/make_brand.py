#!/usr/bin/env python3
"""Generate the Nito Zenin brand assets: logo family, outlined wordmark, icon set, tokens.

Everything here is code, so the identity is reproducible and the SVGs need no webfont.
Run:  python make_brand.py            (needs fonttools + brotli)
Writes into ../site/assets/brand/
"""
import json
import math
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = Path(__file__).resolve().parent
SITE = HERE.parent / "site"
OUT = SITE / "assets" / "brand"
ICONS = OUT / "icons"
for d in (OUT, ICONS):
    d.mkdir(parents=True, exist_ok=True)

# ---------------------------------------------------------------- tokens
COLORS = {
    # name: (hex, role)
    "junction":  ("#1100FF", "Primary. Links, marks, key numbers, primary buttons."),
    "deep-grid": ("#0A0A7A", "Large dark surfaces, footers, hero grounds."),
    "midnight":  ("#05052B", "Sidebar, code-adjacent dark UI, darkest ground."),
    "halftone":  ("#7F7FFF", "Dither and halftone highlights, secondary series."),
    "mist":      ("#ECECFF", "Tinted panels, hover washes, inline code ground."),
    "paper":     ("#FFFFFF", "Reading surface."),
    "chalk":     ("#F6F6FB", "Quiet panels on paper."),
    "ink":       ("#0C0C24", "Body text on paper."),
    "slate":     ("#565A7C", "Secondary text, captions, axes."),
    "free-flow": ("#00A86B", "Semantic: free-flowing, passing, better."),
    "slow":      ("#E89B00", "Semantic: slowing, assumed, caution."),
    "jam":       ("#E8280F", "Semantic: congested, herding baseline, worse."),
}
(OUT / "tokens.json").write_text(json.dumps(
    {k: {"hex": v[0], "role": v[1]} for k, v in COLORS.items()}, indent=2))

# ---------------------------------------------------------------- symbol
# 64x64 grid. An "N" drawn as a graph: four nodes, three edges, and a hollow
# junction node on the diagonal where the load splits.
STROKE, NODE_R, RING_R = 6.0, 7.0, 6.2
A, B, C, D, J = (11, 53), (11, 11), (53, 53), (53, 11), (32, 32)
GAP = 9.2  # distance from J along the diagonal where the edge stops


def symbol_inner(fg, stroke=STROKE):
    d = GAP / math.sqrt(2)
    return (
        f'<g fill="none" stroke="{fg}" stroke-width="{stroke}" stroke-linecap="round" stroke-linejoin="round">'
        f'<path d="M{A[0]} {A[1]}V{B[1]}"/>'
        f'<path d="M{C[0]} {C[1]}V{D[1]}"/>'
        f'<path d="M{B[0]} {B[1]}L{J[0]-d:.2f} {J[1]-d:.2f}"/>'
        f'<path d="M{J[0]+d:.2f} {J[1]+d:.2f}L{C[0]} {C[1]}"/>'
        f'<circle cx="{J[0]}" cy="{J[1]}" r="{RING_R}" stroke-width="{stroke*0.72:.2f}"/>'
        f'</g>'
        f'<g fill="{fg}">'
        + "".join(f'<circle cx="{p[0]}" cy="{p[1]}" r="{NODE_R}"/>' for p in (A, B, C, D))
        + "</g>"
    )


def symbol_svg(fg, size=64):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="{size}" height="{size}" '
            f'role="img" aria-label="Nito Zenin">{symbol_inner(fg)}</svg>')


def tile_svg(bg, fg, size=64, border=None, radius=14):
    b = f' stroke="{border}" stroke-width="2"' if border else ""
    inner = (f'<g transform="translate(9 9) scale(.719)">{symbol_inner(fg)}</g>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="{size}" height="{size}" '
            f'role="img" aria-label="Nito Zenin"><rect x="1" y="1" width="62" height="62" rx="{radius}" fill="{bg}"{b}/>'
            f'{inner}</svg>')


# ---------------------------------------------------------------- wordmark (outlined)
def font_instance(name, wght):
    f = TTFont(HERE.parent / "site" / "assets" / "fonts" / name)
    return instancer.instantiateVariableFont(f, {"wght": wght})


def text_path(font, text, size, tracking_em=0.0):
    """Return (svg path d, width, ascent, descent) for outlined text, y-down, baseline at 0."""
    gs = font.getGlyphSet()
    cmap = font.getBestCmap()
    upm = font["head"].unitsPerEm
    s = size / upm
    x = 0.0
    d = []
    ymin, ymax = 0, 0
    for i, ch in enumerate(text):
        gn = cmap[ord(ch)]
        g = gs[gn]
        if ch != " ":
            pen = SVGPathPen(gs, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
            tp = TransformPen(pen, (s, 0, 0, -s, x, 0))
            g.draw(tp)
            d.append(pen.getCommands())
            bp = BoundsPen(gs)
            g.draw(bp)
            if bp.bounds:
                ymin = min(ymin, bp.bounds[1] * s)
                ymax = max(ymax, bp.bounds[3] * s)
        x += g.width * s + (tracking_em * size if i < len(text) - 1 else 0)
    return "".join(d), x, ymax, -ymin


OSW = font_instance("Oswald-500.woff2", 500)
cap_h = OSW["OS/2"].sCapHeight / OSW["head"].unitsPerEm

WORD_SIZE = 100
WM_D, WM_W, WM_ASC, WM_DESC = text_path(OSW, "NITO ZENIN", WORD_SIZE, 0.14)
CAP = cap_h * WORD_SIZE


def wordmark_svg(fg, pad=0):
    w, h = WM_W + 2 * pad, CAP + 2 * pad
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.1f} {h:.1f}" role="img" aria-label="Nito Zenin">'
            f'<path transform="translate({pad} {CAP + pad:.2f})" fill="{fg}" d="{WM_D}"/></svg>')


def lockup_h(fg, mark_fg=None, tile=None):
    """Symbol left, wordmark right, centred on cap height."""
    mark_fg = mark_fg or fg
    sym = f'<g>{symbol_inner(mark_fg)}</g>'
    wm_scale = 40 / CAP  # cap height of 40 on a 64 high symbol
    ww = WM_W * wm_scale
    gap = 16
    total = 64 + gap + ww
    ty = 32 + 40 / 2  # baseline so caps are vertically centred
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total:.1f} 64" role="img" aria-label="Nito Zenin">'
            f'{sym}<path transform="translate({64+gap} {ty}) scale({wm_scale:.4f})" fill="{fg}" d="{WM_D}"/></svg>')


def lockup_v(fg, mark_fg=None):
    mark_fg = mark_fg or fg
    wm_scale = 0.62
    ww = WM_W * wm_scale
    W = max(ww, 64 * 1.6)
    sym_size = 64 * 1.5
    ssc = sym_size / 64
    H = sym_size + 22 + CAP * wm_scale
    sx = (W - sym_size) / 2
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:.1f} {H:.1f}" role="img" aria-label="Nito Zenin">'
            f'<g transform="translate({sx:.1f} 0) scale({ssc})">{symbol_inner(mark_fg)}</g>'
            f'<path transform="translate({(W-ww)/2:.1f} {sym_size + 22 + CAP*wm_scale:.2f}) scale({wm_scale})" fill="{fg}" d="{WM_D}"/></svg>')


C_ = {k: v[0] for k, v in COLORS.items()}
files = {
    "symbol-blue.svg": symbol_svg(C_["junction"]),
    "symbol-white.svg": symbol_svg("#fff"),
    "symbol-ink.svg": symbol_svg(C_["ink"]),
    "tile-blue.svg": tile_svg(C_["junction"], "#fff"),
    "tile-midnight.svg": tile_svg(C_["midnight"], "#fff"),
    "tile-white.svg": tile_svg("#fff", C_["junction"], border=C_["junction"]),
    "wordmark-blue.svg": wordmark_svg(C_["junction"]),
    "wordmark-white.svg": wordmark_svg("#fff"),
    "wordmark-ink.svg": wordmark_svg(C_["ink"]),
    "lockup-horizontal-blue.svg": lockup_h(C_["junction"]),
    "lockup-horizontal-white.svg": lockup_h("#fff"),
    "lockup-horizontal-ink.svg": lockup_h(C_["ink"]),
    "lockup-stacked-blue.svg": lockup_v(C_["junction"]),
    "lockup-stacked-white.svg": lockup_v("#fff"),
    "lockup-stacked-ink.svg": lockup_v(C_["ink"]),
    "favicon.svg": tile_svg(C_["junction"], "#fff", radius=14),
}
for name, svg in files.items():
    (OUT / name).write_text(svg)
(SITE / "favicon.svg").write_text(files["favicon.svg"])

# ---------------------------------------------------------------- small-size symbol (heavier stroke, no ring)
small = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">'
         f'<g fill="none" stroke="{C_["junction"]}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">'
         f'<path d="M11 53V11L53 53V11"/></g><g fill="{C_["junction"]}">'
         + "".join(f'<circle cx="{p[0]}" cy="{p[1]}" r="8"/>' for p in (A, B, C, D)) + "</g></svg>")
(OUT / "symbol-small.svg").write_text(small)

# ---------------------------------------------------------------- icon set (24 grid, 2px stroke, round)
ICON_PATHS = {
    "junction": '<circle cx="12" cy="12" r="3"/><path d="M12 3v6M12 15v6M3 12h6M15 12h6"/>',
    "split": '<path d="M3 12h5c3 0 3-6 7-6h6M8 12c3 0 3 6 7 6h6"/><path d="M18 3l3 3-3 3M18 15l3 3-3 3"/>',
    "merge": '<path d="M3 6h6c4 0 4 6 7 6h5M3 18h6c4 0 4-6 7-6"/><path d="M18 9l3 3-3 3"/>',
    "detector": '<path d="M3 15l4-6 3 8 4-12 3 10h4"/><path d="M3 20h18" stroke-dasharray="2 3"/>',
    "clock": '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    "graph": '<circle cx="5" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M7 6h10M6 8l5 8M18 8l-5 8"/>',
    "layers": '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5M3 17.5l9 5 9-5" opacity=".6"/>',
    "api": '<path d="M8 4c-2 0-3 1-3 3v2c0 1.5-1 2.500-2 3 1 .5 2 1.500 2 3v2c0 2 1 3 3 3M16 4c2 0 3 1 3 3v2c0 1.500 1 2.500 2 3-1 .5-2 1.500-2 3v2c0 2-1 3-3 3"/>',
    "server": '<rect x="3" y="4" width="18" height="6" rx="1.500"/><rect x="3" y="14" width="18" height="6" rx="1.500"/><path d="M7 7h.01M7 17h.01M11 7h6M11 17h6"/>',
    "database": '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.700 3.600 3 8 3s8-1.300 8-3V6M4 12c0 1.700 3.600 3 8 3s8-1.300 8-3"/>',
    "shield": '<path d="M12 3l8 3v6c0 4.500-3.200 8-8 9-4.800-1-8-4.500-8-9V6z"/><path d="M8.500 12l2.500 2.500 4.500-5"/>',
    "gauge": '<path d="M4 17a8.500 8.500 0 1116 0"/><path d="M12 17l4-6"/><circle cx="12" cy="17" r="1.200"/>',
    "pin": '<path d="M12 21s-7-6.200-7-11a7 7 0 0114 0c0 4.800-7 11-7 11z"/><circle cx="12" cy="10" r="2.500"/>',
    "bus": '<rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 18v2M16 18v2"/><path d="M8 14.500h.01M16 14.500h.01"/>',
    "car": '<path d="M5 16l1.500-6a2 2 0 011.900-1.500h7.200A2 2 0 0117.500 10L19 16"/><rect x="3" y="13" width="18" height="5" rx="1.500"/><path d="M7 18v2M17 18v2M7 15.500h.01M17 15.500h.01"/>',
    "signal": '<rect x="8" y="2.500" width="8" height="19" rx="3"/><circle cx="12" cy="7.500" r="1.300"/><circle cx="12" cy="12" r="1.300"/><circle cx="12" cy="16.500" r="1.300"/>',
    "cloud": '<path d="M7 18a4.500 4.500 0 01-.6-8.960A6 6 0 0118 10.500 3.800 3.800 0 0117 18z"/>',
    "container": '<path d="M12 2.500l9 4.500v10l-9 4.500-9-4.500V7z"/><path d="M3 7l9 4.500L21 7M12 11.500v10"/>',
    "terminal": '<rect x="2.500" y="4" width="19" height="16" rx="2.500"/><path d="M7 10l3 2.500L7 15M12.500 15H17"/>',
    "chart": '<path d="M4 20V4M4 20h16"/><rect x="7.500" y="12" width="3" height="5" rx=".5"/><rect x="12.500" y="8" width="3" height="9" rx=".5"/><rect x="17" y="5" width="2.500" height="12" rx=".5" opacity=".6"/>',
    "lock": '<rect x="5" y="10.500" width="14" height="10" rx="2"/><path d="M8 10.500V8a4 4 0 018 0v2.500"/>',
    "flask": '<path d="M9 3h6M10 3v6L4.500 18.500A2 2 0 006.300 21.500h11.400a2 2 0 001.800-3L14 9V3"/><path d="M7.500 15h9"/>',
    "book": '<path d="M5 4.500A1.500 1.500 0 016.500 3H19v15H6.500A1.500 1.500 0 005 19.500z"/><path d="M5 19.500A1.500 1.500 0 006.500 21H19v-3"/>',
    "link": '<path d="M10 14a4 4 0 005.700 0l3-3a4 4 0 00-5.700-5.700l-1 1M14 10a4 4 0 00-5.700 0l-3 3a4 4 0 005.700 5.700l1-1"/>',
    "check": '<path d="M4 12.500l5 5 11-11"/>',
    "warn": '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
    "route": '<circle cx="6" cy="18" r="2.500"/><circle cx="18" cy="6" r="2.500"/><path d="M8.500 18H15a3 3 0 000-6H9a3 3 0 010-6h6.500"/>',
    "people": '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.300 2.700-6 6-6s6 2.700 6 6"/><circle cx="17" cy="9" r="2.200"/><path d="M17 14c2.500 0 4.500 2 4.500 4.500"/>',
    "branch": '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="9" r="2"/><path d="M6 7v10M18 11c0 4-6 3-12 6"/>',
    "dot-grid": '<path d="M5 5h.01M12 5h.01M19 5h.01M5 12h.01M12 12h.01M19 12h.01M5 19h.01M12 19h.01M19 19h.01" stroke-width="3"/>',
    "arrow": '<path d="M4 12h16M14 6l6 6-6 6"/>',
}
sprite = ['<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute;overflow:hidden">']
for name, body in ICON_PATHS.items():
    one = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" '
           f'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">{body}</svg>')
    (ICONS / f"{name}.svg").write_text(one)
    sprite.append(f'<symbol id="i-{name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
                  f'stroke-linecap="round" stroke-linejoin="round">{body}</symbol>')
sprite.append("</svg>")
(OUT / "icons.svg").write_text("\n".join(sprite))
(HERE / "icon_names.json").write_text(json.dumps(list(ICON_PATHS)))

# ---------------------------------------------------------------- CSS tokens
css = [":root{"]
for k, (hexv, role) in COLORS.items():
    css.append(f"  --nz-{k}: {hexv}; /* {role} */")
css += [
    "  --nz-font-display: 'Oswald', 'Arial Narrow', Impact, sans-serif;",
    "  --nz-font-text: 'Roboto', system-ui, -apple-system, 'Segoe UI', sans-serif;",
    "  --nz-font-hand: 'Kalam', 'Comic Sans MS', 'Segoe Print', cursive;",
    "  --nz-font-mono: 'Roboto Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;",
    "  --nz-space: 8px;",
    "  --nz-radius: 4px;",
    "  --nz-radius-lg: 14px;",
    "  --nz-ease: cubic-bezier(.2,.7,.2,1);",
    "}",
]
(OUT / "tokens.css").write_text("\n".join(css) + "\n")

print("brand assets:", len(list(OUT.glob("*.svg"))), "svg,", len(ICON_PATHS), "icons")
print("wordmark width", round(WM_W, 1), "cap", round(CAP, 1))
