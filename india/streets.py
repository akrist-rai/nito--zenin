"""Build a city's street network for the map app from OpenStreetMap.

    python -m india.streets bengaluru

Writes output/streets/<city>.streets (junctions, directed streets and their shape) and <city>.places.json (what the
search finds). Data © OpenStreetMap contributors, ODbL. The layout of the file is in docs/superpowers/plans/2026-12-23-map-app.md.
"""

import argparse
import hashlib
import json
import math
import time
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import requests
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

from india.maps import BOXES

OUT = Path("output/streets")
SERVERS = ("https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter")  # public Overpass servers, asked in turn
AGENT = {"User-Agent": "street-network-builder/1.0"}
TILE = 0.11  # degrees
NONE = 0xFFFFFFFF

# Assumed speed on an empty road, km/h. Nobody measured these. A lower mapped speed limit wins.
FREE = {"motorway": 70, "trunk": 50, "primary": 40, "secondary": 35, "tertiary": 30, "unclassified": 25, "residential": 20, "living_street": 10}
LINK = 30  # ramps
KINDS = [*FREE, *(k + "_link" for k in list(FREE)[:5])]
CLOSED = {"no", "private"}


# --- download -------------------------------------------------------------------------------------
def ask(query, path):
    """One Overpass answer, kept on disk so a second run asks for nothing."""
    if path.exists():
        return json.loads(path.read_text())
    for turn, wait in enumerate((2, 15, 45, 90, None)):
        try:
            r = requests.post(SERVERS[turn % len(SERVERS)], data={"data": query}, headers=AGENT, timeout=(10, 180))
            r.raise_for_status()
            data = r.json()
            if "remark" in data:  # Overpass reports a cut-off answer this way
                raise ValueError(data["remark"])
            break
        except (requests.RequestException, ValueError) as error:
            if wait is None:
                raise
            print(f"  {path.name}: {str(error)[:90]}. Trying again in {wait} s", flush=True)
            time.sleep(wait)
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(".part")
    part.write_text(json.dumps(data))
    part.replace(path)
    time.sleep(2)
    return data


def download(city):
    west, south, east, north = BOXES[city]
    raw = OUT / "raw" / city
    kinds = "|".join(KINDS)
    ways, nodes, stamp = {}, {}, ""
    across, down = math.ceil((east - west) / TILE), math.ceil((north - south) / TILE)
    for i in range(across):
        for j in range(down):
            box = f"({south + (north - south) * j / down:.5f},{west + (east - west) * i / across:.5f},{south + (north - south) * (j + 1) / down:.5f},{west + (east - west) * (i + 1) / across:.5f})"
            data = ask(f'[out:json][timeout:120];way["highway"~"^({kinds})$"]{box};out body;>;out skel qt;', raw / f"{i}-{j}.json")
            stamp = max(stamp, data["osm3s"]["timestamp_osm_base"])
            for e in data["elements"]:
                if e["type"] == "way":
                    ways[e["id"]] = e
                else:
                    nodes[e["id"]] = (e["lon"], e["lat"])
            print(f"  tile {i * down + j + 1} of {across * down}: {len(ways)} streets so far", flush=True)
    box = f"({south},{west},{north},{east})"
    named = ask(
        f'[out:json][timeout:120];(nwr["amenity"~"^(hospital|fire_station|bus_station|college|university)$"]["name"]{box};'
        f'nwr["railway"="station"]["name"]{box};nwr["shop"="mall"]["name"]{box};'
        f'node["place"~"^(suburb|neighbourhood|quarter|town|village)$"]["name"]{box};);out center tags;',
        raw / "places.json",
    )
    return list(ways.values()), nodes, named["elements"], stamp


# --- network --------------------------------------------------------------------------------------
def haversine(p, q):
    """Metres between two arrays of [longitude, latitude]."""
    p, q = np.radians(p), np.radians(q)
    h = np.sin((q[..., 1] - p[..., 1]) / 2) ** 2 + np.cos(p[..., 1]) * np.cos(q[..., 1]) * np.sin((q[..., 0] - p[..., 0]) / 2) ** 2
    return 2 * 6371008.8 * np.arcsin(np.sqrt(h))


def label(tags):
    return tags.get("name:en") or tags.get("name") or tags.get("ref") or ""


def speed(tags):
    kind = tags["highway"]
    free, limit = FREE.get(kind, LINK), tags.get("maxspeed", "").removesuffix("km/h").strip()
    return min(free, int(limit)) if limit.isdigit() and int(limit) >= 5 else free


def directions(tags):
    """Whether cars may drive the way as drawn, and against it."""
    one = tags.get("oneway", "")
    if one in ("-1", "reverse"):
        return False, True
    if one in ("yes", "1", "true") or (one != "no" and (tags.get("junction") in ("roundabout", "circular") or tags["highway"] == "motorway")):
        return True, False
    return True, True


