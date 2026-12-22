"""Hand-drawn diagram and chart toolkit.

Visual language (see brand-graphics): thick ink outlines that wobble, a second thinner pass for the
"pen went over it twice" look, marker fills offset from the outline, open hand-drawn arrowheads,
a handwritten typeface and a pictogram on every node.  Shapes go through an SVG displacement filter
(#rough, defined once per page by build.py); text is drawn on top, unfiltered, so it stays legible.
"""
import html
import itertools
import math
import random

esc = html.escape
_ids = itertools.count(1)

ICON_FOR = [
    ("OBSERVE", "pin"), ("SENSE", "pin"), ("FEED", "bus"), ("OSM", "pin"), ("METR", "chart"), ("PARTNER", "people"),
    ("ARCHIVE", "database"), ("DATASET", "database"), ("TEMPORAL", "clock"), ("TRAIN", "layers"), ("EXPERIMENT", "flask"),
    ("EXPORT", "container"), ("ARTIFACT", "container"), ("SERVICE", "api"), ("RUNTIME", "gauge"), ("WEB/", "server"),
    ("CONTROLLER", "split"), ("SVELTE", "route"), ("NEXT", "book"), ("KOA", "server"), ("PLANNER", "route"), ("PYTORCH", "layers"),
    ("ONNX", "gauge"), ("SCIKIT", "chart"), ("FASTAPI", "api"), ("LEAFLET", "pin"), ("BUN", "terminal"), ("CONTENT", "book"),
    ("WAIT", "clock"), ("DETECT", "detector"), ("ALLOCATE", "split"), ("ADVISE", "people"), ("RIDERS", "car"),
    ("NETWORK", "database"), ("FORECAST", "graph"), ("LEARN", "clock"), ("SERVE", "server"), ("SCORE", "gauge"),
    ("DETOUR", "route"), ("PICK", "check"), ("COMMIT", "check"), ("COHORT", "people"), ("WARM", "clock"), ("WATCH", "detector"),
    ("ALERT", "warn"), ("CLIENT", "people"), ("DOCKER", "container"), ("PAGES", "cloud"),
]


def default_icon(*texts):
    blob = " ".join(texts).upper()
    for k, ic in ICON_FOR:
        if k in blob:
            return ic
    return "dot-grid"


