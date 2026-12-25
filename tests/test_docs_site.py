"""The public site is the SvelteKit app in deployment-documentation/app; its own link check runs before it is published.
Its sources may not name a person, an account, a private repository or a local path."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "deployment-documentation"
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


def test_no_private_name_account_or_local_path_in_the_site():
    hits = []
    for path in DOCS.rglob("*"):
        if not path.is_file() or "screenshots" in path.parts or "__pycache__" in path.parts or path.suffix not in TEXT_SUFFIXES:
            continue
        if APP in path.parents and NOT_SOURCE & set(path.relative_to(APP).parts):
            continue
        text = path.read_text(errors="ignore")
        hits += [f"{path.relative_to(ROOT)}: {needle}" for needle in FORBIDDEN if needle in text]
    assert hits == []


def test_every_docs_page_of_the_app_has_its_content():
    pages = json.loads((APP / "src/lib/pages.json").read_text())
    slugs = {page["slug"] for page in pages}
    assert slugs == {path.stem for path in (APP / "src/lib/content").glob("*.html")}


def test_the_pages_workflow_publishes_the_app():
    workflow = (ROOT / ".github/workflows/pages.yml").read_text()
    assert "path: deployment-documentation/app/build" in workflow


def test_docs_pages_are_the_ones_the_results_file_gives(tmp_path, monkeypatch):
    """green/site.py writes the pages. Hand edits, or new results without a rebuild, show up here."""
    from green import site

    (tmp_path / "content").mkdir()
    monkeypatch.setattr(site, "LIB", tmp_path)
    site.main()
    for path in tmp_path.rglob("*.*"):
        assert path.read_text() == (APP / "src/lib" / path.relative_to(tmp_path)).read_text(), path.name


def test_the_results_file_names_no_junction():
    results = json.loads((ROOT / "green/results.json").read_text())
    assert set(results) <= {"taken", "junctions", "floor", "rows", "steps", "claims", "each", "worse_than_police", "worse_than_actuated", "over_unlimited", "order_changed", "weights_changed", "sumo"}
    assert all(len(row) == 4 for row in results["each"])
