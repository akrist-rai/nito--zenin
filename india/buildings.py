"""The buildings of a city for the map app: real outlines, measured heights, what each one is and the names on its signs.

    python -m india.buildings bengaluru
    python -m india.buildings bengaluru --box 77.575 12.915 77.635 12.945     # a part of it, for trying things out

Needs: pip install -r requirements-buildings.txt
Outlines, uses and names: Overture Maps (OpenStreetMap, Google and Microsoft outlines). Heights: Google Open Buildings 2.5D Temporal, 2023.
Both are public. The result goes to output/buildings/<city>/, one file for every map tile of level 15, and is not published.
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
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

from india.maps import BOXES
from india.streets import write

OUT = Path("output/buildings")
Z = 15
BUCKET = "open-buildings-temporal-data"
YEAR = "2023_06_30"
GRID = 4.0  # metres. The height map is no sharper than this, and at 2 m the heights were no better.
FLOOR = 3.1  # metres
TALL = 15  # metres: these are also shown from far away

KINDS = ["home", "flats", "shop", "mall", "office", "hotel", "hospital", "school", "temple", "mosque", "church", "station", "shed", "roof", "public"]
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
LARGE = {"hotel": 90, "hospital": 250, "school": 200, "temple": 0, "mosque": 0, "church": 0, "public": 150}  # square metres it takes to be one


# --- what a building is ---------------------------------------------------------------------------
def kind(area, height, use=None, subtype=None, name="", places=()):
    """What to draw. places: (category, confidence) of the places inside, the surest first."""
    if use in CLASS and CLASS[use] != "home":
        return CLASS[use]
    for word, k in WORDS:
        if name and word.search(name):
            return k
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
def tile(lon, lat):
    n = 2 ** Z
    lat = np.radians(lat)
    return np.floor((np.asarray(lon) + 180) / 360 * n).astype(int), np.floor((1 - np.arcsinh(np.tan(lat)) / np.pi) / 2 * n).astype(int)


def corner(x, y):
    n = 2 ** Z
    return x / n * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))


# --- sources --------------------------------------------------------------------------------------
def overture(city, box, raw):
    """The files of Overture for a box, downloaded once."""
    for what in ("building", "place"):
        path = raw / f"{what}.parquet"
        if path.exists():
            continue
        raw.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(".part")
        tool = Path(sys.executable).with_name("overturemaps")
        subprocess.run([str(tool), "download", f"--bbox={','.join(map(str, box))}", "-f", "geoparquet", f"--type={what}", "-o", str(part)], check=True)
        part.replace(path)
    return raw / "building.parquet", raw / "place.parquet"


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
            a = r.read(2, window=from_bounds(west, south, east, north, r.transform), out_shape=(high, wide), boundless=True, fill_value=-99)
        out[a > -90] = a[a > -90]
    return out


def measure(shapes, epsg, files):
    """The height of each outline, in metres: 85 of 100 spots inside are lower. NaN where nothing was measured."""
    import shapely
    from rasterio.features import rasterize
    from rasterio.transform import from_origin

    w, s, e, n = shapely.total_bounds(shapes)
    west, north = w // GRID * GRID - GRID, n // GRID * GRID + 2 * GRID
    wide, high = int((e - west) / GRID) + 2, int((north - s) / GRID) + 2
    fine = np.repeat(np.repeat(heights(files, epsg, west, north, wide, high), 2, 0), 2, 1)  # so that narrow houses are met
    label = rasterize(((g, i + 1) for i, g in enumerate(shapes)), out_shape=fine.shape, transform=from_origin(west, north, GRID / 2, GRID / 2), dtype="int32")
    on = (label > 0) & np.isfinite(fine)
    order = np.argsort(label[on], kind="stable")
    labels, values = label[on][order], fine[on][order]
    out = np.full(len(shapes), np.nan)
    if len(labels):
        which, first = np.unique(labels, return_index=True)
        out[which - 1] = [np.percentile(v, 85) for v in np.split(values, first[1:])]
    return out


# --- one block of tiles ---------------------------------------------------------------------------
BUILDING = ["names", "class", "subtype", "height", "num_floors", "roof_shape", "facade_color", "is_underground", "geometry"]
PLACE = ["names", "basic_category", "confidence", "geometry"]


def read(path, columns, box):
    import pyarrow.dataset as ds

    f = ds.field("bbox", "xmin") <= box[2], ds.field("bbox", "xmax") >= box[0], ds.field("bbox", "ymin") <= box[3], ds.field("bbox", "ymax") >= box[1]
    return ds.dataset(path).to_table(columns=columns, filter=f[0] & f[1] & f[2] & f[3]).to_pydict()


def block(sources, files, box, only=None):
    """The buildings whose middle lies in a box, as {(x, y): list of buildings}."""
    import shapely
    from rasterio.warp import transform

    b = read(sources[0], BUILDING, box)
    if not b["geometry"]:
        return {}
    epsg = 32600 + int((box[0] + 180) // 6) + 1
    shapes = shapely.from_wkb(b["geometry"])
    shapes = np.array([max(g.geoms, key=lambda p: p.area) if g.geom_type == "MultiPolygon" else g for g in shapes])
    xy = shapely.get_coordinates(shapes)
    flat = shapely.set_coordinates(shapes.copy(), np.c_[transform("EPSG:4326", f"EPSG:{epsg}", xy[:, 0], xy[:, 1])])
    area, high = shapely.area(flat), measure(flat, epsg, files)

    p = read(sources[1], PLACE, box)
    inside = defaultdict(list)
    if p["geometry"]:
        spots = shapely.from_wkb(p["geometry"])
        q = shapely.get_coordinates(spots)
        spots = shapely.points(np.c_[transform("EPSG:4326", f"EPSG:{epsg}", q[:, 0], q[:, 1])])
        who, where = shapely.STRtree(flat).query_nearest(spots, max_distance=6, all_matches=False)
        for i, j in sorted(zip(who.tolist(), where.tolist()), key=lambda ij: -(p["confidence"][ij[0]] or 0)):
            inside[j].append((p["basic_category"][i], p["confidence"][i] or 0, (p["names"][i] or {}).get("primary") or ""))

    middle = shapely.get_coordinates(shapely.centroid(shapes))
    xs, ys = tile(middle[:, 0], middle[:, 1])
    out = defaultdict(list)
    for i, g in enumerate(shapes):
        if b["is_underground"][i] or area[i] < 8 or not (box[0] <= middle[i, 0] < box[2] and box[1] <= middle[i, 1] < box[3]):
            continue
        floors, name = b["num_floors"][i], (b["names"][i] or {}).get("primary") or ""
        # a mapped height is surest, then mapped floors, then the height map
        h = b["height"][i] or (floors * FLOOR + 0.6 if floors else None) or (high[i] if np.isfinite(high[i]) else 6)
        h = float(np.clip(h, 2.8, 320))
        places = inside.get(i, [])
        k = kind(area[i], h, b["class"][i], b["subtype"][i], name, [x[:2] for x in places])
        trades = sum(sure >= 0.6 and TRADE.get(c) == "shop" for c, sure, _ in places)
        rings = [shapely.get_coordinates(r)[:-1] for r in (g.exterior, *g.interiors)]
        out[int(xs[i]), int(ys[i])].append(dict(rings=rings, height=h, kind=k, shops=min(trades, 255), signs=signs(name, places), paint=b["facade_color"][i], roof=b["roof_shape"][i], area=area[i]))
    return out


def pack(path, city, buildings, **more):
    """One file: outlines in millionths of a degree, heights in tenths of a metre, and the few things only some buildings have."""
    rings = [r for b in buildings for r in b["rings"]]
    extra = {name: {i: b[name] for i, b in enumerate(buildings) if b[name]} for name in ("signs", "paint", "roof")}
    write(path, dict(version=1, city=city, count=len(buildings), kinds=KINDS, **extra, **more), [
        ("first", np.cumsum([0] + [len(b["rings"]) for b in buildings]).astype(np.uint32)),
        ("corner", np.cumsum([0] + [len(r) for r in rings]).astype(np.uint32)),
        ("xy", np.round(np.concatenate(rings).reshape(-1) * 1e6).astype(np.int32) if rings else np.zeros(0, np.int32)),
        ("height", np.array([round(b["height"] * 10) for b in buildings], np.uint32)),
        ("kind", np.array([KINDS.index(b["kind"]) for b in buildings], np.uint8)),
        ("shops", np.array([b["shops"] for b in buildings], np.uint8)),
    ])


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
    tall, count, kinds, step = [], 0, Counter(), 4
    for x in range(x0, x1 + 1, step):
        for y in range(y0, y1 + 1, step):
            (w, n), (e, s) = corner(x, y), corner(x + step, y + step)
            found = block(sources, files, (w, s, e, n))
            for (i, j), list_ in found.items():
                pack(folder / f"{i}-{j}.tile", args.city, list_)
                count += len(list_)
                kinds.update(b["kind"] for b in list_)
                tall += [b for b in list_ if b["height"] >= TALL]
        print(f"  column {(x - x0) // step + 1} of {(x1 - x0) // step + 1}: {count} buildings so far", flush=True)
    pack(folder / "tall.tile", args.city, tall)
    print(f"{args.city}: {count} buildings, {len(tall)} of them {TALL} m or higher. " + ", ".join(f"{k} {n}" for k, n in kinds.most_common()))


if __name__ == "__main__":
    main()
