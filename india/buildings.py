"""The buildings of a city for the map app: real outlines, measured heights, what each one is and the names on its signs.

    python -m india.buildings bengaluru
    python -m india.buildings bengaluru --box 77.575 12.915 77.635 12.945     # a part of it, for trying things out

Needs: pip install -r requirements-buildings.txt
Outlines, uses, names and the parts and roofs of landmarks: Overture Maps (OpenStreetMap, Google and Microsoft outlines).
Heights, and the levels of large buildings, see massing.py: Google Open Buildings 2.5D Temporal, 2023.
Both are public. The result goes to output/buildings/<city>/, one file for every map tile of level 15 and one of level 12 with only the high ones.
"""

import argparse
import json
import math
import os
import re
import subprocess
import sys
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from functools import partial
from pathlib import Path

import numpy as np

from india import massing
from india.maps import BOXES
from india.streets import write

OUT = Path("output/buildings")
Z, FAR = 15, 12
BUCKET = "open-buildings-temporal-data"
YEAR = "2023_06_30"
GRID = 4.0  # metres. The height map is no sharper than this, and at 2 m the heights were no better.
FLOOR = 3.1  # metres
TALL, MOST = 15, 1500  # metres: these are also shown from far away, the highest of every tile of level 12
LARGE_ONE = 300  # square metres: from here on a building is looked at for levels

KINDS = ["home", "flats", "shop", "mall", "office", "hotel", "hospital", "school", "temple", "mosque", "church", "station", "shed", "roof", "public", "monument"]
# what Overture calls a building -> what is drawn
CLASS = {
    "apartments": "flats", "dormitory": "flats", "house": "home", "detached": "home", "residential": "home", "semidetached_house": "home", "terrace": "home", "bungalow": "home", "hut": "home", "villa": "home",
    "retail": "shop", "supermarket": "shop", "kiosk": "shop", "commercial": "office", "office": "office", "hotel": "hotel", "hospital": "hospital", "clinic": "hospital",
    "school": "school", "college": "school", "university": "school", "kindergarten": "school", "library": "public", "temple": "temple", "shrine": "temple", "mosque": "mosque", "church": "church", "cathedral": "church", "chapel": "church",
    "train_station": "station", "transportation": "station", "industrial": "shed", "warehouse": "shed", "factory": "shed", "manufacture": "shed", "hangar": "shed", "garage": "shed", "garages": "shed", "shed": "shed",
    "roof": "roof", "carport": "roof", "government": "public", "public": "public", "civic": "public", "fire_station": "public", "post_office": "public", "stadium": "public", "sports_hall": "shed", "parking": "public",
}
SUBTYPE = {"residential": "home", "commercial": "office", "education": "school", "medical": "hospital", "religious": "temple", "industrial": "shed", "civic": "public", "transportation": "station"}
# words in the name of a building
WORDS = [(re.compile(p, re.I), k) for p, k in (
    (r"\b(temple|mandir|devasthan\w*|kovil|swamy temple)\b", "temple"), (r"\b(masjid|mosque|dargah)\b", "mosque"), (r"\b(church|cathedral|basilica|chapel)\b", "church"), (r"\b(hospital|nursing home)\b", "hospital"),
    (r"\b(school|college|vidyalaya|institute|university|academy)\b", "school"), (r"\b(mall|forum|central)\b", "mall"), (r"\b(hotel|inn|residency)\b", "hotel"), (r"\b(tech ?park|solutions|software|technologies|business|corporate|bank|towers? [a-z]? ?office)\b", "office"),
    (r"\b(apartments?|enclave|heights|residence|nilaya|towers?|manor|nest|villas?|paradise|meridian)\b", "flats"))]
