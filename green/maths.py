"""Formulas and code for the documentation: a small part of TeX turned into MathML, which every browser draws by itself,
and pieces of the real source files, so that a page can never show code that no longer exists."""

import html
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GREEK = dict(alpha="α", beta="β", gamma="γ", delta="δ", Delta="Δ", epsilon="ε", eta="η", theta="θ", kappa="κ", lambda_="λ", mu="μ", rho="ρ", sigma="σ", tau="τ", phi="φ", omega="ω", ell="ℓ")
GREEK["lambda"] = GREEK.pop("lambda_")
SIGNS = {"cdot": "·", "times": "×", "le": "≤", "ge": "≥", "ne": "≠", "approx": "≈", "sum": "∑", "prod": "∏", "partial": "∂", "infty": "∞", "in": "∈", "to": "→", "leftarrow": "←", "mid": "|", "sim": "∼", "odot": "⊙", "lfloor": "⌊", "rfloor": "⌋", "lceil": "⌈", "rceil": "⌉", "Rightarrow": "⇒", "dots": "…", "pm": "±"}
WORDS = {"max", "min", "exp", "log", "tanh", "softmax", "clip", "arg", "ln"}


def maths(tex, block=False):
    """\\frac{}{} \\sqrt{} \\hat{} \\bar{} \\dot{} \\text{} \\code{}, _ and ^, Greek letters and the signs above."""
    parts = re.findall(r"\\[A-Za-z]+|\\[,;]|\d+(?:\.\d+)?|\S", re.sub(r"\\(text|code)\{([^}]*)\}", lambda m: f"\\{m[1]}{{{m[2].replace(' ', '␣')}}}", tex))
    at = 0

    def group():
        nonlocal at
        if parts[at] != "{":
            return atom()
        at += 1
        out = row("}")
        at += 1
        return f"<mrow>{out}</mrow>"

    def raw():
        nonlocal at
        end = parts.index("}", at)
        out = "".join(parts[at + 1 : end])
        at = end + 1
        return html.escape(out).replace('␣', chr(160))

    def atom():
        nonlocal at
        p = parts[at]
        at += 1
        if p == "{":
            at -= 1
            return group()
        if p[0] == "\\":
            n = p[1:]
            if n == "frac":
                return f"<mfrac>{group()}{group()}</mfrac>"
            if n == "sqrt":
                return f"<msqrt>{group()}</msqrt>"
            if n in ("hat", "bar", "dot"):
                return f'<mover accent="true">{group()}<mo>{dict(hat="^", bar="¯", dot="˙")[n]}</mo></mover>'
            if n in ("text", "code"):
                return f'<mtext{" class=code" if n == "code" else ""}>{raw()}</mtext>'
            if n in (",", ";"):
                return f'<mspace width="{0.25 if n == "," else 1}em"/>'
            if n in GREEK:
                return f"<mi>{GREEK[n]}</mi>"
            if n in WORDS:
                return f'<mi mathvariant="normal">{n}</mi><mspace width=".12em"/>'
            return f"<mo>{SIGNS[n]}</mo>"
        if p[0].isdigit():
            return f"<mn>{p}</mn>"
        if p.isalpha():
            return f"<mi>{p}</mi>"
        return f"<mo>{'−' if p == '-' else html.escape(p)}</mo>"

    def row(stop=None):
        nonlocal at
        out = []
        while at < len(parts) and parts[at] != stop:
            wide = parts[at] in ("\\sum", "\\prod", "\\max", "\\min")
            base, low, high = atom(), None, None
            while at < len(parts) and parts[at] in "_^":
                what = parts[at]
                at += 1
                if what == "_":
                    low = group()
                else:
                    high = group()
            if low is None and high is None:
                out.append(base)
                continue
            base = f"<mrow>{base}</mrow>"
            kind = ("under", "over", "underover") if wide and block else ("sub", "sup", "subsup")
            out.append(f"<m{kind[2]}>{base}{low}{high}</m{kind[2]}>" if low and high else f"<m{kind[0]}>{base}{low}</m{kind[0]}>" if low else f"<m{kind[1]}>{base}{high}</m{kind[1]}>")
        return "".join(out)

    return f'<math{" display=" + chr(34) + "block" + chr(34) if block else ""}><mrow>{row()}</mrow></math>'


