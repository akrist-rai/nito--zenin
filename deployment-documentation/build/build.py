#!/usr/bin/env python3
"""Build the Nito Zenin deployment documentation into ../site (static HTML, no runtime dependencies).

    python build.py            # render every page in pages/
Needs: pygments (build time only).  Brand assets come from make_brand.py.
"""
import html
import importlib
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from lib.ui import icon, slugify  # noqa: E402

SITE = HERE.parent / "site"
BUILD_DATE = "22 Dec 2026"

NAV = [
    ("Understand", [("index", "Home", "dot-grid"), ("overview", "Overview", "route"), ("architecture", "Architecture", "layers"),
                    ("stack", "Stack", "container")]),
    ("Engines", [("forecasting", "Forecasting", "graph"), ("coordination", "Coordination", "split"),
                 ("data-pipeline", "Data pipeline", "database")]),
    ("Operate", [("serving-api", "Serving API", "api"), ("deployment", "Deployment", "cloud"), ("benchmarks", "Benchmarks", "flask")]),
    ("Apply", [("applications", "Applications", "bus"), ("comparison", "Comparison", "gauge")]),
    ("Brand", [("brand", "Identity", "junction"), ("brand-color-type", "Color and type", "dot-grid"),
               ("brand-graphics", "Graphics", "chart"), ("brand-voice", "Voice and use", "book")]),
    ("Resources", [("reference", "Reference", "terminal")]),
]
ORDER = [s for _, items in NAV for s, _, _ in items]
LABEL = {s: l for _, items in NAV for s, l, _ in items}
SECTION = {s: g for g, items in NAV for s, _, _ in items}

MODULES = ["index", "overview", "architecture", "stack", "forecasting", "coordination", "data_pipeline", "serving_api",
           "deployment", "benchmarks", "applications", "comparison", "brand", "brand_color_type", "brand_graphics",
           "brand_voice", "reference"]


def nav_html(cur):
    out = []
    for group, items in NAV:
        out.append(f'<div class="navgrp"><h6>{group}</h6>')
        for slug, label, ic in items:
            c = ' aria-current="page"' if slug == cur else ""
            out.append(f'<a href="{slug}.html"{c}>{icon(ic, "")}{label}</a>')
        out.append("</div>")
    return "".join(out)


def add_anchors(body):
    """Give h2/h3 ids and collect them for the table of contents."""
    toc, seen = [], set()

    def sub(m):
        tag, inner = m.group(1), m.group(2)
        sid = slugify(inner) or "section"
        base, n = sid, 2
        while sid in seen:
            sid, n = f"{base}-{n}", n + 1
        seen.add(sid)
        toc.append((tag, sid, re.sub(r"<[^>]+>", "", html.unescape(inner))))
        return f'<{tag} id="{sid}">{inner}<a class="anchor" href="#{sid}" aria-label="Link to this section">#</a></{tag}>'

    return re.sub(r"<(h[23])>(.*?)</\1>", sub, body, flags=re.S), toc


def layout(page, body, toc):
    slug = page["slug"]
    title = page["title"]
    hero = page.get("hero")
    section = SECTION.get(slug, "")
    toc_html = ""
    if toc and not hero:
        toc_html = '<aside class="toc" aria-label="On this page"><h6>On this page</h6>' + "".join(
            f'<a class="{"l3" if t == "h3" else ""}" href="#{i}">{html.escape(x)}</a>' for t, i, x in toc) + "</aside>"
    idx = ORDER.index(slug)
    num = f"{idx:02d}"
    head = ""
    if not hero:
        tags = "".join(page.get("tags", []))
        head = (f'<header class="pagehead"><p class="eyebrow">// {num} <span>{html.escape(section)}</span></p>'
                f'<h1 class="title">{title}</h1><p class="lede">{page["lede"]}</p>'
                f'{f"<div class=tags>{tags}</div>" if tags else ""}</header>')
    hero_html = ""
    if hero:
        m = re.search(r"<section class=\"hero\">.*?</section>", body, flags=re.S)
        hero_html, body = m.group(0), body.replace(m.group(0), "")
    desc = html.escape(re.sub(r"<[^>]+>", "", page.get("lede", page.get("desc", "")))[:180])
    cols = {
        "Understand": [("overview", "Overview"), ("architecture", "Architecture"), ("stack", "Stack")],
        "Engines": [("forecasting", "Forecasting"), ("coordination", "Coordination"), ("data-pipeline", "Data pipeline")],
        "Operate": [("serving-api", "Serving API"), ("deployment", "Deployment"), ("benchmarks", "Benchmarks")],
        "Apply": [("applications", "Applications"), ("comparison", "Comparison"), ("reference", "Reference")],
    }
    foot_cols = "".join(f'<div><h5>{k}</h5>' + "".join(f'<a href="{s}.html">{l}</a>' for s, l in v) + "</div>" for k, v in cols.items())
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(re.sub(r"<[^>]+>", "", title))} · Nito Zenin deployment documentation</title>
<meta name="description" content="{desc}"><meta name="theme-color" content="#1100FF">
<meta property="og:title" content="{html.escape(re.sub(r"<[^>]+>", "", title))} · Nito Zenin"><meta property="og:description" content="{desc}"><meta property="og:image" content="assets/img/og.png">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="assets/site.css">
</head><body>
<div class="shell">
<aside class="side" id="side">
  <a class="brandlink" href="index.html"><img src="assets/brand/tile-blue.svg" alt=""><span><b>Nito Zenin</b><small>Deployment docs</small></span></a>
  <button class="search" type="button" aria-label="Search the documentation">Search docs <kbd>Ctrl K</kbd></button>
  {nav_html(slug)}
  <div class="sidefoot">Build {BUILD_DATE}<br>17 pages · static · offline</div>