# a place inside a building -> what it makes of it, and whether its name is on a sign over the street
TRADE = {k: v for v, ks in {
    "shop": "shopping restaurant casual_eatery cafe coffee_shop bar fast_food_restaurant bakery fashion_and_apparel_store electronics_store hardware_home_and_garden_store food_and_beverage_store pharmacy_and_drug_store specialty_store sporting_goods_store books_music_and_video_store flowers_and_gifts_store personal_or_beauty_service laundry_service printing_service auto_dealer vehicle_dealer vehicle_parts_store automotive_service bank_or_credit_union arts_crafts_and_hobby_store grocery_store dessert_shop lounge gym".split(),
    "hotel": "hotel resort".split(), "hospital": ["hospital"], "school": "place_of_learning college_university elementary_school high_school".split(),
    "temple": ["hindu_place_of_worship", "jain_place_of_worship"], "mosque": ["muslim_place_of_worship"], "church": ["christian_place_of_worship"], "office": "corporate_or_business_office b2b_office_and_professional_service technical_service".split(), "public": ["government_office"]}.items() for k in ks}
# what a wall is made of -> its colour, where no colour was mapped
STUFF = {"brick": "#A9573F", "stone": "#CDBE9F", "sandstone": "#D0A878", "marble": "#F1EEE6", "concrete": "#CFCBC2", "cement_block": "#C8C4BA", "metal": "#AEB8BC", "glass": "#9DB9C6", "wood": "#9A7350", "plaster": "#EFE6D2"}
WORDY = {"#FF0000": "#B5443A", "#0000FF": "#4F7FB0", "#008000": "#5E9A6B", "#FFFF00": "#EBCB62", "#FFA500": "#DB8A3F", "#800080": "#80567F", "#000000": "#3A3D42", "#8B4513": "#8A5A3A", "#FFC0CB": "#EBC4C0", "#00EEEE": "#7FC4C9", "#808000": "#94925A", "#008080": "#4C8C8C"}
MONUMENT = re.compile(r"\b(gate|gateway|tomb|fort|minar|charminar|monument|memorial|mausoleum|maqbara|statue|gumbad|gumbaz)\b|मकबरा|दरवाज़ा|मीनार", re.I)
TOMB = re.compile(r"\b(tomb|mausoleum|maqbara|gumbad|gumbaz)\b|मकबरा", re.I)  # nobody calls a block of flats that
OLD = {"monument", "historic_site", "castle", "memorial_site", "fort"}  # places that make a building with such a name a monument
LARGE = {"hotel": 90, "hospital": 250, "school": 200, "temple": 0, "mosque": 0, "church": 0, "public": 150}  # square metres it takes to be one


# --- what a building is ---------------------------------------------------------------------------
def kind(area, height, use=None, subtype=None, name="", places=(), parts=False):
    """What to draw. places: (category, confidence) of the places inside, the surest first. parts: somebody mapped it in parts, as people do with landmarks."""
    said, word = CLASS.get(use, "home"), next((k for w, k in WORDS if name and w.search(name)), None)
    if said == "temple" and word in ("mosque", "church"):  # a shrine can be of any faith
        return word
    if said != "home":
        return said
    if word:
        return word
    slim = height > 3 * area ** 0.5 > 0
    if MONUMENT.search(name) and (parts or slim or TOMB.search(name) or any(c in OLD and sure >= 0.6 for c, sure in places)) or parts and not name and any(c == "monument" and sure >= 0.8 for c, sure in places):
        return "monument"
    trades = [TRADE[c] for c, sure in places if sure >= 0.6 and c in TRADE]
    for t in trades:
        if t in LARGE and area >= LARGE[t] and len(trades) <= 6:
            return t
    if trades.count("shop") >= 12 and area > 2500:
        return "mall"
    if trades and trades.count("office") * 2 >= len(trades) and height > 9:
        return "office"
    if subtype in SUBTYPE and SUBTYPE[subtype] != "home":
        return SUBTYPE[subtype]
    if height >= 4.2 * FLOOR and area > 180:
        return "flats"
    if "shop" in trades:
        return "shop"
    return "shed" if area > 700 and height < 9 else "home"


def signs(name, places):
    """Up to three names for the boards on the front, the building's own first."""
    out = [name] if name else []
    for c, sure, n in places:
        if sure >= 0.6 and c in TRADE and TRADE[c] != "office" and n and n.lower() not in [o.lower() for o in out]:
            out.append(n)
    return [re.split(r"\s*[,|(\-–]\s*", n)[0].strip()[:28] for n in out[:3]]


