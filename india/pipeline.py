"""Collect one city, run the spatial audit, and keep a versioned local archive."""

import argparse
import fcntl
import json
import time
import uuid
from pathlib import Path

from .dashboard import dashboard
from .maps import BOXES
from .models import compact, future, review, score_issued, summarize
from .observe import collect, digest, fresh


def write(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}")
    temp.write_text(value if isinstance(value, str) else json.dumps(value, allow_nan=False))
    temp.replace(path)


def read(path):
    return json.loads(Path(path).read_text())


def analyze(data, output, history=(), mamba_epochs=None):
    report = summarize(data)
    report["control_review"] = review(data["rows"])
    latest = compact(data)
    report["realised"] = score_issued(history, latest)
    forecast = future([*history, latest], mamba_epochs=mamba_epochs)
    probabilities = forecast.pop("probabilities", {})
    speeds = forecast.pop("forecasts")
    decisions = forecast.pop("decisions", {})
    report["next_hour"] = dict(forecast, coverage=len(speeds))
    for row in data["rows"]:
        key = row["id"]
        row["next_hour_kmh"] = speeds.get(key)
        row["event_probability"] = probabilities.get(key)
        row["expert"] = decisions.get(key, forecast["policy"]) if key in speeds else None
    data["next_hour"] = report["next_hour"]
    data["realised"] = report["realised"]
    write(output / "snapshot.json", data)
    write(output / "index.html", dashboard(data, report))
    write(output / "summary.json", report)
    return report


def cloud(city, layer, output, job):
    data = collect(city, layer)
    report = analyze(data, output)
    write(output / "receipt.json", dict(job=job, city=city, sha256=digest(data)))
    print(json.dumps(report, indent=2))


def verify(output, city, job=None):
    receipt = read(output / "receipt.json")
    data = read(output / "snapshot.json")
    if (
        data["schema"] != 1
        or receipt["city"] != city
        or data["city"] != city
        or receipt["sha256"] != digest(data)
        or (job and job != receipt["job"])
        or not data["rows"]
        or data["window_minutes"] != 60
    ):
        raise ValueError("Mismatched Kaggle output, checksum or schema")
    fresh(data["source_updated"], data["collected"])
    return data


def archive(data, base, now=None, mamba_epochs=None):
    city = data["city"]
    if city not in BOXES:
        raise ValueError("Unknown city")
    root = Path(base) / city
    root.mkdir(parents=True, exist_ok=True)
    stamp = data["source_updated"]
    now = int(time.time()) if now is None else now
    with (root / "archive.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        files = sorted((root / "history").glob("*.json"))
        if files and stamp <= int(files[-1].stem):
            return dict(status="unchanged", source_updated=stamp)
        fresh(stamp, now)
        if data["collected"] > now + 120:
            raise ValueError("Collection timestamp in the future")
        fresh(stamp, data["collected"])
        # Bound training memory. The on-disk record remains available for replay.
        history = []
        for path in files[-167:]:
            frame = read(path)
            if stamp - frame["source_updated"] > 4800:
                frame.pop("issued", None)
            history.append(frame)
        report = analyze(data, root, history, mamba_epochs=mamba_epochs)
        issued = {
            row["id"]: [row["next_hour_kmh"], row["event_probability"]]
            for row in data["rows"]
            if row["next_hour_kmh"] is not None
        }
        write(
            root / "history" / f"{stamp}.json",
            dict(
                compact(data),
                issued=issued,
                policy=report["next_hour"]["policy"],
                realised=report["realised"],
            ),
        )
        return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--city", choices=BOXES, default="bengaluru")
    parser.add_argument("--map", type=Path)
    parser.add_argument("--output", type=Path, default=Path("output/india"))
    args = parser.parse_args()
    path = args.map or args.output / f"{args.city}-osm.json"
    layer = read(path) if args.map or path.exists() else None
    print(json.dumps(archive(collect(args.city, layer), args.output), indent=2))