class Dia:
    def __init__(self, w, h, title="", desc=""):
        self.w, self.h, self.title, self.desc = w, h, title, desc
        self.shapes, self.texts = [], []
        self.uid = next(_ids)
        self.used = set()
        self.rng = random.Random(self.uid * 7919 + 13)

    # ------------------------------------------------------------ helpers
    def j(self, a):
        return self.rng.uniform(-a, a)

    def _poly(self, pts, jit, bow):
        """Closed wobbly polygon path through pts with slightly bowed edges."""
        p = [(x + self.j(jit), y + self.j(jit)) for x, y in pts]
        d = f"M{p[0][0]:.1f} {p[0][1]:.1f}"
        for i in range(len(p)):
            a, b = p[i], p[(i + 1) % len(p)]
            m = ((a[0] + b[0]) / 2 + self.j(bow), (a[1] + b[1]) / 2 + self.j(bow))
            d += f" Q{m[0]:.1f} {m[1]:.1f} {b[0]:.1f} {b[1]:.1f}"
        return d + "Z"

    def sk_rect(self, x, y, w, h, jit=2.6, bow=2.2):
        return self._poly([(x, y), (x + w, y), (x + w, y + h), (x, y + h)], jit, bow)

    # ------------------------------------------------------------ primitives
    def raw(self, s):
        self.shapes.append(s)

    def text(self, x, y, s, cls="", anchor="start", dy=0):
        self.texts.append(f'<text x="{x}" y="{y}" dy="{dy}" class="{cls}" text-anchor="{anchor}">{esc(s)}</text>')

    def lines(self, x, y, lines, cls="t-sub", anchor="start", lh=18):
        for i, l in enumerate(lines):
            self.text(x, y + i * lh, l, cls, anchor)

    def pic(self, name, x, y, size=38, color=None):
        col = f' style="color:{color}"' if color else ""
        self.shapes.append(f'<svg class="pic" x="{x}" y="{y}" width="{size}" height="{size}" viewBox="0 0 24 24"{col}><use href="#i-{name}"/></svg>')

    def box(self, x, y, w, h, title="", sub=(), cls="", rx=3, tcls="t-h", align="center", icon=None):
        """Sketchy card: marker fill, double outline, pictogram at the left, fitted handwriting."""
        kinds = cls.split()
        kind = next((k for k in ("acc", "dk", "mist", "soft", "dash", "zone") if k in kinds), "plain")
        self.shapes.append(f'<path class="mk {kind}" d="{self.sk_rect(x + 5, y + 6, w, h, 2.0, 1.6)}"/>')
        self.shapes.append(f'<path class="ol {kind}" d="{self.sk_rect(x, y, w, h)}"/>')
        self.shapes.append(f'<path class="ol2 {kind}" d="{self.sk_rect(x, y, w, h, 3.4, 3)}"/>')
        on = "on-dk" if kind == "dk" else ""
        ic = icon or default_icon(title, *sub)
        isz = 42 if h >= 84 else (34 if h >= 64 else 28)
        has_pic = bool(ic) and h >= 52 and w >= 140
        left = x + 12 + (isz + 6 if has_pic else 0)
        right = x + w - 10
        room = right - left
        if has_pic:
            self.pic(ic, x + 12, y + (h - isz) / 2, isz, "#fff" if kind == "dk" else ("var(--nz-junction)" if kind in ("acc", "mist") else None))

        def fit(s, base, cw):
            est = len(s) * cw * base
            return base if est <= room else max(base * 0.68, base * room / est)

        rows = []
        if title:
            rows.append((title, tcls, fit(title, 24, 0.5), 28))
        for s in sub:
            rows.append((s, "t-sub", fit(s, 17.5, 0.46), 21))
        total = sum(r[3] for r in rows)
        if total > h - 12:
            k = (h - 12) / total
            rows = [(a, b, f * k, l * k) for a, b, f, l in rows]
            total = sum(r[3] for r in rows)
        yy = y + (h - total) / 2
        cx = (left + right) / 2 if align == "center" else left
        for text, c2, fs, lh in rows:
            yy += lh
            anchor = "middle" if align == "center" else "start"
            self.texts.append(f'<text x="{cx:.1f}" y="{yy - lh * 0.2:.1f}" class="{c2} {on}" text-anchor="{anchor}" style="font-size:{fs:.1f}px">{esc(text)}</text>')


    def obj(self, cx, cy, icon, title="", sub=(), kind="plain", r=36, room=176, badge=None, tcls="t-h", above=False):
        """A drawn object: wobbly marker blob with a big pictogram, handwritten caption underneath."""
        self.shapes.append(f'<ellipse class="mk {kind}" cx="{cx + 4}" cy="{cy + 5}" rx="{r + self.j(1.5):.1f}" ry="{r - 2 + self.j(1.5):.1f}"/>')
        self.shapes.append(f'<ellipse class="ol {kind}" cx="{cx}" cy="{cy}" rx="{r + self.j(1):.1f}" ry="{r - 2 + self.j(1):.1f}"/>')
        self.shapes.append(f'<ellipse class="ol2 {kind}" cx="{cx + self.j(2):.1f}" cy="{cy + self.j(2):.1f}" rx="{r + 3 + self.j(1.5):.1f}" ry="{r + 1 + self.j(1.5):.1f}"/>')
        isz = int(r * 1.15)
        self.pic(icon, cx - isz / 2, cy - isz / 2, isz, "#fff" if kind == "dk" else None)
        if badge:
            self.badge(cx - r + 2, cy - r + 6, badge)

        def fit(s, base, cw):
            est = len(s) * cw * base
            return base if est <= room else max(base * 0.7, base * room / est)

        lines_ = ([(title, tcls, fit(title, 23, 0.5), 27)] if title else []) + [(s, "t-sub", fit(s, 17, 0.46), 21) for s in sub]
        if above:
            y = cy - r - 14
            for text, c2, fs, lh in reversed(lines_):
                self.texts.append(f'<text x="{cx}" y="{y}" class="{c2}" text-anchor="middle" style="font-size:{fs:.1f}px">{esc(text)}</text>')
                y -= lh
        else:
            y = cy + r + 22
            for text, c2, fs, lh in lines_:
                self.texts.append(f'<text x="{cx}" y="{y}" class="{c2}" text-anchor="middle" style="font-size:{fs:.1f}px">{esc(text)}</text>')
                y += lh

    def chain(self, items, y, x0, x1, r=34, room=None, cls="acc", labels=None):
        """Evenly spaced objects joined by sketched arrows. items: (icon, title, sub, kind)."""
        n = len(items)
        step = (x1 - x0) / (n - 1) if n > 1 else 0
        room = room or max(120, step - 18)
        xs = [x0 + i * step for i in range(n)]
        for i, (ic, ti, su, kd) in enumerate(items):
            self.obj(xs[i], y, ic, ti, su, kd, r=r, room=room, badge=i + 1)
            if i < n - 1:
                lab = labels[i] if labels else None
                self.arrow([(xs[i] + r + 12, y), (xs[i + 1] - r - 12, y)], cls, label=lab, lpos=((xs[i] + xs[i + 1]) / 2, y - r - 2))
        return xs

    def zone(self, x, y, w, h, label=""):
        self.shapes.append(f'<path class="zone" d="{self.sk_rect(x, y, w, h, 3, 3)}"/>')
        if label:
            self.text(x + 14, y + 20, label, "t-cap")

    def node(self, x, y, r=7, cls="", label=None, dx=0, dy=-14, anchor="middle"):
        kind = next((k for k in ("acc", "jam", "free") if k in cls.split()), "plain")
        self.shapes.append(f'<ellipse class="mk {kind}" cx="{x + 3}" cy="{y + 4}" rx="{r + self.j(1):.1f}" ry="{r + self.j(1):.1f}"/>')
        self.shapes.append(f'<ellipse class="ol {kind}" cx="{x}" cy="{y}" rx="{r + self.j(0.8):.1f}" ry="{r + self.j(0.8):.1f}"/>')
        if label:
            self.text(x + dx, y + dy, label, "lab", anchor)

    def badge(self, x, y, n):
        self.shapes.append(f'<ellipse class="bdg" cx="{x}" cy="{y}" rx="13" ry="13"/>')
        self.texts.append(f'<text x="{x}" y="{y + 6}" class="bdg-t" text-anchor="middle">{n}</text>')

    def _bow(self, pts):
        """Give a straight two-point arrow a gentle hand-drawn bow."""
        if len(pts) != 2:
            return "M" + " L".join(f"{x} {y}" for x, y in pts)
        (x1, y1), (x2, y2) = pts
        dx, dy = x2 - x1, y2 - y1
        L = math.hypot(dx, dy) or 1
        off = min(7, L * 0.04) * (1 if self.rng.random() > .5 else -1)
        mx, my = (x1 + x2) / 2 - dy / L * off, (y1 + y2) / 2 + dx / L * off
        return f"M{x1} {y1} Q{mx:.1f} {my:.1f} {x2} {y2}"

    def arrow(self, pts, cls="", label=None, lpos=None, head=True, lanchor="middle", w=None):
        kind = next((k for k in ("acc", "jam", "free", "dash") if k in cls.split()), "")
        self.used.add(kind)
        mk = f' marker-end="url(#ah{self.uid}{kind})"' if head else ""
        st = f' style="stroke-width:{w}"' if w else ""
        self.shapes.append(f'<path class="edge {cls}" d="{self._bow(pts)}"{mk}{st}/>')
        if label:
            lx, ly = lpos or ((pts[0][0] + pts[-1][0]) / 2, (pts[0][1] + pts[-1][1]) / 2 - 8)
            self.text(lx, ly, label, "t-sub lab", lanchor)

    def curve(self, d, cls="", head=True, w=None):
        kind = next((k for k in ("acc", "jam", "free", "dash") if k in cls.split()), "")
        self.used.add(kind)
        mk = f' marker-end="url(#ah{self.uid}{kind})"' if head else ""
        st = f' style="stroke-width:{w}"' if w else ""
        self.shapes.append(f'<path class="edge {cls}" d="{d}"{mk}{st}/>')

    # ------------------------------------------------------------ output
    def svg(self, label=None):
        defs = "".join(
            f'<marker id="ah{self.uid}{k}" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="18" markerHeight="18" markerUnits="userSpaceOnUse" orient="auto-start-reverse">'
            f'<path class="arrowhead {k}" d="M1.5 1.5 L10.5 6 L1.5 10.5"/></marker>' for k in (self.used or {""}))
        t = f"<title>{esc(self.title)}</title>" if self.title else ""
        d = f"<desc>{esc(self.desc)}</desc>" if self.desc else ""
        return (f'<svg class="dia" viewBox="0 0 {self.w} {self.h}" role="img" aria-label="{esc(label or self.title)}" '
                f'xmlns="http://www.w3.org/2000/svg">{t}{d}<defs>{defs}</defs>'
                f'<g filter="url(#rough)">{"".join(self.shapes)}</g>{"".join(self.texts)}</svg>')


