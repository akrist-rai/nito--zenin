"""Prepare a small ODbL point layer and join it to bus polylines."""

import argparse
import json
from collections import Counter
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

# Core coverage boxes, not municipal boundaries. W,S,E,N.
BOXES = {
    "bengaluru": (77.38, 12.78, 77.82, 13.18),
    "delhi": (76.85, 28.4, 77.35, 28.9),
    "mumbai": (72.76, 18.88, 73.05, 19.29),
    "hyderabad": (78.2, 17.2, 78.7, 17.6),
    "chennai": (80.10, 12.85, 80.35, 13.25),
    "pune": (73.69, 18.38, 74.02, 18.69),
}


def extract(pbf, city):
    import osmium

    west, south, east, north = BOXES[city]
    nodes = []
    reader = osmium.FileProcessor(str(pbf), osmium.osm.NODE)
    stamp = reader.header.get("osmosis_replication_timestamp")
    reader = reader.with_filter(osmium.filter.KeyFilter("highway", "traffic_calming"))
    for node in reader:
        if not (west <= node.lon <= east and south <= node.lat <= north):
            continue
        if node.tags.get("highway") == "traffic_signals":
            nodes.append([node.lon, node.lat, "signal", node.id])
        if node.tags.get("traffic_calming") in ("bump", "hump", "table", "cushion"):
            nodes.append([node.lon, node.lat, "bump", node.id])
    if not nodes:
        raise ValueError("No mapped controls in this extract and bounding box")
    return dict(
        city=city,
        bbox=BOXES[city],
        timestamp=stamp,
        source=Path(pbf).name,
        license="© OpenStreetMap contributors, ODbL https://www.openstreetmap.org/copyright",
        nodes=nodes,
    )


class PointIndex:
    """Local equirectangular metres. Filter by radius, then project onto line segments."""

    def __init__(self, city, points):
        _, south, _, north = BOXES[city]
        self.scale = np.array([111320 * np.cos(np.radians((south + north) / 2)), 111320])
        self.xy = np.asarray(points, dtype=float).reshape(-1, 2) * self.scale
        if not np.isfinite(self.xy).all():
            raise ValueError("Invalid map point")
        self.tree = cKDTree(self.xy)

    def near(self, line, radius):
        if not len(self.xy):
            return []
        path = np.asarray(line) * self.scale
        center = (path.min(axis=0) + path.max(axis=0)) / 2
        ids = self.tree.query_ball_point(center, np.linalg.norm(np.ptp(path, axis=0)) / 2 + radius)
        if not ids:
            return []
        edges = np.diff(path, axis=0)
        offset = self.xy[ids, None] - path[:-1]
        u = (offset * edges).sum(axis=2) / np.maximum((edges**2).sum(axis=1), 1e-9)
        d = np.linalg.norm(offset - np.clip(u, 0, 1)[:, :, None] * edges, axis=2).min(axis=1)
        return sorted((float(dist), i) for i, dist in zip(ids, d) if dist <= radius)


class Context:
    def __init__(self, city, layer=None, police=None):
        if layer and (layer["city"] != city or not layer["nodes"]):
            raise ValueError("Empty map or city mismatch")
        self.box = layer["bbox"] if layer else None
        self.nodes = layer["nodes"] if layer else []
        self.controls = PointIndex(city, [n[:2] for n in self.nodes])
        if police and police["city"] != city:
            raise ValueError("Wrong hotspot city")
        self.places = police["features"] if police else []
        self.hotspots = PointIndex(city, [f["geometry"]["coordinates"] for f in self.places])

    def match(self, line, hour_of_week):
        hits = {"signal": None, "bump": None}
        if self.box:
            w, s, e, n = self.box
            if all(w + 0.0004 < x < e - 0.0004 and s + 0.0004 < y < n - 0.0004 for x, y in line):
                hits = {"signal": [], "bump": []}
                for dist, i in self.controls.near(line, 25):
                    _, _, kind, oid = self.nodes[i]
                    hits[kind].append([oid, round(dist, 1)])
        hits["hotspot"] = None
        near = self.hotspots.near(line, 100)
        if near:
            dist, i = near[0]
            place = self.places[i]["properties"]
            share = place["jam_share_pct_by_hour_of_week"][hour_of_week]
            if share is not None and 0 <= share <= 100:
                hits["hotspot"] = dict(
                    name=place["name"],
                    distance_m=round(dist),
                    jam_share_pct=share,
                    typical_queue_m=place.get("typical_queue_m"),
                )
        return hits


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf")
    parser.add_argument("output", type=Path)
    parser.add_argument("--city", choices=BOXES, default="bengaluru")
    args = parser.parse_args()
    layer = extract(args.pbf, args.city)
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(json.dumps(layer, allow_nan=False))
    print(layer["timestamp"], Counter(n[2] for n in layer["nodes"]))
