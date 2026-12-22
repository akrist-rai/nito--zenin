"""The guide and planner are one Koa + Svelte + Bun app in nito-zenin/. The Next, Astryx and Vite sources are gone,
the Python service stays, and the Pages workflow builds the new app."""

import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "nito-zenin"
WORKFLOW = ROOT / ".github/workflows/docs.yml"


def test_old_next_astryx_and_vite_sources_are_gone():
    gone = [
        "next.config.mjs", "package-lock.json", "src/astryx-themes.ts", "src/themes", "src/app", "src/components",
        "scripts/dev.mjs", "scripts/serve.mjs", "tools/sync-decision-log.mjs", "web/vite.config.js", "public",
        "web/index.html", "web/lab.html", "web/main.js", "web/lab.js", "web/replay.js", "web/trip.js", "web/signals.js",
        "web/savings.js", "web/package.json", "web/package-lock.json", "web/style.css", "web/lab.css", "web/base.css",
        "reference/legacy/components", "reference/legacy/app",
    ]
    assert [p for p in gone if (APP / p).exists()] == []
    assert [p.name for p in (APP / "web").glob("*.js")] == []
    assert [p.name for p in (APP / "web").glob("*.html")] == []
    tracked = subprocess.run(["git", "ls-files", "site/"], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    assert tracked == "", "site/ was moved into nito-zenin/; no tracked file may remain there"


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


def test_workflow_builds_with_bun_and_publishes_the_build_folder():
    text = WORKFLOW.read_text()
    assert "oven-sh/setup-bun@v2" in text
    assert "cache: npm" not in text and "package-lock.json" not in text
    assert "NEXT_PUBLIC" not in text and "astryx" not in text.lower()
    assert "actions/setup-node" in text and re.search(r"node-version: ['\"]?(22\.(1[7-9]|[2-9]\d)|2[3-9]|[3-9]\d)", text)
    for step in ("bun install --frozen-lockfile", "bun test", "bun run check", "bun run build"):
        assert re.search(rf"run: {re.escape(step)}\s*$", text, re.M), step
    assert "BASE_PATH: /nito--zenin" in text
    assert re.search(r"NUMBERS_SOURCE_ROOT: \$\{\{ github\.workspace \}\}", text)
    assert "touch build/.nojekyll" in text
    assert "path: nito-zenin/build" in text
    assert "working-directory: nito-zenin" in text
    paths = re.search(r"paths: \[(.*?)\]", text).group(1)
    for path in ("nito-zenin/**", "decision.md", ".github/workflows/docs.yml"):
        assert f"'{path}'" in paths, path


def test_python_workflow_runs_when_a_file_this_module_reads_changes():
    text = (ROOT / ".github/workflows/python.yml").read_text()
    for event in ("push", "pull_request"):
        block = re.search(rf"^  {event}:\n    paths: \[(.*?)\]", text, re.M | re.S)
        assert block, event
        paths = block.group(1)
        for path in (
            ".github/workflows/docs.yml", "nito-zenin/package.json", "nito-zenin/tsconfig.json", "nito-zenin/bun.lock",
            ".gitignore", "nito-zenin/.gitignore", "nito-zenin/src/**", "nito-zenin/web/**", "nito-zenin/public/**",
            "nito-zenin/reference/**", "nito-zenin/scripts/**", "nito-zenin/tools/**", "nito-zenin/*.mjs", "nito-zenin/package-lock.json",
        ):
            assert f"'{path}'" in paths, f"{event} filter lacks {path}"


def test_the_trip_planner_guide_names_only_current_settings_and_checks():
    text = (ROOT / "docs/learning/trip-planner.md").read_text()
    assert "VITE_GUIDE_URL" not in text and "NEXT_PUBLIC" not in text
    assert "PLANNER_URL" in text and "BASE_PATH" in text
    assert "bun scripts/overflow.ts" in text