</aside>
<div class="main{" notoc" if not toc_html else ""}">
  <div class="topbar"><button class="menu" type="button">Menu</button><div class="crumb">{html.escape(section)} / <b>{LABEL[slug]}</b></div>
    <nav><a href="comparison.html">Comparison</a><a href="brand.html">Brand</a><a href="reference.html">Reference</a></nav></div>
  {hero_html}<main class="doc" id="content">{head}{body}</main>
  {toc_html}
  <footer class="foot sitefoot"><canvas data-halftone='{{"seed":41,"scale":4,"blobs":3,"boost":.9}}'></canvas><div class="ghostword" aria-hidden="true">Nito Zenin</div>
    <div class="cols"><div><img class="mk" src="assets/brand/tile-white.svg" alt=""><h4>Nito Zenin</h4><div class="tag">Route as one.</div></div>{foot_cols}</div>
    <div class="legal"><span>© 2026 Nito Zenin · Deployment documentation</span><span>Static build · {BUILD_DATE}</span><span><a href="brand.html" style="display:inline;padding:0">Brand</a> · <a href="reference.html" style="display:inline;padding:0">Reference</a></span></div>
  </footer>
</div></div>
<div class="modal" role="dialog" aria-modal="true" aria-label="Search"><div class="box"><input type="text" placeholder="Search modules, endpoints, metrics" aria-label="Search"><ul></ul></div></div>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><filter id="rough" x="-3%" y="-3%" width="106%" height="106%"><feTurbulence type="fractalNoise" baseFrequency="0.028" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.4" xChannelSelector="R" yChannelSelector="G"/></filter></defs></svg>
{open(SITE / "assets" / "brand" / "icons.svg").read()}
<script src="assets/search-index.js"></script><script src="assets/site.js"></script>
</body></html>"""


def main():
    pages = []
    for m in MODULES:
        try:
            mod = importlib.import_module(f"pages.{m}")
        except ModuleNotFoundError as e:
            if e.name != f"pages.{m}":
                raise
            print("  (skipped, not written yet):", m)
            continue
        page = dict(mod.PAGE)
        page["body_fn"] = mod.body
        pages.append(page)
    index = []
    for page in pages:
        body, toc = add_anchors(page["body_fn"]())
        html_out = layout(page, body, toc)
        (SITE / f'{page["slug"]}.html').write_text(html_out)
        text = re.sub(r"\s+", " ", html.unescape(re.sub(r"<(script|style|svg)[^>]*>.*?</\1>", " ", body, flags=re.S)))
        text = re.sub(r"<[^>]+>", " ", text)
        text = re.sub(r"\s+", " ", text).strip()
        index.append({"t": re.sub(r"<[^>]+>", "", page["title"]), "s": SECTION[page["slug"]], "u": f'{page["slug"]}.html',
                      "h": " ".join(x for _, _, x in toc), "x": text[:600]})
        print(f'  {page["slug"]:<18} {len(html_out)//1024:>4} KB   {len(toc)} headings')
    (SITE / "assets" / "search-index.js").write_text("window.NZ_INDEX=" + json.dumps(index, ensure_ascii=False) + ";")
    print(f"built {len(pages)} pages")


if __name__ == "__main__":
    main()