# --- tiles ----------------------------------------------------------------------------------------
def tile(lon, lat, z=Z):
    n = 2**z
    lat = np.radians(lat)
    return np.floor((np.asarray(lon) + 180) / 360 * n).astype(int), np.floor((1 - np.arcsinh(np.tan(lat)) / np.pi) / 2 * n).astype(int)


def corner(x, y):
    n = 2 ** Z
    return x / n * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))


# --- sources --------------------------------------------------------------------------------------
def overture(city, box, raw):
    """The files of Overture for a box, downloaded once."""
    for what in ("building", "building_part", "place"):
        path = raw / f"{what}.parquet"
        if path.exists():
            continue
        raw.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(".part")
        tool = Path(sys.executable).with_name("overturemaps")
        subprocess.run([str(tool), "download", f"--bbox={','.join(map(str, box))}", "-f", "geoparquet", f"--type={what}", "-o", str(part)], check=True)
        part.replace(path)
    return raw / "building.parquet", raw / "place.parquet", raw / "building_part.parquet"


def cells(box):
    """The folders of the height map that hold a box: it is kept by S2 cells of level 7."""
    import s2sphere

    cover = s2sphere.RegionCoverer()
    cover.min_level = cover.max_level = 7
    corner = [s2sphere.LatLng.from_degrees(lat, lon) for lon, lat in (box[:2], box[2:])]
    return sorted(c.to_token() for c in cover.get_covering(s2sphere.LatLngRect.from_point_pair(*corner)))


def height_files(box, raw):
    """Address and box of every piece of the height map around a box."""
    path = raw / "heights.json"
    if path.exists():
        return json.loads(path.read_text())
    import rasterio
    from rasterio.warp import transform_bounds

    names = []
    for cell in cells(box):
        with urllib.request.urlopen(f"https://storage.googleapis.com/storage/v1/b/{BUCKET}/o?prefix=v1/geotiffs/{cell}_{YEAR}/&maxResults=1000&fields=items(name)", timeout=30) as r:
            names += [i["name"] for i in json.load(r).get("items", []) if i["name"].endswith(".tif")]

    def look(name):
        address = f"/vsicurl/https://storage.googleapis.com/{BUCKET}/{name}"
        with rasterio.open(address) as r:
            return address, r.crs.to_epsg(), transform_bounds(r.crs, "EPSG:4326", *r.bounds)

    with ThreadPoolExecutor(12) as pool:
        out = list(pool.map(look, names))
    path.write_text(json.dumps(out))
    return out


def heights(files, epsg, west, north, wide, high):
    """The height map on a grid of GRID metres, NaN where there is none."""
    import rasterio
    from rasterio.warp import transform_bounds
    from rasterio.windows import from_bounds

    south, east = north - high * GRID, west + wide * GRID
    w, s, e, n = transform_bounds(f"EPSG:{epsg}", "EPSG:4326", west, south, east, north)
    out = np.full((high, wide), np.nan, "f4")
    for address, code, b in files:
        if code != epsg or b[0] > e or b[2] < w or b[1] > n or b[3] < s:
            continue
        with rasterio.open(address) as r:
            # only what the file has, in whole cells: asking for more makes it read the full sharpness
            i, j = max(0, int(np.ceil((r.bounds.left - west) / GRID))), min(wide, int((r.bounds.right - west) / GRID))
            k, m = max(0, int(np.ceil((north - r.bounds.top) / GRID))), min(high, int((north - r.bounds.bottom) / GRID))
            if j <= i or m <= k:
                continue
            a = r.read(2, window=from_bounds(west + i * GRID, north - m * GRID, west + j * GRID, north - k * GRID, r.transform), out_shape=(m - k, j - i))
        part = out[k:m, i:j]
        part[a > -90] = a[a > -90]
    return out