# ====================================================================== charts (same hand-drawn language)
def _nice(v):
    if abs(v) >= 100:
        return f"{v:,.0f}"
    if abs(v) >= 10:
        return f"{v:.1f}".rstrip("0").rstrip(".")
    return f"{v:.2f}".rstrip("0").rstrip(".")


def _bar(d, x, y, w, h, tone):
    d.raw(f'<path class="mk bar {tone}" d="{d.sk_rect(x + 3, y + 3.5, w, h, 1.2, 1)}"/>')
    d.raw(f'<path class="ol bar {tone}" d="{d.sk_rect(x, y, w, h, 1.6, 1.2)}"/>')


def hbar(rows, unit="", maxv=None, w=720, label_w=250, bar_h=26, gap=14, title="", fmt=None, ref=None):
    maxv = maxv or max(r[1] for r in rows) * 1.12
    h = len(rows) * (bar_h + gap) + 20
    d = Dia(w, h, title, title)
    bw = w - label_w - 90
    for i, r in enumerate(rows):
        label, v, tone = (list(r) + [""])[:3]
        y = 8 + i * (bar_h + gap)
        d.text(label_w - 14, y + bar_h / 2 + 6, label, "", "end")
        wv = max(4, v / maxv * bw)
        _bar(d, label_w, y, wv, bar_h, tone)
        d.text(label_w + wv + 12, y + bar_h / 2 + 6, (fmt(v) if fmt else _nice(v)) + unit, "t-num")
    if ref:
        x = label_w + ref[0] / maxv * bw
        d.arrow([(x, 0), (x, h - 14)], "dash", head=False)
        d.text(x + 6, h - 2, ref[1], "t-sub")
    return d.svg()


