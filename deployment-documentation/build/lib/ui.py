"""HTML helpers: highlighted code from real source files, metrics, callouts, tables, cards."""
import html
import re
from pathlib import Path

from pygments import lex
from pygments.lexers import get_lexer_by_name

SRC = Path(__file__).resolve().parent.parent / "src"
esc = html.escape

_CLS = {}


def _cls(tok):
    """Pygments short class for a token type (k, nf, s, ...)."""
    if tok in _CLS:
        return _CLS[tok]
    from pygments.token import STANDARD_TYPES
    t = tok
    while t not in STANDARD_TYPES and t.parent is not None:
        t = t.parent
    _CLS[tok] = STANDARD_TYPES.get(t, "")
    return _CLS[tok]


def highlight_lines(text, lang):
    from pygments.util import ClassNotFound
    lang = {"jsonc": "javascript", "env": "ini", "dockerfile": "docker"}.get(lang, lang)
    try:
        lex_ = get_lexer_by_name(lang, stripnl=False)
    except ClassNotFound:
        lex_ = get_lexer_by_name("text", stripnl=False)
    lines, cur = [], ""
    for tok, val in lex(text, lex_):
        c = _cls(tok)
        parts = val.split("\n")
        for i, part in enumerate(parts):
            if part:
                cur += f'<span class="{c}">{esc(part)}</span>' if c else esc(part)
            if i < len(parts) - 1:
                lines.append(cur)
                cur = ""
    if cur:
        lines.append(cur)
    return lines


def source(path, start=None, end=None, dedent=True):
    """Return (text, first_line_no) of src/<path> between marker strings (end inclusive)."""
    lines = (SRC / path).read_text().split("\n")
    a, b = 0, len(lines)
    if start is not None:
        a = next(i for i, l in enumerate(lines) if start in l)
    if end is not None:
        if isinstance(end, tuple):          # (text, nth occurrence after start)
            hits = [i for i in range(a + 1, len(lines)) if end[0] in lines[i]]
            b = hits[end[1] - 1] + 1
        else:
            b = next(i for i in range(a + 1, len(lines)) if end in lines[i]) + 1
    chunk = lines[a:b]
    while chunk and not chunk[-1].strip():
        chunk.pop()
    if dedent:
        ind = min((len(l) - len(l.lstrip()) for l in chunk if l.strip()), default=0)
        chunk = [l[ind:] for l in chunk]
    return "\n".join(chunk), a + 1


def code_block(text, lang="python", title="", first=1, hl=(), numbers=True, impact_html=""):
    lines = highlight_lines(text, lang)
    out = []
    for i, l in enumerate(lines):
        n = first + i
        ln = f'<span class="ln">{n}</span>' if numbers else ""
        cls = "line hl" if n in hl else "line"
        out.append(f'<span class="{cls}">{ln}{l or " "}</span>')
    body = "".join(out)
    return (f'<div class="code"><header><b>{esc(title)}</b><span class="lang">{esc(lang)}</span>'
            f'<button type="button">Copy</button></header><pre><code>{body}</code></pre></div>')


def code(path, start=None, end=None, lang=None, title=None, hl=(), numbers=True):
    text, first = source(path, start, end)
    lang = lang or {"py": "python", "yml": "yaml", "yaml": "yaml", "txt": "text"}.get(path.rsplit(".", 1)[-1], "text")
    last = first + text.count("\n")
    t = title or f"{path}  ·  L{first}–{last}"
    return code_block(text, lang, t, first, hl, numbers)


def snippet(path, start, end, what, impact, title=None, hl=(), lang=None):
    """A real source excerpt with 'what it does' and 'impact on the app' panels."""
    return (f'<div class="snippet">{code(path, start, end, lang=lang, title=title, hl=hl)}'
            f'<div class="why"><div><b>What it does</b>{what}</div><div><b>Impact on the app</b>{impact}</div></div></div>')


def sh(text, title="shell"):
    return code_block(text.strip("\n"), "bash", title, numbers=False)


def snip(text, lang, title, hl=()):
    return code_block(text.strip("\n"), lang, title, numbers=False, hl=hl)


def chip(kind, label=None):
    return f'<span class="chip {kind}">{label or kind.replace("-", " ")}</span>'


def metrics(items, dark_first=False):
    """items: (value, unit, label, status or None)"""
    out = ['<div class="metrics">']
    for i, it in enumerate(items):
        v, u, l, s = (list(it) + [None] * 4)[:4]
        small = f"<small>{u}</small>" if u else ""
        out.append(f'<div class="metric{" dark" if dark_first and i == 0 else ""}"><div class="v">{v}{small}</div>'
                   f'<div class="l">{l}</div>{chip(s) if s else ""}</div>')
    out.append("</div>")
    return "".join(out)


def callout(title, body, kind=""):
    return f'<div class="callout {kind}"><b>{title}</b>{body}</div>'


def table(head, rows, num_cols=(), caption=None, hi=()):
    h = "".join(f'<th class="{"num" if i in num_cols else ""}">{c}</th>' for i, c in enumerate(head))
    b = []
    for ri, r in enumerate(rows):
        cells = "".join(f'<td class="{"num" if i in num_cols else ""}">{c}</td>' for i, c in enumerate(r))
        b.append(f'<tr class="{"hi" if ri in hi else ""}">{cells}</tr>')
    cap = f"<caption>{caption}</caption>" if caption else ""
    return f'<div class="tablewrap"><table>{cap}<thead><tr>{h}</tr></thead><tbody>{"".join(b)}</tbody></table></div>'


def icon(name, cls="ic"):
    return f'<svg class="{cls}" aria-hidden="true"><use href="#i-{name}"/></svg>'


def card(title, body, kicker=None, ic=None, href=None, cls=""):
    k = f'<div class="k">{kicker}</div>' if kicker else ""
    i = icon(ic) if ic else ""
    if href:
        return f'<a class="card link {cls}" href="{href}">{i}{k}<h4>{title}</h4>{body}<div class="go">Open →</div></a>'
    return f'<div class="card {cls}">{i}{k}<h4>{title}</h4>{body}</div>'


def grid(cols, *cards):
    return f'<div class="grid c{cols}">{"".join(cards)}</div>'


def steps(*items):
    return '<ol class="steps">' + "".join(f"<li>{i}</li>" for i in items) + "</ol>"


def figure(svg, caption, label="FIG", dark=False, wide=False):
    return (f'<figure class="{"dark" if dark else ""}"><div class="stage">{svg}</div>'
            f'<figcaption><b>{label}</b>{caption}</figcaption></figure>')


def slugify(s):
    s = re.sub(r"<[^>]+>", "", s)
    return re.sub(r"[^a-z0-9]+", "-", html.unescape(s).lower()).strip("-")