def survey(shapes, epsg, files):
    """The heights of a block on a grid of massing.CELL metres, as they are and smoothed, and which outline each cell lies in: of two, the smaller one.

    Whole buildings are measured on the first, which is nearer to the known heights, and levels are looked for on the second."""
    import shapely
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    from scipy.ndimage import zoom

    w, s, e, n = shapely.total_bounds(shapes)
    west, north = w // GRID * GRID - GRID, n // GRID * GRID + 2 * GRID
    wide, high = int((e - west) / GRID) + 2, int((north - s) / GRID) + 2
    times = int(GRID / massing.CELL)
    seen = heights(files, epsg, west, north, wide, high)
    plain, fine = np.repeat(np.repeat(seen, times, 0), times, 1), zoom(seen, times, order=1, grid_mode=True, mode="nearest")
    order = np.argsort(-shapely.area(shapes), kind="stable")
    label = rasterize(((shapes[i], int(i) + 1) for i in order), out_shape=fine.shape, transform=from_origin(west, north, massing.CELL, massing.CELL), dtype="int32")
    return label, plain, fine, west, north


def measure(count, label, fine):
    """The height of each outline, in metres: 85 of 100 spots inside are lower. NaN where nothing was measured."""
    on = (label > 0) & np.isfinite(fine)
    order = np.argsort(label[on], kind="stable")
    labels, values = label[on][order], fine[on][order]
    out = np.full(count, np.nan)
    if len(labels):
        which, first = np.unique(labels, return_index=True)
        out[which - 1] = [np.percentile(v, 85) for v in np.split(values, first[1:])]
    return out


def tiers(i, shape, label, fine, west, north, known=None):
    """The levels of one outline, see massing.py. What stands in the way of another building is not looked at."""
    from scipy.ndimage import binary_dilation

    c = massing.CELL
    x0, y0, x1, y1 = shape.bounds
    a, b = max(0, int((x0 - west) / c) - 3), max(0, int((north - y1) / c) - 3)
    cut = slice(b, int((north - y0) / c) + 4), slice(a, int((x1 - west) / c) + 4)
    here = label[cut]
    own = here == i + 1
    seen = np.where(own & ~binary_dilation((here > 0) & ~own, iterations=1), fine[cut], np.nan)
    if np.isfinite(seen).sum() * c * c < LARGE_ONE * 0.6 or np.nanpercentile(seen, 95) - np.nanpercentile(seen, 5) < massing.STEP:
        return []
    return massing.levels(shape, own, seen, west + a * c, north - b * c, known)


# --- one block of tiles ---------------------------------------------------------------------------
BUILDING = ["id", "names", "class", "subtype", "height", "num_floors", "roof_shape", "roof_height", "roof_color", "roof_direction", "roof_orientation", "facade_color", "facade_material", "is_underground", "geometry"]
PART = ["building_id", "height", "min_height", "num_floors", "min_floor", "roof_shape", "roof_height", "roof_color", "roof_direction", "roof_orientation", "facade_color", "facade_material", "is_underground", "geometry"]
PLACE = ["names", "basic_category", "confidence", "geometry"]


def read(path, columns, box):
    import pyarrow.dataset as ds

    f = ds.field("bbox", "xmin") <= box[2], ds.field("bbox", "xmax") >= box[0], ds.field("bbox", "ymin") <= box[3], ds.field("bbox", "ymax") >= box[1]
    return ds.dataset(path).to_table(columns=columns, filter=f[0] & f[1] & f[2] & f[3]).to_pydict()


def paint(colour, stuff=None):
    """The colour of a wall or roof. Mappers write "red" and "blue": those become the red and blue that walls are painted in."""
    c = (colour or "").upper()
    if not re.fullmatch(r"#[0-9A-F]{6}", c):
        return STUFF.get(stuff)
    return WORDY.get(c, c)


def roofing(p, i, high):
    """What is known of a roof: its shape, how much of the height it takes, its colour, and which way it lies."""
    shape, rise = p["roof_shape"][i], p["roof_height"][i]
    lie = p["roof_direction"][i]
    return dict(roof=shape, rise=round(min(rise, high), 1) if rise and shape != "flat" else None, cap=paint(p["roof_color"][i]), lie=round(lie) if lie is not None else None, across=p["roof_orientation"][i] == "across" or None)


