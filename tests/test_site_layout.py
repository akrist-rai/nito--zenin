"""The guide and planner are one Koa + Svelte + Bun app in nito-zenin/. The Next, Astryx and Vite sources are gone,
the Python service stays, the app workflow checks the new app, and Pages publishes the documentation site."""

import ast
import json
import re
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "nito-zenin"
WORKFLOW = ROOT / ".github/workflows/docs.yml"


def tracked_files(prefix: str, root: Path = ROOT) -> list[str]:
    """Files under `prefix` that git tracks in `root` (untracked leftovers are not listed)."""
    out = subprocess.run(["git", "ls-files", "--", prefix], cwd=root, capture_output=True, text=True, check=True).stdout
    return out.splitlines()


def assert_site_moved(root: Path = ROOT, lister=tracked_files) -> None:
    left = lister("site/", root)
    assert left == [], f"site/ was moved into nito-zenin/; tracked files remain: {left[:5]}"


# Old sources (paths inside nito-zenin/) that must not come back.
GONE = [
    "next.config.mjs", "package-lock.json", "src/astryx-themes.ts", "src/themes", "src/app", "src/components",
    "scripts/dev.mjs", "scripts/serve.mjs", "tools/sync-decision-log.mjs", "web/vite.config.js", "public",
    "web/index.html", "web/lab.html", "web/main.js", "web/lab.js", "web/replay.js", "web/trip.js", "web/signals.js",
    "web/savings.js", "web/package.json", "web/package-lock.json", "web/style.css", "web/lab.css", "web/base.css",
    "reference/legacy/components", "reference/legacy/app",
]


def test_old_next_astryx_and_vite_sources_are_gone():
    assert [p for p in GONE if (APP / p).exists()] == []
    assert [p.name for p in (APP / "web").glob("*.js")] == []
    assert [p.name for p in (APP / "web").glob("*.html")] == []
    if not (ROOT / ".git").exists():
        pytest.skip("not a git checkout, so tracked files cannot be listed")
    assert_site_moved(ROOT)


def test_the_python_service_and_replay_code_stay():
    for name in ("server.py", "coordination.py"):
        assert (APP / "web" / name).is_file()
    assert (ROOT / "controllers/replay.py").is_file()


def test_package_is_a_svelte_koa_bun_app_with_no_react_next_or_astryx():
    package = json.loads((APP / "package.json").read_text())
    names = set(package.get("dependencies", {})) | set(package.get("devDependencies", {}))
    assert {"svelte", "koa", "@sveltejs/kit", "@sveltejs/adapter-static"} <= names
    assert [n for n in names if n in ("next", "react", "react-dom") or n.startswith("@astryxdesign") or "stylex" in n] == []
    for script in ("dev", "build", "start", "test", "check"):
        assert script in package["scripts"], script
    assert (APP / "bun.lock").is_file()
    assert not (APP / "tsconfig.json").read_text().count('"next"')


def test_generated_files_are_built_before_dev_build_and_test():
    package = json.loads((APP / "package.json").read_text())
    for hook in ("predev", "prebuild", "pretest"):
        assert "build:content" in package["scripts"].get(hook, ""), hook
    ignored = (ROOT / ".gitignore").read_text() + (APP / ".gitignore").read_text()
    assert "src/lib/generated" in ignored


def test_workflow_checks_the_bun_app_and_does_not_publish_it():
    text = WORKFLOW.read_text()
    assert "oven-sh/setup-bun@v2" in text
    assert "cache: npm" not in text and "package-lock.json" not in text
    # the old variable is named once, as the fallback for PLANNER_URL; no old build setting survives
    assert text.replace("vars.NEXT_PUBLIC_APP_URL", "").count("NEXT_PUBLIC") == 0 and "astryx" not in text.lower()
    assert "actions/setup-node" in text and re.search(r"node-version: ['\"]?(22\.(1[7-9]|[2-9]\d)|2[3-9]|[3-9]\d)", text)
    for step in ("bun install --frozen-lockfile", "bun test", "bun run check", "bun run build"):
        assert re.search(rf"run: {re.escape(step)}\s*$", text, re.M), step
    assert "BASE_PATH: /nito--zenin" in text
    assert re.search(r"NUMBERS_SOURCE_ROOT: \$\{\{ github\.workspace \}\}", text)
    assert "working-directory: nito-zenin" in text
    # the documentation site, not this app, is what GitHub Pages serves
    assert "upload-pages-artifact" not in text and "deploy-pages" not in text and "pages: write" not in text
    paths = re.search(r"paths: \[(.*?)\]", text).group(1)
    for path in ("nito-zenin/**", "decision.md", ".github/workflows/docs.yml"):
        assert f"'{path}'" in paths, path


def test_pages_publishes_the_documentation_site():
    text = (ROOT / ".github/workflows/pages.yml").read_text()
    assert "path: deployment-documentation/app/build" in text
    assert "actions/upload-pages-artifact" in text and "actions/deploy-pages" in text
    assert "BASE_PATH: /nito--zenin" in text and "working-directory: deployment-documentation/app" in text
    # nothing is published unless the types and every link of the build are right, and the build has no map app (D77)
    steps = [text.index(f"run: {step}") for step in ("bun install --frozen-lockfile --ignore-scripts", "bun run check\n", "bun run build", "bun run check:public", "bun run check:links")]
    assert steps == sorted(steps) and steps[-1] < text.index("actions/upload-pages-artifact")
    assert "nito-zenin/build" not in text
    paths = re.search(r"paths: \[(.*?)\]", text).group(1)
    for path in ("deployment-documentation/app/**", ".github/workflows/pages.yml"):
        assert f"'{path}'" in paths, path
    assert (ROOT / "deployment-documentation/app/bun.lock").is_file()