def vbar(rows, unit="", w=720, h=320, maxv=None, title="", fmt=None, minv=0, ylabel=""):
    maxv = maxv or max(r[1] for r in rows) * 1.15
    pad_l, pad_b, pad_t = 62, 54, 20
    ph = h - pad_b - pad_t
    d = Dia(w, h, title, title)
    for i in range(5):
        v = minv + (maxv - minv) * i / 4
        y = pad_t + ph - (v - minv) / (maxv - minv) * ph
        d.raw(f'<line class="grid-l" x1="{pad_l}" x2="{w-8}" y1="{y:.1f}" y2="{y:.1f}"/>')
        d.text(pad_l - 10, y + 5, _nice(v), "t-sub", "end")
    n = len(rows)
    slot = (w - pad_l - 16) / n
    bw = min(78, slot * 0.58)
    for i, r in enumerate(rows):
        label, v, tone = (list(r) + [""])[:3]
        x = pad_l + i * slot + (slot - bw) / 2
        hh = max(4, (v - minv) / (maxv - minv) * ph)
        _bar(d, x, pad_t + ph - hh, bw, hh, tone)
        d.text(x + bw / 2, pad_t + ph - hh - 10, (fmt(v) if fmt else _nice(v)) + unit, "t-num", "middle")
        for j, part in enumerate(label.split("|")):
            d.text(x + bw / 2, pad_t + ph + 22 + j * 17, part, "t-sub", "middle")
    d.arrow([(pad_l, pad_t + ph), (w - 8, pad_t + ph)], "", head=False)
    if ylabel:
        d.texts.append(f'<text class="t-sub" transform="translate(16 {pad_t+ph/2}) rotate(-90)" text-anchor="middle">{esc(ylabel)}</text>')
    return d.svg()


