"""Make the copy of the map app that runs on the internet, on Vercel, and publish it.

    python scripts/online.py                # makes it in output/online and builds it there, publishes nothing
    python scripts/online.py --publish      # the same, then publishes it
    python scripts/online.py --pack         # only packs the buildings, one file for each city, to upload to a file host

It needs Bun, Node and a Vercel login. output/online has to be linked to its project once: npx vercel link --cwd output/online
The project has two settings: BUILDINGS_URL, the folder of the packed buildings, and CREW_CODE, the code that lets a crew keep roads clear.
The bus speeds go to the server and never to the page: see route-server/lib/online.ts for what strangers get instead.
"""

import argparse
import gzip
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SERVER, PAGE, OUT = ROOT / "route-server", ROOT / "deployment-documentation/app", ROOT / "output/online"
SHARED = "../../deployment-documentation/app/src/lib/allocation.js"  # the one file the server takes from the website
PRIVATE = (".flow", ".streets", ".places.json")
SITE = "https://nito-zenin.vercel.app"
ROOM = 100e6  # bytes Vercel takes in one go on the free plan


def folder(name):
    return Path(os.environ.get(f"{name.upper()}_DIR") or ROOT / "output" / name).resolve()


def pack(tiles):
    """The buildings of one city as one file: length of the list, the list, then every tile, packed. Read by route-server/lib/buildings.ts."""
    where, parts, at = {}, [], 0
    for f in sorted(tiles.glob("*.tile")):
        part = gzip.compress(f.read_bytes(), 6, mtime=0)
        where[f.stem] = [at, len(part)]
        parts.append(part)
        at += len(part)
    head = json.dumps(where, separators=(",", ":")).encode()
    return struct.pack("<I", len(head)) + head + b"".join(parts)


def leaks(public):
    """Files in the public folder that belong to the server."""
    return sorted(str(f.relative_to(public)) for f in public.rglob("*") if f.is_file() and any(end in f.name for end in PRIVATE))


def sent(built, base):
    """Every file that goes to Vercel: what was built, and the files its functions name in the folder it was built from."""
    files = {f for f in built.rglob("*") if f.is_file() and not f.is_symlink()}
    for f in list(files):
        if f.name == ".vc-config.json":
            files |= {base / name for name in json.loads(f.read_text()).get("filePathMap", {}).values()}
    return files


def data(out, streets, india):
    """Streets, places and speeds, packed. Returns the cities."""
    (out / "streets").mkdir(parents=True)
    cities = sorted(f.stem for f in streets.glob("*.streets"))
    for city in cities:
        flow = india / city / "streets.flow"
        files = [(streets / f"{city}{end}", out / "streets") for end in (".streets", ".places.json")] + [(flow, out / "india" / city)]
        for f, to in files:
            if f.is_file():
                to.mkdir(parents=True, exist_ok=True)
                (to / f"{f.name}.gz").write_bytes(gzip.compress(f.read_bytes(), 6, mtime=0))
        if not flow.is_file():
            print(f"{city} has no bus readings, its speeds are assumed")
    return cities


def wide(buildings):
    """The questions for the buildings of a whole city seen from above, as src/lib/map/houses.js asks them."""
    written = re.search(r"WRITTEN = (\d+)", (PAGE / "src/lib/map/houses.js").read_text())[1]
    return [f"/api/buildings?city={f.parent.name}&tile={f.stem}&v={written}" for f in sorted(buildings.glob("*/far-*.tile"))]


def warm(asked):
    """Asks for them once, so that Vercel already has them when the first visitor comes. Returns how many it could not get."""
    def ask(path):
        try:
            with urllib.request.urlopen(SITE + path, timeout=30) as r:
                return len(r.read()) == 0
        except OSError:
            return True
    with ThreadPoolExecutor(6) as pool:
        return sum(pool.map(ask, asked))


def server(out):
    """The route server on its own, without the rest of the project around it."""
    for name in ("app", "lib"):
        shutil.copytree(SERVER / name, out / name)
    for name in ("bun.lock", "tsconfig.json", "next.config.ts"):
        shutil.copy(SERVER / name, out / name)
    (out / "package.json").write_text(json.dumps(json.loads((SERVER / "package.json").read_text()) | {"engines": {"node": "24.x"}}, indent=2))
    shutil.copy(PAGE / "src/lib/allocation.js", out / "lib/allocation.js")
    share = out / "lib/share.ts"
    text = share.read_text()
    if SHARED not in text:
        raise SystemExit(f"lib/share.ts no longer takes {SHARED}")
    share.write_text(text.replace(SHARED, "./allocation.js"))
    # the server stands in Mumbai, near the people who ask
    (out / "vercel.json").write_text(json.dumps({"framework": "nextjs", "regions": ["bom1"], "installCommand": "bun install --frozen-lockfile"}))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--publish", action="store_true", help="publish it when it is built")
    parser.add_argument("--pack", action="store_true", help="only pack the buildings")
    args = parser.parse_args()
    if args.pack:
        (OUT / "packs").mkdir(parents=True, exist_ok=True)
        for city in sorted(d for d in folder("buildings").iterdir() if any(d.glob("far-*.tile"))):
            to = OUT / "packs" / f"{city.name}.pack"
            to.write_bytes(pack(city))
            print(f"{to.relative_to(ROOT)}: {to.stat().st_size / 1e6:.0f} MB", flush=True)
        return 0

    env = {k: v for k, v in os.environ.items() if k not in ("BASE_PATH", "SINGLE")} | {"NEXT_TELEMETRY_DISABLED": "1", "ONLINE": "1"}
    OUT.mkdir(parents=True, exist_ok=True)
    for f in OUT.iterdir():  # what an earlier run made, but not the link to the project and the packed buildings
        if f.name not in (".vercel", "packs", "node_modules"):
            shutil.rmtree(f) if f.is_dir() else f.unlink()
    print("building the page", flush=True)
    subprocess.run(["bun", "run", "build"], cwd=PAGE, env=env, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    server(OUT)
    shutil.copytree(PAGE / "build", OUT / "public")
    cities = data(OUT / "data", folder("streets"), folder("india"))
    print(f"cities: {', '.join(cities)}", flush=True)
    subprocess.run(["bun", "install", "--frozen-lockfile"], cwd=OUT, env=env, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    vercel = ["npx", "--yes", "vercel"]
    subprocess.run([*vercel, "build", "--prod", "--yes"], cwd=OUT, env=env, check=True)

    built = OUT / ".vercel/output"
    found = leaks(built / "static")
    if found:
        raise SystemExit("private files would be public: " + ", ".join(found))
    size = sum(f.stat().st_size for f in sent(built, OUT))
    print(f"{size / 1e6:.0f} MB to send", flush=True)
    if size > ROOM:
        raise SystemExit("that is more than Vercel takes on the free plan")
    if args.publish:
        subprocess.run([*vercel, "deploy", "--prebuilt", "--prod", "--yes"], cwd=OUT, env=env, check=True)
        asked = wide(folder("buildings"))
        print(f"asked for {len(asked)} files of high buildings, {warm(asked)} did not come", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
