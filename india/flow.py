"""Put the bus readings onto the streets of the map app.

    python -m india.flow bengaluru          once
    python -m india.flow bengaluru --watch  again after every collection

Reads output/india/<city>/snapshot.json, which the watcher writes, and only writes streets.flow beside it. The file says how
freely each street flows: 200 is as on an empty road, 100 is half as fast. It holds the feed's data, so it is private (D32).
"""

import argparse
import json
import time
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

from india.streets import FREE, load, write

STEP, NEAR, HEADING, ENOUGH = 15, 20, np.cos(np.radians(40)), 0.6  # metres, metres, direction, share of the street
HOURS = 24


def segments(points, scale):
    """Start, direction, length and owner of every straight piece of many lines."""
    line = np.concatenate(points) * scale
    owner = np.repeat(np.arange(len(points)), [len(p) for p in points])
    same = owner[1:] == owner[:-1]
    return line[:-1][same], (line[1:] - line[:-1])[same], owner[1:][same]


def samples(start, run, owner):
    """Points about every STEP metres with the direction and the length each stands for."""
    long = np.hypot(*run.T)
    start, run, owner, long = start[long > 0], run[long > 0], owner[long > 0], long[long > 0]
    n = np.maximum(1, np.ceil(long / STEP)).astype(int)
    which = np.repeat(np.arange(len(n)), n)
    share = (np.arange(len(which)) - np.repeat(np.cumsum(n) - n, n) + 0.5) / n[which]
    return start[which] + run[which] * share[:, None], (run / long[:, None])[which], owner[which], (long / n)[which]


def street_segments(a, scale):
    """The same as segments(), for all streets of a city at once."""
    bends = np.diff(a["shape_first"].astype(np.int64))
    first = np.concatenate([[0], np.cumsum(bends + 2)])
    line = np.empty((first[-1], 2))
    inside = np.ones(len(line), bool)
    inside[first[:-1]] = inside[first[1:] - 1] = False
    xy = a["xy"].reshape(-1, 2)
    line[first[:-1]], line[first[1:] - 1], line[inside] = xy[a["from"]], xy[a["to"]], a["shape"].reshape(-1, 2)
    line *= scale / 1e6
    owner = np.repeat(np.arange(len(bends)), bends + 2)
    same = owner[1:] == owner[:-1]
    return line[:-1][same], (line[1:] - line[:-1])[same], owner[1:][same]


def match(header, arrays, rows):
    """The streets under each bus link: driven the same way, within 20 m, along at least 60% of the street."""
    if not rows:
        return []
    scale = np.array([np.cos(np.radians((header["box"][1] + header["box"][3]) / 2)), 1]) * 111195
    at, way, link, _ = samples(*segments([np.asarray(r["line"], float) for r in rows], scale))
    start, run, owner = street_segments(arrays, scale)

    # most streets have no bus anywhere near: leave them out before looking closely
    cell = 60
    key = lambda p: np.floor(p[:, 0] / cell).astype(np.int64) * 10_000_000 + np.floor(p[:, 1] / cell).astype(np.int64)
    busy = np.unique(np.concatenate([key(at + np.array([i, j]) * cell) for i in (-1, 0, 1) for j in (-1, 0, 1)]))
    spots, along, street, long = samples(start, run, owner)
    close = np.isin(key(spots), busy)
    whole = np.bincount(street, long, minlength=header["edges"])
    spots, along, street, long = spots[close], along[close], street[close], long[close]

    k = min(48, len(at))
    far, hit = cKDTree(at).query(spots, k=k, distance_upper_bound=NEAR)
    far, hit = far.reshape(len(spots), k), hit.reshape(len(spots), k)
    i, j = np.nonzero(np.isfinite(far))
    h = hit[i, j]
    good = (along[i] * way[h]).sum(1) > HEADING
    pairs = np.unique(i[good].astype(np.int64) * len(rows) + link[h[good]])  # each spot once per link
    i, l = pairs // len(rows), pairs % len(rows)
    both, back = np.unique(l * header["edges"] + street[i], return_inverse=True)
    covered = np.bincount(back, long[i], minlength=len(both))
    l, e = both // header["edges"], both % header["edges"]
    keep = covered >= ENOUGH * whole[e]
    return np.split(e[keep], np.searchsorted(l[keep], np.arange(1, len(rows))))


