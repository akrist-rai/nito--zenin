"""Optional private snapshot API. Independent of the ONNX forecast artifact."""

import json
import os
import secrets
import time
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from india.corridors import Petrol, compare


class Scenario(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    origin: str = Field(min_length=1, max_length=128)
    destination: str = Field(min_length=1, max_length=128)
    price_inr: float = Field(default=100, gt=0, le=1000)
    stops_per_km: float = Field(default=1, ge=0, le=30)
    idle_share: float = Field(default=0.5, ge=0, le=1)
    mass_kg: float = Field(default=1200, gt=0, le=10000)
    efficiency: float = Field(default=0.23, gt=0.01, le=1)


def routes(root):
    def authorize(request: Request):
        key = os.getenv("API_KEY")
        if key and not secrets.compare_digest(request.headers.get("X-API-Key", ""), key):
            raise HTTPException(401, "A valid API key is required")

    router = APIRouter(prefix="/v1/india", tags=["India"], dependencies=[Depends(authorize)])

    def load(city, file):
        if not city.isascii() or not city.isalpha():
            raise HTTPException(404, "Unknown city")
        try:
            return json.loads((Path(root) / city / file).read_text())
        except FileNotFoundError as exc:
            raise HTTPException(404, "No collected snapshot for this city") from exc

    @router.get("/{city}/summary")
    def summary(city: str):
        result = load(city, "summary.json")
        stamp = result.get("source_updated") or load(city, "snapshot.json")["source_updated"]
        return dict(result, age_seconds=int(time.time()) - stamp)

    @router.post("/{city}/corridors")
    def corridors(city: str, request: Scenario):
        data = load(city, "snapshot.json")
        if not -120 <= time.time() - data["source_updated"] <= 1800:
            raise HTTPException(503, "Refresh the stale snapshot before comparing corridors")
        scenario = Petrol(**request.model_dump(exclude={"origin", "destination"}))
        try:
            paths = compare(data["rows"], request.origin, request.destination, scenario)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        return dict(
            as_of=data["ist"],
            assumptions=vars(scenario),
            costs=paths,
            scope="Bus corridors only. No road legality, car ETA or fuel savings guarantee.",
        )

    return router
