"""Draws the maps of experiments/city_spread.ts for the documentation, and keeps its numbers.

    python experiments/city_spread_maps.py FOLDER        FOLDER holds <city>.json of the five cities. Needs Pillow.
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "deployment-documentation/app/static/docs"
CITIES = ("bengaluru", "chennai", "delhi", "hyderabad", "mumbai")
GROUND, STREET, ROAD, FULL, FINE = "#C2D1F3", "#E4EBFA", "#FFFFFF", "#E5362B", "#0B4FD9"


def picture(d, how, size, wide=1.0):
    """The main streets, and on top every road with trips: as wide as its trips, red when it has more than it can take."""
    lat = np.radians((d["box"][1] + d["box"][3]) / 2)
    flat = lambda p: np.column_stack([np.array(p[::2]) * np.cos(lat), -np.array(p[1::2])])
    used = np.concatenate([flat(r[2]) for r in d["drawn"]["map"]])
    low, high = np.percentile(used, 8, 0), np.percentile(used, 92, 0)
    middle, half = (low + high) / 2, max(high - low) * 0.56
    big = size * 2
    spot = lambda p: [tuple(q) for q in ((flat(p) - middle) / half + 1) * big / 2]
    im = Image.new("RGB", (big, big), GROUND)
    pen = ImageDraw.Draw(im)
    for kind, p in sorted(d["main"], key=lambda r: -r[0]):
        pen.line(spot(p), fill=ROAD if kind < 3 else STREET, width=max(2, int(size / (260 if kind < 3 else 420))), joint="curve")
    for trips, full, p in sorted(d["drawn"][how], key=lambda r: (r[1] > 1, r[0])):
        if trips >= 25:
            pen.line(spot(p), fill=FULL if full > 1 else FINE, width=max(2, int(size / 1000 * wide * (2 + 0.42 * trips**0.5))), joint="curve")
    return im.resize((size, size), Image.LANCZOS)


def main():
    numbers = {}
    OUT.mkdir(parents=True, exist_ok=True)
    for city in CITIES:
        d = json.loads(Path(sys.argv[1], f"{city}.json").read_text())
        numbers[city] = [{k: round(v, 3) if isinstance(v, float) else v for k, v in r.items()} for r in d["rows"]]
        for how in ("map", "shared"):
            size = 1000 if city == "bengaluru" else 640
            picture(d, how, size, 1.0 if size == 1000 else 1.35).save(OUT / f"{city}-{'alone' if how == 'map' else 'spread'}.webp", quality=82, method=6)
    (ROOT / "green/spread.json").write_text(json.dumps(numbers, indent=1) + "\n")


if __name__ == "__main__":
    main()