def flows(header, arrays, snapshot):
    rows = [r for r in snapshot["rows"] if r.get("free") and r.get("speed")]
    number = lambda v: np.nan if v is None else v
    values = np.array([[r["speed"], number(r.get("next_hour_kmh")), *map(number, r["profile"])] for r in rows], float).reshape(-1, 2 + HOURS)
    forecast = bool(len(values)) and bool(np.isfinite(values[:, 1]).any())
    if len(values):
        values /= np.array([r["free"] for r in rows])[:, None]
        usual = np.array([np.nanmean(v) if np.isfinite(v).any() else now for v, now in zip(values[:, 2:], values[:, 0])])
        values[:, 2:] = np.where(np.isnan(values[:, 2:]), usual[:, None], values[:, 2:])
        coming = (int(snapshot["source_updated"] / 3600 + 5.5) + 1) % HOURS  # next hour, India time
        values[:, 1] = np.where(np.isnan(values[:, 1]), values[:, 2 + coming], values[:, 1])
        values = np.clip(values, 0.05, 1)
    under = match(header, arrays, rows)
    edges = np.concatenate(under) if under else np.array([], int)
    if not len(edges):
        raise ValueError(f"{header['city']}: no bus link lies on a street")
    links = np.repeat(np.arange(len(rows)), [len(u) for u in under])
    covered, at = np.unique(edges, return_inverse=True)
    total = np.zeros((len(covered), 2 + HOURS))
    np.add.at(total, at, values[links])
    mean = total / np.bincount(at)[:, None]

    kinds = arrays["kind"][covered]
    usual = np.array([np.median(mean[kinds == k] if (kinds == k).any() else mean, axis=0) for k in range(len(header["kinds"]))])
    row = arrays["kind"].astype(np.uint32)
    row[covered] = len(usual) + np.arange(len(covered), dtype=np.uint32)
    table = np.round(np.concatenate([usual, mean]) * 200).astype(np.uint8)
    head = dict(version=1, city=header["city"], streets=header["id"], readings=snapshot["source_updated"], forecast=forecast, rows=len(table), covered=len(covered))
    return head, [("row", row), ("table", table.reshape(-1))]


def update(city, streets, india):
    """Write a new flow file if the readings or the streets are newer. Returns its header, or None."""
    source, target = Path(india) / city / "snapshot.json", Path(india) / city / "streets.flow"
    header, arrays = load(Path(streets) / f"{city}.streets")
    snapshot = json.loads(source.read_text())
    if target.exists():
        old = load(target)[0]
        if (old["readings"], old["streets"]) == (snapshot["source_updated"], header["id"]):
            return None
    head, body = flows(header, arrays, snapshot)
    write(target, head, body)
    metres = arrays["metres"]
    lies = dict(body)["row"] >= len(header["kinds"])
    for i, kind in enumerate(header["kinds"]):
        mine = arrays["kind"] == i
        if kind in FREE and mine.any():
            print(f"  {kind}: {100 * metres[mine & lies].sum() / metres[mine].sum():.0f}% of {metres[mine].sum() / 1000:.0f} km has a bus reading")
    return head


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("city", nargs="+")
    parser.add_argument("--streets", type=Path, default=Path("output/streets"))
    parser.add_argument("--india", type=Path, default=Path("output/india"))
    parser.add_argument("--watch", action="store_true", help="look for new readings every minute")
    args = parser.parse_args()
    while True:
        for city in args.city:
            try:
                head = update(city, args.streets, args.india)
                if head:
                    print(f"{city}: {head['covered']} streets from the readings of {time.strftime('%d %B %H:%M', time.localtime(head['readings']))}, {'with' if head['forecast'] else 'without'} a forecast", flush=True)
            except (OSError, ValueError, KeyError) as error:
                if not args.watch:
                    raise
                print(f"{city}: {error}", flush=True)
        if not args.watch:
            return
        time.sleep(60)


if __name__ == "__main__":
    main()