def lines(xs, series, w=720, h=340, ymin=None, ymax=None, xlabel="", ylabel="", title="", unit="", markers=True, legend_right=True):
    allv = [v for s in series for v in s[1]]
    lo = ymin if ymin is not None else min(allv)
    hi = ymax if ymax is not None else max(allv)
    pad_l, pad_r, pad_t, pad_b = 62, 150 if legend_right else 20, 18, 52
    pw, ph = w - pad_l - pad_r, h - pad_t - pad_b
    d = Dia(w, h, title, title)
    for i in range(5):
        v = lo + (hi - lo) * i / 4
        y = pad_t + ph - (v - lo) / (hi - lo) * ph
        d.raw(f'<line class="grid-l" x1="{pad_l}" x2="{pad_l+pw}" y1="{y:.1f}" y2="{y:.1f}"/>')
        d.text(pad_l - 10, y + 5, _nice(v) + unit, "t-sub", "end")
    n = len(xs)
    xp = [pad_l + (i / (n - 1)) * pw if n > 1 else pad_l for i in range(n)]
    for i, xv in enumerate(xs):
        if n <= 14 or i % math.ceil(n / 12) == 0:
            d.text(xp[i], pad_t + ph + 24, str(xv), "t-sub", "middle")
    d.arrow([(pad_l, pad_t + ph), (pad_l + pw + 6, pad_t + ph)], "", head=False)
    for name, ys, cls in series:
        pts = [(xp[i], pad_t + ph - (v - lo) / (hi - lo) * ph) for i, v in enumerate(ys)]
        path = "M" + " L".join(f"{x:.1f} {y + d.j(0.9):.1f}" for x, y in pts)
        d.raw(f'<path class="{cls}" d="{path}"/>')
        if markers:
            for x, y in pts:
                d.node(x, y, 4.5, "acc" if cls == "ln-a" else "")
        if legend_right:
            d.text(pad_l + pw + 14, pts[-1][1] + 5, name, "t-sub", "start")
    if xlabel:
        d.text(pad_l + pw / 2, h - 6, xlabel, "t-sub", "middle")
    if ylabel:
        d.texts.append(f'<text class="t-sub" transform="translate(16 {pad_t+ph/2}) rotate(-90)" text-anchor="middle">{esc(ylabel)}</text>')
    return d.svg()


def dotci(rows, w=720, label_w=190, unit="", lo=None, hi=None, title="", ref=0):
    lo = lo if lo is not None else min(r[2] for r in rows) - 0.4
    hi = hi if hi is not None else max(r[3] for r in rows) + 0.6
    rh = 40
    h = len(rows) * rh + 52
    pw = w - label_w - 56
    d = Dia(w, h, title, title)
    X = lambda v: label_w + (v - lo) / (hi - lo) * pw
    for i in range(6):
        v = lo + (hi - lo) * i / 5
        d.raw(f'<line class="grid-l" x1="{X(v):.1f}" x2="{X(v):.1f}" y1="8" y2="{h-34}"/>')
        d.text(X(v), h - 12, _nice(v) + unit, "t-sub", "middle")
    d.arrow([(X(ref), 2), (X(ref), h - 34)], "dash", head=False)
    for i, r in enumerate(rows):
        label, v, a, b = r[:4]
        tone = r[4] if len(r) > 4 else ""
        y = 28 + i * rh
        d.text(label_w - 14, y + 6, label, "", "end")
        d.arrow([(X(a), y), (X(b), y)], "acc" if tone == "acc" else "", head=False)
        d.node(X(v), y, 8, "acc" if tone == "acc" else "")
        d.text(X(b) + 14, y + 6, f"{_nice(v)}{unit}", "t-num")
    return d.svg()
