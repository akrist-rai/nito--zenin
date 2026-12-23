"""The public site is the SvelteKit app in deployment-documentation/app; its own link check runs before it is published.
The previous static site stays in deployment-documentation/site as the way back, so its links must keep working.
Neither site nor their sources may name a person, an account, a private repository or a local path."""

import json
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "deployment-documentation"
SITE = DOCS / "site"
APP = DOCS / "app"
NOT_SOURCE = {"node_modules", ".svelte-kit", "build", "single"}  # made by npm inside app/, never tracked

# Built at run time so this file never holds the strings it forbids.
FORBIDDEN = [
    "/run/" + "media",
    "/home/" + "akrist",
    "akrist" + "-rai",
    "@" + "gmail",
    "nito-zenin-" + "collector",
]
TEXT_SUFFIXES = {".html", ".css", ".js", ".json", ".py", ".md", ".svg", ".txt", ".csv", ".svelte", ".mjs"}


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.found: list[tuple[str, str]] = []

    def handle_starttag(self, tag, attrs):
        for name, value in attrs:
            if name in ("href", "src") and value:
                self.found.append((name, value))


def pages() -> list[Path]:
    return sorted(SITE.glob("*.html"))


def test_the_site_has_an_index_and_every_page_has_a_title():
    assert (SITE / "index.html").is_file()
    assert len(pages()) >= 10
    for page in pages():
        assert re.search(r"<title>[^<]+</title>", page.read_text()), page.name


def test_internal_links_resolve_and_none_starts_at_the_site_root():
    for page in pages():
        parser = Links()
        parser.feed(page.read_text())
        for name, value in parser.found:
            parts = urlsplit(value)
            if parts.scheme or value.startswith(("#", "mailto:", "data:", "javascript:", "//")):
                continue
            assert not value.startswith("/"), f"{page.name}: {name}={value} breaks under a Pages sub-path"
            target = (page.parent / unquote(parts.path)).resolve() if parts.path else page
            assert SITE.resolve() in target.parents or target == SITE.resolve(), f"{page.name}: {value} leaves the site"
            assert target.exists(), f"{page.name}: {name}={value} does not exist"


def test_in_page_anchors_exist():
    for page in pages():
        text = page.read_text()
        ids = set(re.findall(r'\bid="([^"]+)"', text))
        for anchor in re.findall(r'href="#([^"]+)"', text):
            assert anchor in ids, f"{page.name}: #{anchor} has no target"


def test_no_page_loads_a_remote_script_stylesheet_or_font():
    for page in pages():
        parser = Links()
        parser.feed(page.read_text())
        remote = [v for n, v in parser.found if re.match(r"https?://", v) and (n == "src" or v.endswith((".css", ".js", ".woff2")))]
        assert remote == [], f"{page.name} loads {remote}"


def test_no_private_name_account_or_local_path_in_the_site_or_its_generator():
    hits = []
    for path in DOCS.rglob("*"):
        if not path.is_file() or "screenshots" in path.parts or "__pycache__" in path.parts or path.suffix not in TEXT_SUFFIXES:
            continue
        if APP in path.parents and NOT_SOURCE & set(path.relative_to(APP).parts):
            continue
        text = path.read_text(errors="ignore")
        hits += [f"{path.relative_to(ROOT)}: {needle}" for needle in FORBIDDEN if needle in text]
    assert hits == []


def test_every_docs_page_of_the_app_has_its_content_and_its_old_address():
    pages = json.loads((APP / "src/lib/pages.json").read_text())
    slugs = {page["slug"] for page in pages}
    assert slugs == {path.stem for path in (APP / "src/lib/content").glob("*.html")}
    # every page of the previous site has a page of the same name to forward to (index.html is now the landing page)
    assert {path.stem for path in SITE.glob("*.html")} - {"index"} == slugs - {"docs"}


def test_the_pages_workflow_publishes_the_app():
    workflow = (ROOT / ".github/workflows/pages.yml").read_text()
    assert "path: deployment-documentation/app/build" in workflow
