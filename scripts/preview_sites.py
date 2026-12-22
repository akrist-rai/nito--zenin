"""Preview the built guide, planner and Route lab on loopback only.

`--site-root nito-zenin` (the combined app) starts the Koa server from nito-zenin/ (needs Bun and a finished
`bun run build`) on --app-port and the Python service on --api-port; Koa serves every page and proxies /api to
Python. Without --site-root the earlier standalone sites are previewed as before.
"""

import argparse
import os
import shutil
import subprocess
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

import uvicorn

COMBINED_BACKEND = "nito-zenin.web.server:app"


def preview_targets(root: Path, site_root: str | None):
    """Return (the Python backend to run, the folder of built pages) or exit when the pages are not built."""
    if site_root == "nito-zenin":
        guide = root / "nito-zenin"
        if not (guide / "build/index.html").is_file():
            raise SystemExit(f"Build the site first with: cd {guide} && bun install && bun run build")
        return COMBINED_BACKEND, guide / "build"
    guide = root / "docs/nito-zenin"
    planner = root / "web"
    for folder, output in ((planner, planner / "dist"), (guide, guide / "out")):
        if not (output / "index.html").is_file():
            raise SystemExit(f"Build the site first with npm --prefix {folder} run build")
    return "web.server:app", guide / "out"


def koa_command(app_dir: Path):
    """The command that starts the Koa server of the combined app (loopback only, PORT and NITO_PY_URL from the environment)."""
    bun = shutil.which("bun")
    if not bun:
        raise SystemExit("Bun is required for the combined preview: https://bun.sh")
    return [bun, "run", "server/index.ts"], app_dir


def main():
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="For the earlier standalone sites on custom ports, set NEXT_PUBLIC_APP_URL and VITE_GUIDE_URL when building "
        "them so their links point to each other. The combined app needs no such setting.",
    )
    parser.add_argument(
        "--site-root", choices=["nito-zenin"], help="Preview the combined guide, planner and Route lab (Koa + Python)"
    )
    parser.add_argument("--app-port", type=int, default=8787, help="Where the site is served (Koa for the combined app)")
    parser.add_argument(
        "--guide-port", type=int, default=None,
        help="Earlier standalone sites only (default 8788). The combined app serves its guide on --app-port",
    )
    parser.add_argument("--api-port", type=int, default=8000, help="Python service port for the combined app")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    ports = [args.app_port] + ([args.api_port] if args.site_root else [args.guide_port or 8788])
    if len(set(ports)) != len(ports) or not all(1 <= port <= 65535 for port in ports):
        parser.error("Choose distinct ports between 1 and 65535")
    backend, pages = preview_targets(root, args.site_root)

    if args.site_root:
        if args.guide_port is not None:
            print("Note: --guide-port is ignored; the guide is part of the app on --app-port.", flush=True)
        command, cwd = koa_command(root / "nito-zenin")
        env = dict(os.environ, PORT=str(args.app_port), NITO_PY_URL=f"http://127.0.0.1:{args.api_port}")
        koa = subprocess.Popen(command, cwd=cwd, env=env)
        try:
            print(f"Guide, planner and Route lab at http://127.0.0.1:{args.app_port}/ (Python service on {args.api_port})", flush=True)
            uvicorn.run(backend, host="127.0.0.1", port=args.api_port, access_log=False)
        finally:
            koa.terminate()
            try:
                koa.wait(timeout=5)
            except subprocess.TimeoutExpired:
                koa.kill()
        return

    handler = partial(SimpleHTTPRequestHandler, directory=str(pages))
    guide_port = args.guide_port or 8788
    with ThreadingHTTPServer(("127.0.0.1", guide_port), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            print(f"Product guide at http://127.0.0.1:{guide_port}/", flush=True)
            uvicorn.run(backend, host="127.0.0.1", port=args.app_port, access_log=False)
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    main()
