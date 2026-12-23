"""The starter of the map app: says what is missing, and leaves nothing running."""

import os
import subprocess
import sys
import time
from pathlib import Path

from scripts.map_app import keep, missing, stale

ROOT = Path(__file__).resolve().parent.parent


def test_names_the_missing_streets_and_exits_1(tmp_path):
    done = subprocess.run([sys.executable, "scripts/map_app.py"], cwd=ROOT, env=os.environ | {"STREETS_DIR": str(tmp_path)}, capture_output=True, text=True, timeout=20)
    assert done.returncode == 1
    assert "python -m india.streets bengaluru" in done.stderr


def test_a_city_with_streets_is_enough(tmp_path):
    (tmp_path / "bengaluru.streets").write_bytes(b"")
    assert not [m for m in missing(tmp_path) if "streets" in m]


def test_a_build_is_stale_when_a_source_is_newer(tmp_path):
    source, built = tmp_path / "lib", tmp_path / "BUILD_ID"
    source.mkdir()
    (source / "a.ts").write_text("1")
    assert stale(built, [source])
    built.write_text("x")
    os.utime(source / "a.ts", (1, 1))
    assert not stale(built, [source])
    os.utime(source / "a.ts", (time.time() + 60,) * 2)
    assert stale(built, [source])


def test_when_one_ends_the_others_are_stopped_with_all_they_started(tmp_path):
    # the long one starts a child of its own, as Next.js does
    child = "import subprocess, sys, time; p = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)']); open('pid', 'w').write(str(p.pid)); time.sleep(60)"
    short = "import os, time\nwhile not os.path.exists('pid') or not open('pid').read(): time.sleep(.05)"
    began = time.time()
    assert keep([("long", [sys.executable, "-c", child], tmp_path, None), ("short", [sys.executable, "-c", short], tmp_path, None)]) == 1
    assert time.time() - began < 10
    pid = int((tmp_path / "pid").read_text())
    state = Path(f"/proc/{pid}/stat")
    assert not state.exists() or state.read_text().split()[2] == "Z"