def under(parts):
    """The parts, where one without a height does not fill the space below others that are known to begin higher up.

    If mapped parts carry those, as the piers of an arch do, the space is open. If nothing does, it reaches up to them."""
    out = []
    for part in parts:
        _, m, foot, top, *_ = part
        over = [q for q in parts if top is None and foot < 3 <= q[2] and q[3] is not None and massing.solid(q[1]).intersection(massing.solid(m)).area > 0.8 * m.area]
        if over and any(q[3] is not None and q[2] < 3 and massing.solid(q[1]).intersection(massing.solid(m)).area > 0.05 * m.area for q in parts):
            continue
        out.append((*part[:3], min(q[2] for q in over), *part[4:]) if over else part)
    return out


def assemble(whole, parts, bare, flat, seen, measured):
    """A building from its mapped parts. The part on the ground that takes the most room carries the signs, the others belong to it.

    parts: (outline in degrees, the same in metres, foot, top or None, its paint, its roof). bare: nothing is made up on its roofs."""
    import shapely

    out = []
    parts = under(parts)
    for g, m, foot, top, colour, roof in parts:
        if top is None:
            top = seen(m)
        top = max(float(np.clip(top or measured, 0.3, 320)), foot + 0.3)
        out.append({**whole, "rings": outlines(g), "height": top, "base": foot, "paint": colour or whole["paint"], **roof, "area": m.area, "bare": bare, "shops": 0, "signs": []})
    # what is mapped above the ground covers the space below it, as long as something carries it
    covered = parts if any(foot < 3 for _, _, foot, *_ in parts) else []
    rest = shapely.difference(massing.solid(flat), shapely.union_all([massing.solid(m) for _, m, *_ in covered], grid_size=0.01), grid_size=0.01)
    if rest.area > max(100, 0.3 * flat.area):  # only the towers were mapped: the outline is what they stand on
        low = seen(rest)
        if low and low > 2.5:
            out.append({**whole, "height": min(low, whole["height"]), "bare": bare})
    main = max((b for b in out if b.get("base", 0) < 3), key=lambda b: b["area"], default=out[0])
    main.update(signs=whole["signs"], shops=whole["shops"])
    for b in out:
        if b is not main:
            b["of"] = main
    return [main, *(b for b in out if b is not main)]


def outlines(g):
    import shapely

    return [shapely.get_coordinates(r)[:-1] for r in (g.exterior, *g.interiors)]


def single(shapes):
    """The largest piece of every shape."""
    return np.array([max(g.geoms, key=lambda p: p.area) if g.geom_type == "MultiPolygon" else g for g in shapes], dtype=object)


