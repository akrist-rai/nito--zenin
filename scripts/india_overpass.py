"""Optional small-area OSM alternative to a Geofabrik PBF. Reuse the result across runs."""

import argparse
import json
from pathlib import Path

import requests

from india.maps import BOXES

ENDPOINT = "https://overpass-api.de/api/interpreter"


def query(city):
    w, s, e, n = BOXES[city]
    box = f"({s},{w},{n},{e})"
    return (
        f'[out:json][timeout:55];(node["highway"="traffic_signals"]{box};'
        f'node["traffic_calming"~"^(bump|hump|table|cushion)$"]{box};);out body;'
    )


def convert(city, data):
    if data.get("remark") or not data["elements"]:
        raise ValueError("Incomplete or empty Overpass result")
    nodes = []
    w, s, e, n = BOXES[city]
    for item in data["elements"]:
        x, y = item["lon"], item["lat"]
        if not (w <= x <= e and s <= y <= n and item["type"] == "node"):
            raise ValueError("Wrong map region or feature type")
        if item["tags"].get("highway") == "traffic_signals":
            nodes.append([x, y, "signal", item["id"]])
        if item["tags"].get("traffic_calming") in ("bump", "hump", "cushion", "table"):
            nodes.append([x, y, "bump", item["id"]])
    if not nodes:
        raise ValueError("Missing mapped controls")
    return dict(
        city=city,
        bbox=BOXES[city],
        timestamp=data["osm3s"]["timestamp_osm_base"],
        license="© OpenStreetMap contributors, ODbL https://www.openstreetmap.org/copyright",
        source=ENDPOINT,
        nodes=nodes,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("city", choices=BOXES)
    parser.add_argument("--input", type=Path, help="Cached Overpass JSON for this city")
    args = parser.parse_args()
    if args.input:
        data = json.loads(args.input.read_text())
    else:
        response = requests.get(
            ENDPOINT,
            params={"data": query(args.city)},
            timeout=(10, 90),
            headers={"User-Agent": "NitoTrafficResearch/1.0"},
        )
        response.raise_for_status()
        data = response.json()
    layer = convert(args.city, data)
    path = Path("output/india") / f"{args.city}-osm.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(layer, allow_nan=False))
    print(path, len(layer["nodes"]))