def lanes(tags):
    """Lanes of the whole street, both directions together. 0 when nobody recorded them."""
    count = tags.get("lanes", "").split(";")[0].strip()
    return min(int(count), 12) if count.isdigit() else 0


def level(tags):
    """0 on the ground, 1 a bridge or flyover, 2 a tunnel or underpass."""
    return 1 if tags.get("bridge", "no") != "no" else 2 if tags.get("tunnel", "no") != "no" else 0


def drivable(tags):
    if tags.get("highway") not in KINDS or tags.get("area") == "yes":
        return False
    allowed = next((tags[k] for k in ("motorcar", "motor_vehicle", "vehicle", "access") if k in tags), "yes")
    return allowed not in CLOSED


def build(ways, nodes, city, osm):
    """Cut every way at its junctions, once per allowed direction, and keep the part where every place reaches every other."""
    ways = [(w["tags"], [n for n in w["nodes"] if n in nodes]) for w in ways if drivable(w["tags"])]
    use = Counter()
    for _, path in ways:
        use.update(path)
        use.update((path[0], path[-1]) if path else ())
    names, pieces = {"": 0}, []
    for tags, path in ways:
        forward, backward = directions(tags)
        fixed = (KINDS.index(tags["highway"]), speed(tags), names.setdefault(label(tags), len(names)), lanes(tags), level(tags))
        start = 0
        for i in range(1, len(path)):
            if use[path[i]] < 2:
                continue
            piece, start = path[start:i + 1], i
            # a street that ends where it began is cut in the middle, so both halves lead somewhere
            half = len(piece) // 2 if piece[0] == piece[-1] else 0
            for part in (piece[:half + 1], piece[half:]) if half else (piece,):
                if len(part) > 1 and part[0] != part[-1]:
                    pieces.append((part, fixed, forward, backward))
    # one row per direction. `other` is the row of the same street the other way
    rows = []
    for part, fixed, forward, backward in pieces:
        if forward:
            rows.append((part, fixed, len(rows) + 1 if backward else -1))
        if backward:
            rows.append((part[::-1], fixed, len(rows) - 1 if forward else -1))
    if not rows:
        raise ValueError(f"No streets for {city}")

    index = {n: i for i, n in enumerate(dict.fromkeys(n for part, _, _ in rows for n in (part[0], part[-1])))}
    a, b = np.array([index[r[0][0]] for r in rows]), np.array([index[r[0][-1]] for r in rows])
    _, group = connected_components(coo_matrix((np.ones(len(rows)), (a, b)), shape=(len(index),) * 2), connection="strong")
    keep = np.flatnonzero((group[a] == group[b]) & (group[a] == np.bincount(group).argmax()))
    keep = keep[np.lexsort((b[keep], a[keep]))]  # streets leaving the same junction stand together
    used, ends = np.unique(np.concatenate([a[keep], b[keep]]), return_inverse=True)
    start, end = ends[:len(keep)], ends[len(keep):]
    place = np.full(len(rows) + 1, NONE, dtype=np.uint32)  # the last entry catches -1
    place[keep] = np.arange(len(keep), dtype=np.uint32)

    ids = list(index)
    xy = np.array([nodes[ids[u]] for u in used])
    bends, first_bend, metres = [], [0], []
    for k in keep:
        line = np.array([nodes[n] for n in rows[k][0]])
        metres.append(max(1.0, float(haversine(line[:-1], line[1:]).sum())))
        bends.append(line[1:-1])
        first_bend.append(first_bend[-1] + len(line) - 2)
    fixed = np.array([rows[k][1] for k in keep])
    micro = lambda p: np.round(np.asarray(p) * 1e6).astype(np.int32).reshape(-1)
    arrays = [
        ("xy", micro(xy)),
        ("first", np.searchsorted(start, np.arange(len(used) + 1)).astype(np.uint32)),
        ("from", start.astype(np.uint32)), ("to", end.astype(np.uint32)),
        ("metres", np.array(metres, dtype=np.float32)),
        ("twin", place[np.array([rows[k][2] for k in keep])]),
        ("name", fixed[:, 2].astype(np.uint32)),
        ("shape_first", np.array(first_bend, dtype=np.uint32)),
        ("shape", micro(np.concatenate(bends))),
        ("kind", fixed[:, 0].astype(np.uint8)), ("free", fixed[:, 1].astype(np.uint8)),
        ("lanes", fixed[:, 3].astype(np.uint8)), ("level", fixed[:, 4].astype(np.uint8)),
    ]
    header = dict(version=1, city=city, box=[*np.round(xy.min(0), 6).tolist(), *np.round(xy.max(0), 6).tolist()], osm=osm,
                  nodes=len(used), edges=len(keep), names=list(names), kinds=KINDS)
    return header, arrays