def block(sources, files, box):
    """The buildings whose middle lies in a box, as {(x, y): list of buildings}. A building with levels or parts is several of them, one after the other."""
    import shapely
    from rasterio.features import geometry_mask
    from rasterio.transform import from_origin
    from rasterio.warp import transform

    b = read(sources[0], BUILDING, box)
    if not b["geometry"]:
        return {}
    epsg = 32600 + int((box[0] + 180) // 6) + 1

    def metres(shapes, code=(4326, epsg)):
        xy = shapely.get_coordinates(shapes)
        return shapely.set_coordinates(shapes.copy(), np.c_[transform(f"EPSG:{code[0]}", f"EPSG:{code[1]}", xy[:, 0], xy[:, 1])])

    shapes = single(shapely.from_wkb(b["geometry"]))
    flat = metres(shapes)
    label, plain, fine, west, north = survey(flat, epsg, files)
    area, high = shapely.area(flat), measure(len(flat), label, plain)

    p = read(sources[1], PLACE, box)
    inside = defaultdict(list)
    if p["geometry"]:
        spots = metres(shapely.from_wkb(p["geometry"]))
        who, where = shapely.STRtree(flat).query_nearest(spots, max_distance=6, all_matches=False)
        for i, j in sorted(zip(who.tolist(), where.tolist()), key=lambda ij: -(p["confidence"][ij[0]] or 0)):
            inside[j].append((p["basic_category"][i], p["confidence"][i] or 0, (p["names"][i] or {}).get("primary") or ""))

    q, pieces = read(sources[2], PART, box), defaultdict(list)
    if q["geometry"]:
        forms = shapely.from_wkb(q["geometry"])
        for i, (g, m) in enumerate(zip(forms, metres(forms))):
            top = q["height"][i] or (q["num_floors"][i] * FLOOR + 0.6 if q["num_floors"][i] else None)
            foot = q["min_height"][i] or (q["min_floor"][i] or 0) * FLOOR
            if not q["is_underground"][i]:
                for u, v in zip(getattr(g, "geoms", [g]), getattr(m, "geoms", [m])):
                    pieces[q["building_id"][i]].append((u, v, float(foot), top, paint(q["facade_color"][i], q["facade_material"][i]), roofing(q, i, (top or 99) - foot)))

    def seen(m):
        """The height map inside any outline, or nothing."""
        x0, y0, x1, y1 = m.bounds
        c = massing.CELL
        cut = slice(max(0, int((north - y1) / c)), int((north - y0) / c) + 1), slice(max(0, int((x0 - west) / c)), int((x1 - west) / c) + 1)
        v = plain[cut]
        if not v.size:
            return None
        v = v[geometry_mask([m], v.shape, from_origin(west + cut[1].start * c, north - cut[0].start * c, c, c), invert=True, all_touched=m.area < 60)]
        v = v[np.isfinite(v)]
        return float(np.percentile(v, 70)) if len(v) else None

    middle = shapely.get_coordinates(shapely.centroid(shapes))
    xs, ys = tile(middle[:, 0], middle[:, 1])
    out = defaultdict(list)
    for i, g in enumerate(shapes):
        if b["is_underground"][i] or area[i] < 8 or not (box[0] <= middle[i, 0] < box[2] and box[1] <= middle[i, 1] < box[3]):
            continue
        floors, name = b["num_floors"][i], (b["names"][i] or {}).get("primary") or ""
        # a mapped height is surest, then mapped floors, then the height map
        known = b["height"][i] or (floors * FLOOR + 0.6 if floors else None)
        h = float(np.clip(known or (high[i] if np.isfinite(high[i]) else 6), 2.8, 320))
        places, mapped = inside.get(i, []), pieces.get(b["id"][i], [])
        k = kind(area[i], h, b["class"][i], b["subtype"][i], name, [x[:2] for x in places], bool(mapped))
        if mapped and MONUMENT.search(name) and k not in ("flats", "hotel", "office", "mall", "hospital"):
            k = "monument"
        trades = sum(sure >= 0.6 and TRADE.get(c) == "shop" for c, sure, _ in places)
        whole = dict(rings=outlines(g), height=h, kind=k, shops=min(trades, 255), signs=signs(name, places), paint=paint(b["facade_color"][i], b["facade_material"][i]), area=area[i], bare=k == "monument", **roofing(b, i, h))
        here = out[int(xs[i]), int(ys[i])]
        if mapped:
            here += assemble(whole, mapped, len(mapped) > 2 or k == "monument", flat[i], seen, h)
            continue
        steps = tiers(i, flat[i], label, fine, west, north, known) if area[i] >= LARGE_ONE and whole["roof"] in (None, "flat") and k not in ("roof", "temple", "mosque", "church") else []
        here.append({**whole, "height": max(steps[0][2], 2.8)} if steps else whole)
        if steps:
            main = here[-1]
            for (_, foot, top), up in zip(steps[1:], metres(np.array([x[0] for x in steps[1:]], dtype=object), (epsg, 4326))):
                here.append({**whole, "rings": outlines(up), "height": float(min(top, 320)), "base": float(foot), "of": main, "shops": 0, "signs": [], "area": up.area})
    return out


def steps(corners):
    """From each corner to the next, first all to the east and then all to the north, the lowest bytes of all numbers first: that packs to half the size."""
    way = np.diff(corners, axis=0, prepend=np.zeros((1, 2), "<i4")).astype("<i4")
    return np.concatenate([np.frombuffer(way[:, i].tobytes(), np.uint8).reshape(-1, 4).T.reshape(-1) for i in (0, 1)])


def pack(path, city, buildings, **more):
    """One file: outlines in millionths of a degree, heights in tenths of a metre, and the few things only some buildings have.

    up: the foot of a part, and the building in this file it belongs to."""
    rings = [r for b in buildings for r in b["rings"][:255]]
    extra = {name: {i: b[name] for i, b in enumerate(buildings) if b.get(name)} for name in ("signs", "paint", "roof", "rise", "cap", "across", "bare")}
    extra["lie"] = {i: b["lie"] for i, b in enumerate(buildings) if b.get("lie") is not None}
    at = {id(b): i for i, b in enumerate(buildings)}
    extra["up"] = {i: [round(b.get("base", 0), 1), at[id(b["of"])]] if id(b.get("of")) in at else [round(b["base"], 1)] for i, b in enumerate(buildings) if b.get("base") or id(b.get("of")) in at}
    write(path, dict(version=2, city=city, count=len(buildings), kinds=KINDS, **{k: v for k, v in extra.items() if v}, **more), [
        ("height", np.array([round(b["height"] * 10) for b in buildings], np.uint16)),
        ("corner", np.array([len(r) for r in rings], np.uint16)),
        ("ring", np.array([min(len(b["rings"]), 255) for b in buildings], np.uint8)),
        ("kind", np.array([KINDS.index(b["kind"]) for b in buildings], np.uint8)),
        ("shops", np.array([b["shops"] for b in buildings], np.uint8)),
        ("step", steps(np.round(np.concatenate(rings) * 1e6).astype("<i4") if rings else np.zeros((0, 2), "<i4"))),
    ])


def distant(buildings):
    """The high ones of a tile as they are seen from far away: plain outlines, nothing else. Those that make the most of a skyline come first."""
    import shapely

    out = []
    for b in sorted((b for b in buildings if b["height"] >= TALL and b["height"] - b.get("base", 0) >= 3), key=lambda b: -b["height"] * min(b["area"], 900) ** 0.25)[:MOST]:
        g = shapely.Polygon(b["rings"][0]).simplify(1.6e-5)
        ring = shapely.get_coordinates(g)[:-1] if g.geom_type == "Polygon" and not g.is_empty else b["rings"][0]
        out.append(dict(rings=[ring], height=b["height"], kind=b["kind"], shops=0, base=0 if b.get("of") is None or b["of"]["height"] < TALL else b.get("base", 0)))
    return out


def square(sources, files, step, at):
    (w, n), (e, s) = corner(*at), corner(at[0] + step, at[1] + step)
    return block(sources, files, (w, s, e, n))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("city", choices=sorted(BOXES))
    parser.add_argument("--box", type=float, nargs=4, metavar=("WEST", "SOUTH", "EAST", "NORTH"))
    args = parser.parse_args()
    os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_MULTIPLEX="YES", GDAL_HTTP_MAX_RETRY="4", GDAL_HTTP_RETRY_DELAY="3", GDAL_CACHEMAX="128")
    box, folder = args.box or BOXES[args.city], OUT / args.city
    raw = OUT / "raw" / (args.city if not args.box else f"{args.city}-part")
    sources, files = overture(args.city, box, raw), height_files(box, raw)
    (x0, x1), (y1, y0) = tile([box[0], box[2]], [box[1], box[3]])
    far, count, tiered, kinds, step = defaultdict(list), 0, 0, Counter(), 4
    x0, y0 = x0 - x0 % step, y0 - y0 % step

    todo = [(x, y) for x in range(x0, x1 + 1, step) for y in range(y0, y1 + 1, step)]
    with ProcessPoolExecutor(3) as pool:
        for k, found in enumerate(pool.map(partial(square, sources, files, step), todo), 1):
            for (i, j), list_ in found.items():
                pack(folder / f"{i}-{j}.tile", args.city, list_)
                count += sum(b.get("of") is None for b in list_)
                tiered += len({id(b["of"]) for b in list_ if b.get("of") is not None})
                kinds.update(b["kind"] for b in list_ if b.get("of") is None)
                far[i >> (Z - FAR), j >> (Z - FAR)] += [b for b in list_ if b["height"] >= TALL]
            if k % 8 == 0 or k == len(todo):
                print(f"  {k} of {len(todo)} blocks: {count} buildings so far, {tiered} of them in several parts", flush=True)
    for (i, j), list_ in far.items():
        pack(folder / f"far-{i}-{j}.tile", args.city, distant(list_))
    print(f"{args.city}: {count} buildings, {tiered} in several parts. " + ", ".join(f"{k} {n}" for k, n in kinds.most_common()))


if __name__ == "__main__":
    main()
