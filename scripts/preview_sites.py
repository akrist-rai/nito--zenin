"""Preview the built traffic app and product guide on loopback only."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

import uvicorn


def preview_targets(root: Path, site_root: str | None):
    if site_root == "nito-zenin":
        guide = root / "nito-zenin"
        planner = guide / "web"
        backend = "nito-zenin.web.server:app"
    else:
        guide = root / "docs/nito-zenin"
        planner = root / "web"
        backend = "web.server:app"
    for folder, output in ((planner, planner / "dist"), (guide, guide / "out")):
        if not (output / "index.html").is_file():
            raise SystemExit(f"Build the site first with npm --prefix {folder} run build")

    return backend, guide / "out"


def main():
    parser = argparse.ArgumentParser(
        description=__doc__,
        epilog="For custom ports, set NEXT_PUBLIC_APP_URL and VITE_GUIDE_URL when building "
        "the two sites so their links point to each other.",
    )
    parser.add_argument(
        "--site-root", choices=["nito-zenin"], help="Preview the combined planner and guide"
    )
    parser.add_argument("--app-port", type=int, default=8787)
    parser.add_argument("--guide-port", type=int, default=8788)
    args = parser.parse_args()
    if args.app_port == args.guide_port or not all(
        1 <= port <= 65535 for port in (args.app_port, args.guide_port)
    ):
        parser.error("Choose distinct ports between 1 and 65535")
    backend, guide = preview_targets(Path(__file__).resolve().parents[1], args.site_root)

    handler = partial(SimpleHTTPRequestHandler, directory=str(guide))
    with ThreadingHTTPServer(("127.0.0.1", args.guide_port), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            print(f"Product guide at http://127.0.0.1:{args.guide_port}/", flush=True)
            uvicorn.run(backend, host="127.0.0.1", port=args.app_port, access_log=False)
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    main()