def files_read_by_this_module() -> set[str]:
    """Every repository path this module builds from ROOT, APP or WORKFLOW (found in its own source) plus the GONE paths."""
    tree = ast.parse(Path(__file__).read_text())
    bases = {"ROOT": "", "APP": "nito-zenin", "WORKFLOW": ".github/workflows/docs.yml"}
    found: set[str] = set()

    def chain(node):
        """('ROOT', ['a', 'b']) for ROOT / "a" / "b"; None for anything else."""
        parts: list[str] = []
        while isinstance(node, ast.BinOp) and isinstance(node.op, ast.Div):
            if not (isinstance(node.right, ast.Constant) and isinstance(node.right.value, str)):
                return None
            parts.insert(0, node.right.value)
            node = node.left
        return (node.id, parts) if isinstance(node, ast.Name) and node.id in bases else None

    for node in ast.walk(tree):
        got = chain(node) if isinstance(node, ast.BinOp) else None
        if got and got[1]:
            found.add("/".join(filter(None, [bases[got[0]], *got[1]])))
    found.discard("nito-zenin")  # APP's own definition
    found.discard(".git")  # only asks whether this is a checkout
    found.add(".github/workflows/docs.yml")
    found.update((".github/workflows/pages.yml", "deployment-documentation/app/bun.lock"))
    found.update(f"nito-zenin/{p}" for p in GONE)
    return found


def filter_regex(pattern: str) -> re.Pattern:
    """A GitHub Actions path filter as a regex: ** crosses folders, * does not."""
    out = ""
    i = 0
    while i < len(pattern):
        if pattern.startswith("**", i):
            out += ".*"
            i += 2
        elif pattern[i] == "*":
            out += "[^/]*"
            i += 1
        else:
            out += re.escape(pattern[i])
            i += 1
    return re.compile(out + r"\Z")


def uncovered(paths: set[str], filters: list[str]) -> list[str]:
    """Paths that no filter matches. A folder is covered when a filter matches something below it."""
    regexes = [(f, filter_regex(f)) for f in filters]
    missing = []
    for path in sorted(paths):
        below = path.rstrip("/") + "/"
        if not any(r.match(path) or f.startswith(below) for f, r in regexes):
            missing.append(path)
    return missing


def workflow_filters(event: str) -> list[str]:
    text = (ROOT / ".github/workflows/python.yml").read_text()
    block = re.search(rf"^  {event}:\n    paths: \[(.*?)\]", text, re.M | re.S)
    assert block, event
    return re.findall(r"'([^']+)'", block.group(1))


# Files read by tests that the AST scan above cannot see, because the path is a plain string or lives in another module:
# the layout test lists tracked files under site/, and test_map_application.py reads the overview maps from the app's static folder.
OTHER_READS = {"site/package.json", "nito-zenin/static/maps/bengaluru-day.webp"}


def test_python_workflow_runs_when_a_file_this_module_reads_changes():
    reads = files_read_by_this_module()
    assert {"docs/learning/trip-planner.md", "nito-zenin/package.json", ".gitignore", "nito-zenin/.gitignore"} <= reads
    for event in ("push", "pull_request"):
        assert uncovered(reads | OTHER_READS, workflow_filters(event)) == [], event


def test_coverage_check_reports_a_file_the_filters_miss():
    reads = files_read_by_this_module()
    filters = workflow_filters("push")
    assert uncovered(reads, [f for f in filters if f != "docs/learning/trip-planner.md"]) == ["docs/learning/trip-planner.md"]
    assert uncovered(reads, [f for f in filters if f != "nito-zenin/package.json"]) == ["nito-zenin/package.json"]
    # the two entries the string-built reads need: dropping either one is reported, in both events
    for event in ("push", "pull_request"):
        filters = workflow_filters(event)
        assert uncovered(OTHER_READS, [f for f in filters if f != "site/**"]) == ["site/package.json"], event
        assert uncovered(OTHER_READS, [f for f in filters if f != "nito-zenin/static/**"]) == ["nito-zenin/static/maps/bengaluru-day.webp"], event


def test_tracked_site_files_fail_and_untracked_leftovers_pass(tmp_path):
    with pytest.raises(AssertionError, match="tracked files remain"):
        assert_site_moved(ROOT, lister=lambda prefix, root: ["site/package.json"])  # a stand-in for a tracked file
    assert_site_moved(ROOT, lister=lambda prefix, root: [])
    # a real scratch repository: an untracked leftover passes, the same file once added (staged, never committed) fails
    run = lambda *a: subprocess.run(["git", *a], cwd=tmp_path, check=True, capture_output=True)
    run("init", "-q")
    (tmp_path / "site").mkdir()
    (tmp_path / "site/leftover.txt").write_text("x")
    assert tracked_files("site/", tmp_path) == []
    assert_site_moved(tmp_path)
    run("add", "-f", "site/leftover.txt")
    assert tracked_files("site/", tmp_path) == ["site/leftover.txt"]
    with pytest.raises(AssertionError, match="tracked files remain"):
        assert_site_moved(tmp_path)


def test_the_trip_planner_guide_names_only_current_settings_and_checks():
    text = (ROOT / "docs/learning/trip-planner.md").read_text()
    assert "VITE_GUIDE_URL" not in text and "NEXT_PUBLIC" not in text
    assert "PLANNER_URL" in text and "BASE_PATH" in text
    assert "bun scripts/overflow.ts" in text


def test_app_workflow_reads_no_repository_variable_and_readme_says_what_pages_serves():
    assert "vars." not in WORKFLOW.read_text(), "the app is not published, so no repository variable is needed"
    readme = (APP / "README.md").read_text()
    assert "deployment-documentation" in readme and "PLANNER_URL" in readme
    assert "Before merging, set the repository variable" not in readme
