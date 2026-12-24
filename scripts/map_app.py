"""Start the map app on this computer: the speed writer, the route server and the page.

    python scripts/map_app.py

Then open http://localhost:5190/map. Ctrl+C stops all three. Only this computer can reach them.
Needs Bun, Node and the streets of at least one city: python -m india.streets bengaluru
The buildings are optional: python -m india.buildings bengaluru
STREETS_DIR, INDIA_DIR and BUILDINGS_DIR name other folders than output/streets, output/india and output/buildings.
"""

import argparse
import importlib.util
import os
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SERVER, PAGE = ROOT / "route-server", ROOT / "deployment-documentation/app"
ROUTES = 3030  # the page asks for routes here, see vite.config.js


def missing(streets, ports=()):
    """One sentence for each thing that has to be there first."""
    out = [f"{name} is not installed: {where}" for name, where in (("bun", "https://bun.sh"), ("node", "https://nodejs.org")) if not shutil.which(name)]
    if any(importlib.util.find_spec(name) is None for name in ("numpy", "scipy", "requests")):
        out.append("Python packages are missing: pip install -r requirements-india.txt")
    if not list(Path(streets).glob("*.streets")):
        out.append(f"no city has streets in {streets}: python -m india.streets bengaluru")
    out += [f"packages are missing: cd {folder.relative_to(ROOT)} && bun install" for folder in (SERVER, PAGE) if not (folder / "node_modules").is_dir()]
    for port in ports:
        with socket.socket() as s:
            if s.connect_ex(("127.0.0.1", port)) == 0:
                out.append(f"port {port} is taken. Is the map app already running?")
    return out


def stale(target, sources):
    """Is a built file missing, or older than what it is built from?"""
    if not target.exists():
        return True
    files = [f for s in sources for f in (s.rglob("*") if s.is_dir() else [s]) if f.is_file()]
    return max(f.stat().st_mtime for f in files) > target.stat().st_mtime


def keep(commands, ready=lambda: None):
    """Run commands, each as (name, words, folder, environment), until one ends or Ctrl+C. Then stop the rest."""
    running = []
    try:
        for name, words, folder, env in commands:
            running.append((name, subprocess.Popen(words, cwd=folder, env=env, start_new_session=True)))
        ready()
        while True:
            for name, process in running:
                if process.poll() is not None:
                    print(f"{name} has ended, so the rest is stopped too", flush=True)
                    return 1
            time.sleep(0.3)
    except KeyboardInterrupt:
        return 0
    finally:
        for sign in (signal.SIGTERM, signal.SIGKILL):
            for _, process in running:
                try:
                    os.killpg(process.pid, sign)  # with everything it started
                except ProcessLookupError:
                    pass
            end = time.time() + 4
            while time.time() < end and any(p.poll() is None for _, p in running):
                time.sleep(0.05)


def answers(url, seconds=30):
    end = time.time() + seconds
    while time.time() < end:
        try:
            urllib.request.urlopen(url, timeout=2).close()
            return True
        except urllib.error.HTTPError:
            return True
        except OSError:
            time.sleep(0.2)
    return False


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--port", type=int, default=5190, help="port of the page")
    port = parser.parse_args().port
    streets, india, buildings = (Path(os.environ.get(f"{name.upper()}_DIR") or ROOT / "output" / name).resolve() for name in ("streets", "india", "buildings"))
    problems = missing(streets, (ROUTES, port))
    if problems:
        print("\n".join(problems), file=sys.stderr)
        return 1
    signal.signal(signal.SIGTERM, lambda *_: (_ for _ in ()).throw(KeyboardInterrupt()))

    # BASE_PATH and SINGLE make a public build, which has no map
    env = {k: v for k, v in os.environ.items() if k not in ("BASE_PATH", "SINGLE")} | {"NEXT_TELEMETRY_DISABLED": "1", "STREETS_DIR": str(streets), "INDIA_DIR": str(india), "BUILDINGS_DIR": str(buildings)}
    if stale(SERVER / ".next/BUILD_ID", [SERVER / n for n in ("app", "lib", "next.config.ts", "package.json")] + [PAGE / "src/lib/allocation.js"]):
        print("building the route server", flush=True)
        subprocess.run(["bun", "run", "build"], cwd=SERVER, env=env, check=True, stdout=subprocess.DEVNULL)
    print("building the page", flush=True)
    subprocess.run(["bun", "run", "build"], cwd=PAGE, env=env, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    cities = sorted(f.stem for f in streets.glob("*.streets"))
    read = [c for c in cities if (india / c / "snapshot.json").is_file()]
    for c in sorted(set(cities) - set(read)):
        print(f"{c} has no bus readings, its speeds are assumed", flush=True)
    for c in cities:
        if not any((buildings / c).glob("far-*.tile")):
            print(f"{c} has no buildings of its own, plain ones are drawn: python -m india.buildings {c}", flush=True)
    commands = [
        ("the route server", ["bun", "--bun", "next", "start", "-H", "127.0.0.1", "-p", str(ROUTES)], SERVER, env),
        ("the page", ["bun", "x", "vite", "preview", "--host", "localhost", "--port", str(port), "--strictPort"], PAGE, env),
    ]
    if read:
        commands.append(("the speed writer", [sys.executable, "-m", "india.flow", *read, "--watch", "--streets", str(streets), "--india", str(india)], ROOT, env))

    def ready():
        if answers(f"http://127.0.0.1:{ROUTES}/api/status") and answers(f"http://localhost:{port}/map"):
            print(f"\n  the map is at http://localhost:{port}/map\n  Ctrl+C stops it\n", flush=True)

    return keep(commands, ready)


if __name__ == "__main__":
    sys.exit(main())
