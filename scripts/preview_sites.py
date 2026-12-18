"""Preview the built traffic app and product guide on loopback only."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

import uvicorn


def main():
    root = Path(__file__).resolve().parents[1]
    guide = root / "docs/nito-zenin/out"
    for folder, output in (("web", root / "web/dist"), ("docs/nito-zenin", guide)):
        if not (output / "index.html").is_file():
            raise SystemExit(f"Build the site first with npm --prefix {folder} run build")

    handler = partial(SimpleHTTPRequestHandler, directory=str(guide))
    with ThreadingHTTPServer(("127.0.0.1", 8788), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            print("Product guide at http://127.0.0.1:8788/", flush=True)
            uvicorn.run("web.server:app", host="127.0.0.1", port=8787, access_log=False)
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    main()