m = maths


def eq(*lines, where=()):
    """One formula or a few steps, and what its letters stand for: (letter, meaning)."""
    key = "".join(f"<div><dt>{maths(a)}</dt><dd>{b}</dd></div>" for a, b in where)
    return f'<div class="eq">{"".join(maths(x, True) for x in lines)}{f"<dl>{key}</dl>" if key else ""}</div>'


KEYS = {
    "c": "static double int void for if else return const while do struct typedef enum uint64_t int32_t double float",
    "ts": "const let for if else return export function new of while type class import from continue break Infinity null",
    "js": "const let for if else return export function new of while class import from continue break Infinity null",
    "python": "def for if else elif return import from in not and or lambda with while None True False class nonlocal global as",
}


def paint(line, lang):
    note = r"#.*" if lang == "python" else r"/\*.*?(?:\*/|$)|//.*"
    rx = re.compile(rf"(?P<c>{note})|(?P<s>'[^']*'|\"[^\"]*\"|`[^`]*`)|(?P<m>\b\d[\d_.]*(?:e-?\d+)?\b)|(?P<k>\b(?:{'|'.join(KEYS[lang].split())})\b)|(?P<nf>\b[A-Za-z_]\w*(?=\())")
    out, at = "", 0
    for x in rx.finditer(line):
        out += html.escape(line[at : x.start()], False) + f'<span class="{x.lastgroup}">{html.escape(x[0], False)}</span>'
        at = x.end()
    return out + html.escape(line[at:], False)


def source(path, begin, end=None, lines=1):
    """The lines of a file from the first one that holds `begin`, up to the one that holds `end`, or a number of lines."""
    text = (ROOT / path).read_text().splitlines()
    a = next((i for i, x in enumerate(text) if begin in x), None)
    if a is None:
        raise ValueError(f"{path} no longer holds: {begin}")
    b = a + lines if end is None else next((i for i in range(a, len(text)) if end in text[i] and i >= a), None)
    if b is None:
        raise ValueError(f"{path} no longer holds, after {begin}: {end}")
    return a + 1, text[a : b if end is None else b + 1]


def snippet(path, begin, end=None, lines=1):
    first, body = source(path, begin, end, lines)
    lang = {".c": "c", ".ts": "ts", ".js": "js", ".py": "python"}[Path(path).suffix]
    left = min(len(x) - len(x.lstrip()) for x in body if x.strip())
    rows = "".join(f'<span class="line"><span class="ln">{first + i}</span>{paint(x[left:], lang)}</span>' for i, x in enumerate(body))
    return f'<div class="code"><header><b>{path}</b><span class="lang">line {first}</span><button type="button">Copy</button></header><pre><code>{rows}</code></pre></div>'


def constant(path, pattern):
    """A number as it stands in the source."""
    x = re.search(pattern, (ROOT / path).read_text())
    if not x:
        raise ValueError(f"{path} no longer holds {pattern}")
    return x[1]


def live(name, title, inputs, outputs):
    """A formula to play with; src/lib/live.js does the sums. inputs: id, label, low, high, step, start. outputs: id, label."""
    ctl = "".join(f'<label>{b} <output data-of="{a}"></output><input type="range" name="{a}" min="{lo}" max="{hi}" step="{st}" value="{v}" aria-label="{html.escape(b)}"></label>' for a, b, lo, hi, st, v in inputs)
    out = "".join(f'<div><b data-out="{a}">·</b><span>{b}</span></div>' for a, b in outputs)
    return f'<div class="live" data-live="{name}"><header>{title}</header><div class="ctl">{ctl}</div><div class="outs">{out}</div></div>'
