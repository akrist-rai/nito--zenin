"""The drawing tools of the documentation: ink shapes, bars, line charts and heat maps as plain SVG."""

import html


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
    return f'<path class="edge {cls}" d="{d}" marker-end="url(#a-{cls})"/>' + (text(*at, label, "t-sub lab", anchor) if label else "")


def figure(w, h, title, desc, body, caption):
    marks = "".join(f'<marker id="a-{c}" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="18" markerHeight="18" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path class="arrowhead {c}" d="M1.5 1.5 L10.5 6 L1.5 10.5"/></marker>' for c in ("acc", "jam", "dash"))
    return (f'<figure><div class="stage"><svg class="dia" viewBox="0 0 {w} {h}" role="img" aria-label="{html.escape(title)}" xmlns="http://www.w3.org/2000/svg"><title>{html.escape(title)}</title>'
            f"<desc>{html.escape(desc)}</desc><defs>{marks}</defs>{body}</svg></div><figcaption><b>FIG {{fig}}</b>{caption}</figcaption></figure>")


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

INKS = {"a": "the blue line", "b": "the dashed black line", "c": "the red line", "d": "the light blue line", "e": "the grey line"}


def spread_out(ys, gap, low, high):
    """Label heights that stay close to their lines without touching each other."""
    order = sorted(range(len(ys)), key=lambda i: ys[i])
    out = list(ys)
    for _ in range(60):
        for a, b in zip(order, order[1:]):
            lack = gap - (out[b] - out[a])
            if lack > 0:
                out[a] -= lack / 2
                out[b] += lack / 2
        out = [min(high, max(low, y)) for y in out]
    return out


def plot(xs, ys, lines, xticks, yticks, xname, yname, h=400, left=86, right=210, band=None, marks="", w=1000, dots=False, top=34):
    """A line chart with its names at the ends of the lines. lines: name, ink a to e, [(x, y)]. band: [(x, low, high)].
    marks: a function that gets the two scales and returns more drawing. Returns the drawing and its height."""
    bottom = h - 66
    X = lambda v: left + (v - xs[0]) / (xs[1] - xs[0]) * (w - left - right)
    Y = lambda v: bottom - (v - ys[0]) / (ys[1] - ys[0]) * (bottom - top)
    way = lambda p: "M" + " L".join(f"{X(a):.1f} {Y(min(ys[1], max(ys[0], b))):.1f}" for a, b in p)
    out = "".join(f'<path class="grid-l" d="M{left} {Y(v):.1f} H{w - right}"/>' + text(left - 12, Y(v) + 6, n, "t-sub", "end") for v, n in yticks)
    out += "".join(text(X(v), bottom + 27, n, "t-sub", "middle") for v, n in xticks)
    out += f'<path class="edge" style="stroke-width:2.6" filter="url(#rough)" d="M{left} {top - 6} V{bottom} H{w - right}"/>'
    out += text(left - 6, top - 14, yname, "t-sub") + text((left + w - right) / 2, bottom + 54, xname, "t-sub", "middle")
    if band:
        out += f'<path class="band" d="{way([(x, lo) for x, lo, _ in band])} L{way([(x, hi) for x, _, hi in reversed(band)])[1:]} Z"/>'
    for name, ink, points in lines:
        out += f'<path class="ln-{ink}" d="{way(points)}"/>'
        if dots:
            out += "".join(f'<circle class="dot-{ink}" cx="{X(a):.1f}" cy="{Y(b):.1f}" r="5"><title>{html.escape(name)}: {b:g}</title></circle>' for a, b in points)
    if callable(marks):
        out += marks(X, Y)
    named = [(n, ink, p[-1]) for n, ink, p in lines if n]
    for (n, ink, (x, y)), at in zip(named, spread_out([Y(p[1]) for _, _, p in named], 25, top, bottom)):
        end = X(x)
        out += f'<path class="tie" d="M{end + 6:.1f} {Y(y):.1f} L{end + 20:.1f} {at:.1f}"/><rect class="key-{ink}" x="{end + 22:.1f}" y="{at - 6:.1f}" width="12" height="12" rx="3"/>' + text(end + 41, at + 6, n, "lab")
    return out, h


def heat(cells, x, y, size, top, gap=1, wide=None):
    """Squares, darker for more: rows of numbers from 0 to top. One path for each of eight shades keeps the page small."""
    wide = wide or size
    shades = [""] * 9
    for i, r in enumerate(cells):
        for j, v in enumerate(r):
            k = min(8, max(0, round(8 * v / top)))
            shades[k] += f"M{x + j * wide:.1f} {y + i * size:.1f}h{wide - gap:.1f}v{size - gap:.1f}h-{wide - gap:.1f}z"
    return "".join(f'<path class="heat" style="fill-opacity:{0.04 + 0.12 * k:.2f}" d="{d}"/>' for k, d in enumerate(shades) if d)
