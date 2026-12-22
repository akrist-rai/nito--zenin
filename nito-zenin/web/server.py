"""Private same-origin map application. City snapshots and local routing simulations."""

import json
import os
import random
import threading
import time
from functools import lru_cache
from pathlib import Path
from typing import Literal

import requests
from fastapi import APIRouter, FastAPI, HTTPException, Request, Response
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from india.corridors import Petrol, compare
from india.maps import BOXES
from india.observe import collect, digest, metrics
from india.pipeline import archive, read
from .coordination import corridor_split, router

SITE = Path(__file__).resolve().parents[1]
ROOT = SITE.parent
MAPS = SITE / "static/maps"
STORE = Path(os.environ.get("INDIA_DIR", ROOT / "output/india"))
city_api = APIRouter()


class Plan(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    origin: str = Field(default="", max_length=128)
    destination: str = Field(default="", max_length=128)
    period: Literal["observed", "forecast", "typical"] = "observed"
    hour: int = Field(default=18, ge=0, le=23)
    price: float = Field(default=100, gt=0, le=500)
    stops: float = Field(default=1, ge=0, le=10)
    idle: float = Field(default=0.5, ge=0, le=1)
    stamp: int | None = None


def location(city):
    if city not in BOXES:
        raise HTTPException(404, "Unknown city")
    return STORE / city / "snapshot.json"


@lru_cache(maxsize=4)
def load(path, mtime):
    try:
        data = read(path)
    except (OSError, ValueError) as exc:
        raise HTTPException(503, "Cannot read the saved snapshot. Try collecting again.") from exc
    if (
        not isinstance(data, dict)
        or data.get("city") != path.parent.name
        or data.get("schema") != 1
        or not isinstance(data.get("rows"), list)
        or not data["rows"]
        or not isinstance(data.get("source_updated"), int)
        or not isinstance(data.get("ist"), str)
    ):
        raise HTTPException(503, "Snapshot city or format mismatch")
    return data


def snapshot(city):
    path = location(city)
    if not path.is_file():
        raise HTTPException(404, "Collect an observation for this city first")
    return load(path, path.stat().st_mtime_ns)


@city_api.get("/api/cities")
def cities(include_empty: bool = False):
    return [city for city in BOXES if include_empty or location(city).is_file()]


refresh_lock = threading.Lock()
last_refresh = {}


@city_api.post("/api/{city}/collect")
def refresh(city: str, request: Request):
    """Only manual local requests. The browser must opt in to a same-origin POST."""
    location(city)
    if os.environ.get("NITO_READONLY") == "1":
        raise HTTPException(403, "Fresh collection is turned off on this public copy")
    if request.headers.get("x-nito-refresh") != "1":
        raise HTTPException(403, "Use the refresh button on this server")
    if not refresh_lock.acquire(blocking=False):
        raise HTTPException(409, "A collection is already running")
    try:
        if time.monotonic() - last_refresh.get(city, -1000) < 60:
            raise HTTPException(429, "Wait a minute before fetching this city again")
        last_refresh[city] = time.monotonic()
        path = STORE / f"{city}-osm.json"
        result = archive(collect(city, read(path) if path.exists() else None), STORE)
        return {"status": result.get("status", "collected"), "source_updated": result["source_updated"]}
    except (requests.RequestException, ValueError, KeyError, TypeError) as exc:
        raise HTTPException(
            503, "No usable fresh observations. The previous snapshot remains available."
        ) from exc
    finally:
        refresh_lock.release()


@city_api.get("/api/{city}/base")
def base(city: str):
    location(city)
    return FileResponse(MAPS / f"{city}-day.webp")


@city_api.get("/api/{city}/network")
def network(city: str):
    data = snapshot(city)
    meta = json.loads((MAPS / "india.json").read_text())[city]
    path = STORE / f"{city}-osm.json"
    try:
        layer = read(path)
    except (OSError, ValueError):
        # The optional control overlay must never block the bus network.
        layer = None
    # Distances on saved links only refer to the exact layer used at collection.
    matched = bool(isinstance(layer, dict) and layer.get("city") == city and digest(layer) == data.get("map_sha256"))
    controls = layer["nodes"] if matched else []
    return Response(
        json.dumps(
            dict(data, controls=controls, center=meta["center"], places=meta["places"]),
            separators=(",", ":"),
            allow_nan=False,
        ),
        media_type="application/json",
        headers={"Cache-Control": "private, no-cache"},
    )


def during(rows, request):
    for row in rows:
        if not row.get("free"):
            continue
        if request.period == "observed":
            yield row
            continue
        speed = row["profile"][request.hour] if request.period == "typical" else row.get("next_hour_kmh")
        if speed:
            yield dict(row, speed=speed, **metrics(speed, row["free"], None, row["length_m"]))


def example(city, rows, scenario):
    """Choose a real connected pair for the initial view. Never substitute a user's endpoints."""
    initial = {
        "bengaluru": ("vyx0Kq0v", "kgiT8ksV"),
        "delhi": ("1389", "1439"),
        "mumbai": ("BEST_11043", "BEST_06044"),
        "hyderabad": ("lwL1zY20", "WQ4ePWfA"),
        "chennai": ("1603144baf", "15a3ac5ded"),
    }
    preferred = [initial[city]] if city in initial else []
    ends = [r["id"].split(":", 1)[1].split("|") for r in rows]
    if not ends:
        raise ValueError("No links available in this period")
    rng = random.Random(42)
    preferred.extend((rng.choice(ends)[0], rng.choice(ends)[1]) for _ in range(18))
    best, score = None, 0
    for a, b in preferred:
        try:
            result = compare(rows, a, b, scenario)
        except ValueError:
            continue
        if 3000 < result["time"]["metres"] < 16500:
            variety = len({tuple(p["links"]) for p in result.values()})
            if variety > score:
                best, score = (a, b, result), variety
            if variety == 3:
                return best
    if best:
        return best
    a, b = ends[0]
    return a, b, compare(rows, a, b, scenario)


@city_api.post("/api/{city}/plan")
def plan(city: str, request: Plan):
    data = snapshot(city)
    if request.stamp is not None and request.stamp != data["source_updated"]:
        raise HTTPException(409, "New observations available. Reload the map.")
    rows = list(during(data["rows"], request))
    scenario = Petrol(price_inr=request.price, stops_per_km=request.stops, idle_share=request.idle)
    a, b = request.origin, request.destination
    try:
        if not a and not b:
            a, b, paths = example(city, rows, scenario)
        else:
            paths = compare(rows, a, b, scenario)
    except ValueError as exc:
        raise HTTPException(
            422, "No connected path for these stops and this period. Try a nearby stop."
        ) from exc
    lookup = {r["id"]: r for r in data["rows"]}
    costs = {r["id"]: r for r in rows}
    for path in paths.values():
        links = [lookup[key] for key in path["links"]]
        path["delay"] = sum(costs[key]["delay_s"] for key in path["links"])
        path["observed_seconds"] = sum(r["seconds"] for r in links)
        path["forecast_seconds"] = (
            sum(r["length_m"] * 3.6 / r["next_hour_kmh"] for r in links)
            if all(r.get("next_hour_kmh") for r in links) else None
        )
        path["loss"] = 100 * path["delay"] / path["seconds"]
        for kind in ("signal", "bump"):
            path[kind] = len({node[0] for r in links for node in r[kind] or []})
        path["covered"] = sum(r["signal"] is not None for r in links)
        path["profile"] = [
            sum(r["length_m"] * 3.6 / r["profile"][h] for r in links)
            if all(r["profile"][h] for r in links)
            else None
            for h in range(24)
        ]
    return dict(
        origin=a,
        destination=b,
        paths=paths,
        coordination=corridor_split(paths, costs),
        assumptions=vars(scenario),
        as_of=data["ist"],
        period=request.period,
        scope="bus corridor scenario",
    )


def create_app(dist: Path | None = None) -> FastAPI:
    """The planner API and the Route lab's allocator. The pages are the Koa server's (nito-zenin/server), which proxies /api here;
    pass `dist` only to serve a static folder from this process as well."""
    app = FastAPI(title="Nito Zenin • local traffic", docs_url=None, redoc_url=None)
    app.include_router(router)
    app.include_router(city_api)
    app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=3)
    if dist is not None:
        app.mount("/", StaticFiles(directory=dist, html=True, check_dir=False), name="app")
    return app


app = create_app()