# --- what the search finds ------------------------------------------------------------------------
def places(elements, header, arrays):
    """[name, kind, longitude, latitude, neighbourhood], the most useful kinds first."""
    found = []
    for e in elements:
        tags, at = e["tags"], e.get("center", e)
        kind = ("area" if tags["place"] in ("suburb", "town", "village") else "neighbourhood") if "place" in tags else "station" if "railway" in tags else "mall" if "shop" in tags else {
            "hospital": "hospital", "fire_station": "fire station", "bus_station": "bus station"}.get(tags.get("amenity"), "college")
        found.append([label(tags), kind, at["lon"], at["lat"]])
    order = ["hospital", "fire station", "station", "bus station", "area", "neighbourhood", "college", "mall"]
    found.sort(key=lambda p: (order.index(p[1]), p[0]))
    areas, big = [p for p in found if p[1] in ("area", "neighbourhood")], [p for p in found if p[1] == "area"]
    scale = np.array([math.cos(math.radians(header["box"][1])), 1]) * 111320

    def area(points, among=areas):
        if not among or not len(points):
            return [""] * len(points)
        far, i = cKDTree(np.array([p[2:4] for p in among]) * scale).query(np.asarray(points) * scale, distance_upper_bound=2500)
        return [among[j][0] if np.isfinite(d) else "" for d, j in zip(far, i)]

    out, seen = [], defaultdict(list)
    spots = [p[2:4] for p in found]
    for p, close, around in zip(found, area(spots), area(spots, big)):
        near = around if p[1] == "neighbourhood" else close
        here = np.array(p[2:4]) * scale
        if any(np.hypot(*(here - q)) < 300 for q in seen[p[0]]):
            continue
        seen[p[0]].append(here)
        out.append([p[0], p[1], round(p[2], 6), round(p[3], 6), "" if near == p[0] else near])

    # a street once per neighbourhood, at the piece nearest to its middle there, longest streets first
    xy = arrays["xy"].reshape(-1, 2) / 1e6
    named = np.flatnonzero(arrays["name"])
    middle = (xy[arrays["from"][named]] + xy[arrays["to"][named]]) / 2
    groups = defaultdict(list)
    for i, (n, near) in enumerate(zip(arrays["name"][named].tolist(), area(middle))):
        groups[n, near].append(i)
    streets = []
    for (n, near), members in groups.items():
        points = middle[members]
        best = members[int(np.hypot(*((points - points.mean(0)) * scale).T).argmin())]
        x, y = (xy[arrays["from"][named[best]]] + xy[arrays["to"][named[best]]]) / 2
        streets.append((float(arrays["metres"][named[members]].sum()), [header["names"][n], "street", round(float(x), 6), round(float(y), 6), near]))
    streets.sort(key=lambda s: -s[0])
    return out + [s for _, s in streets]


# --- file -----------------------------------------------------------------------------------------
def write(path, header, arrays):
    body = [(name, np.ascontiguousarray(a, dtype=a.dtype.newbyteorder("<"))) for name, a in arrays]
    digest = hashlib.sha256()
    for _, a in body:
        digest.update(a.tobytes())
    head = json.dumps(dict(header, arrays=[[n, a.dtype.name, len(a)] for n, a in body], id=digest.hexdigest()[:12]), separators=(",", ":"), ensure_ascii=False).encode()
    head += b" " * (-len(head) % 4)
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(path.name + ".part")
    with part.open("wb") as f:
        f.write(np.uint32(len(head)).tobytes() + head)
        for _, a in body:
            f.write(a.tobytes())
    part.replace(path)


def load(path):
    data = Path(path).read_bytes()
    size = int(np.frombuffer(data, "<u4", 1)[0])
    header, at, arrays = json.loads(data[4:4 + size]), 4 + size, {}
    for name, kind, length in header["arrays"]:
        arrays[name] = np.frombuffer(data, np.dtype(kind).newbyteorder("<"), length, at)
        at += arrays[name].nbytes
    return header, arrays


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("city", choices=[c for c in BOXES if c != "pune"])
    city = parser.parse_args().city
    ways, nodes, named, stamp = download(city)
    header, arrays = build(ways, nodes, city, stamp)
    path = OUT / f"{city}.streets"
    write(path, header, arrays)
    a = dict(arrays)
    listed = places(named, header, a)
    (OUT / f"{city}.places.json").write_text(json.dumps(listed, ensure_ascii=False, separators=(",", ":")))
    print(f"{city}: {header['nodes']} junctions, {header['edges']} streets, {a['metres'].sum() / 1000:.0f} km of lanes by direction, "
          f"{path.stat().st_size / 1e6:.1f} MB, {len(listed)} places")


if __name__ == "__main__":
    main()
