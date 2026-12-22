"""Preview the built guide, planner and Route lab on loopback only.

Starts the Koa server from nito-zenin/ (needs Bun and a finished `bun run build`) on --app-port and the Python
service on --api-port; Koa serves every page and proxies /api to Python.
"""

import argparse
import os
import shutil
import subprocess
from pathlib import Path

import uvicorn

COMBINED_BACKEND = "nito-zenin.web.server:app"


def preview_targets(root: Path, site_root: str = "nito-zenin"):
    """Return (the Python backend to run, the folder of built pages) or exit when the pages are not built."""
    guide = root / site_root
    if not (guide / "build/index.html").is_file():
        raise SystemExit(f"Build the site first with: cd {guide} && bun install && bun run build")
    return COMBINED_BACKEND, guide / "build"


def koa_command(app_dir: Path):
    """The command that starts the Koa server of the combined app (loopback only, PORT and NITO_PY_URL from the environment)."""
    bun = shutil.which("bun")
    if not bun:
        raise SystemExit("Bun is required for the combined preview: https://bun.sh")
    return [bun, "run", "server/index.ts"], app_dir


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument(
        "--site-root",
        choices=["nito-zenin"],
        default="nito-zenin",
        help="Folder holding the combined guide, planner and Route lab (the only one left)",
    )
    parser.add_argument("--app-port", type=int, default=8787, help="Where Koa serves the site")
    parser.add_argument("--api-port", type=int, default=8000, help="Python service port")
    args = parser.parse_args()
    if args.app_port == args.api_port or not all(1 <= port <= 65535 for port in (args.app_port, args.api_port)):
        parser.error("Choose distinct ports between 1 and 65535")
    root = Path(__file__).resolve().parents[1]
    backend, _pages = preview_targets(root, args.site_root)

    command, cwd = koa_command(root / args.site_root)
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


if __name__ == "__main__":
    main()
