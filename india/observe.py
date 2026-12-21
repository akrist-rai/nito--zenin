"""Reclaim traffic feed. Keep observations, historical context and hypotheses distinct."""

import hashlib
import json
import time
from collections import Counter
from datetime import datetime, timedelta, timezone

import requests

from .maps import BOXES, Context

IST = timezone(timedelta(hours=5, minutes=30))
API = "https://api.reclaim.city/traffic/v1"
MAX_AGE = 1800


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, allow_nan=False).encode()).hexdigest()


def transient(error):
    if isinstance(error, (requests.ConnectionError, requests.Timeout)):
        return True
    response = getattr(error, "response", None)
    return isinstance(error, requests.HTTPError) and response is not None and response.status_code >= 500


def fetch(city, endpoint, attempts=4, backoff=(30, 60, 120), sleep=time.sleep):
    if city not in BOXES:
        raise ValueError("Unsupported city")
    for attempt in range(attempts):
        try:
            response = requests.get(
                f"{API}/{city}/{endpoint}",
                timeout=(10, 45),
                headers={"User-Agent": "NitoZenin/1.0 (public bus analysis)"},
            )
            response.raise_for_status()
            return response.json()
        except (requests.ConnectionError, requests.Timeout, requests.HTTPError) as error:
            if attempt + 1 >= attempts or not transient(error):
                raise
            sleep(backoff[min(attempt, len(backoff) - 1)])


def valid_speed(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and 0 < x <= 130


def fresh(stamp, now):
    if not isinstance(stamp, int) or not -120 <= now - stamp <= MAX_AGE:
        raise ValueError("Missing, stale or future speed timestamp")


def metrics(speed, free, typical, length):
    seconds = 3.6 * length / speed
    delay = score = tti = None
    if free:
        delay = max(0.0, seconds - 3.6 * length / free)
        score = round(100 * max(0.0, 1 - speed / free), 1)
        tti = free / speed
    loss = None if not typical else 1 - speed / typical
    if loss is None or score is None:
        pattern = "insufficient baseline"
    elif loss >= 0.25 and typical - speed >= 3:
        pattern = "unusually slow"
    elif score >= 30 and typical <= 0.75 * free:
        pattern = "recurring slowdown"
    elif score >= 30:
        pattern = "slow"
    else:
        pattern = "near reference"
    return dict(
        seconds=seconds, delay_s=delay, tti=tti, congestion=score, loss_vs_typical=loss, pattern=pattern
    )


def measure(feature, city, hour, how, context):
    p = feature["properties"]
    line = feature["geometry"]["coordinates"]
    key = p["id"]
    if not key.startswith(city + ":") or key.count("|") != 1 or not all(key.split(":", 1)[1].split("|")):
        raise ValueError("bad key")
    if (
        feature["geometry"]["type"] != "LineString"
        or len(line) < 2
        or not all(67 < x < 98 and 6 < y < 38 for x, y in line)
    ):
        raise ValueError("bad geometry")
    length = p["length_m"]
    speed = p["speed_kmph_now"]
    count = p["buses_last_hour"]
    if not valid_speed(speed) or not 0 < length <= 50000 or not isinstance(count, int) or count < 3:
        raise ValueError("low support or invalid measurement")
    profile = [x if valid_speed(x) else None for x in p["typical_kmph_by_hour"]]
    if len(profile) != 24:
        raise ValueError("invalid hourly profile")
    free = p.get("free_flow_kmph")
    if not valid_speed(free):
        free = None
    typical = profile[hour]
    return dict(
        id=key,
        origin=p.get("from_stop"),
        destination=p.get("to_stop"),
        length_m=length,
        speed=speed,
        buses=count,
        free=free,
        typical=typical,
        profile=profile,
        line=line,
        **context.match(line, how),
        **metrics(speed, free, typical, length),
    )


def observe(city, feed, layer=None, police=None, now=None):
    now = int(time.time()) if now is None else now
    if (
        city not in BOXES
        or feed["city"] != city
        or feed["when"] != "now"
        or feed["now_window_min"] != 60
        or feed["window_days"] != 7
        or feed["freshness"]["ok"] is not True
        or feed["count"] != len(feed["features"])
    ):
        raise ValueError("Wrong city, window, coverage or unhealthy feed")
    stamp = feed["freshness"]["source_updated"]
    fresh(stamp, now)
    clock = datetime.fromtimestamp(stamp, IST)
    context = Context(city, layer, police)
    rows = []
    rejected = Counter()
    counts = Counter(f.get("properties", {}).get("id") for f in feed["features"])
    for f in feed["features"]:
        if counts[f.get("properties", {}).get("id")] > 1:
            rejected["duplicate key"] += 1
            continue
        try:
            rows.append(measure(f, city, clock.hour, clock.weekday() * 24 + clock.hour, context))
        except (KeyError, TypeError, ValueError, AttributeError, IndexError):
            rejected["invalid or low support"] += 1
    if not rows:
        raise ValueError("No valid observed links")
    return dict(
        schema=1,
        city=city,
        source_updated=stamp,
        ist=clock.isoformat(),
        collected=now,
        url=f"{API}/{city}/speeds?profile=1&min_buses=3&limit=5000",
        window_minutes=60,
        raw_sha256=digest(feed),
        rejected=dict(rejected),
        possibly_capped=feed["count"] >= 5000,
        map_info={k: v for k, v in layer.items() if k != "nodes"} if layer else None,
        map_sha256=digest(layer) if layer else None,
        police_period=police["meta"]["period"] if police else None,
        police_sha256=digest(police) if police else None,
        rows=rows,
    )


def collect(city, layer=None):
    police = None
    if city == "bengaluru":
        try:
            police = fetch(city, "hotspots?profile=1")
        except (requests.RequestException, ValueError) as exc:
            print(f"Historical police layer unavailable: {exc}")
    return observe(city, fetch(city, "speeds?profile=1&min_buses=3&limit=5000"), layer, police)
