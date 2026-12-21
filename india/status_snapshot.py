"""Write a small, dated JSON summary of the saved Indian archive for the documentation site.

Run from the repository root whenever you want the site's "Data status" page refreshed:

    python -m india.status_snapshot --out nito-zenin/content/data/data-status.json

Reads only <archive>/<city>/history/*.json (timestamps), never writes under the archive,
and keeps no coordinates, link IDs or speeds.
"""

import argparse
import json
from datetime import datetime
from pathlib import Path

from .gate import DAY_PART_STARTS, IST, coverage, day_part, tier
from .models import temporal_pairs

REQUIRED_PAIRS = 72  # india.models: hourly pairs needed before the adaptive models unlock
LABELS = ["00:00–06:00", "06:00–11:00", "11:00–16:00", "16:00–21:00", "21:00–24:00"]


def iso(stamp):
    return datetime.fromtimestamp(stamp, IST).isoformat(timespec="minutes")


def city_status(city, frames):
    frames = sorted(frames, key=lambda f: f["source_updated"])
    pairs = list(temporal_pairs(frames))
    by_part = [0] * len(DAY_PART_STARTS)
    for old, _ in pairs:
        by_part[day_part(datetime.fromtimestamp(old["source_updated"], IST).hour)] += 1
    c = coverage(pairs)
    return dict(
        city=city,
        snapshots=len(frames),
        first_source=iso(frames[0]["source_updated"]) if frames else None,
        last_source=iso(frames[-1]["source_updated"]) if frames else None,
        usable_pairs=len(pairs),
        pairs_by_day_part=by_part,
        days=c["days"],
        has_weekday=c["has_weekday"],
        has_weekend=c["has_weekend"],
        tier=tier(pairs),
    )


def snapshot(archive, now=None):
    archive = Path(archive)
    cities = []
    for root in sorted(p for p in archive.iterdir() if (p / "history").is_dir()):
        frames = []
        for path in sorted((root / "history").glob("*.json")):
            frame = json.loads(path.read_text())
            frames.append(
                dict(source_updated=frame["source_updated"], collected=frame["collected"])
            )
        if frames:
            cities.append(city_status(root.name, frames))
    return dict(
        schema=1,
        generated_at=(now or datetime.now(IST)).isoformat(timespec="minutes"),
        required_pairs=REQUIRED_PAIRS,
        day_parts=LABELS,
        cities=cities,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--archive", type=Path, default=Path("output/india"))
    parser.add_argument(
        "--out", type=Path, default=Path("nito-zenin/content/data/data-status.json")
    )
    args = parser.parse_args()
    result = snapshot(args.archive)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n")
    print(f"Wrote {args.out} for {len(result['cities'])} cities at {result['generated_at']}")


if __name__ == "__main__":
    main()
