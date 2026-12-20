"""Local what-if endpoints. No rider identifiers, trip storage or dispatch."""

from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from controllers.coordination import Batch, Link, allocate, network_seconds
from controllers.replay import replay

router = APIRouter(prefix="/api/coordination")
Key = Annotated[str, Field(min_length=1, max_length=100)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, strict=True)


class Road(Input):
    seconds: float = Field(gt=0, le=86400)
    capacity: float = Field(ge=1, le=100000)
    background: int = Field(default=0, ge=0, le=100000)
    residual: float = Field(default=0, ge=0, le=100000)


class Cohort(Input):
    trips: int = Field(ge=1, le=1000)
    routes: dict[Key, Annotated[list[Key], Field(min_length=1, max_length=100)]] = (
        Field(min_length=1, max_length=8)
    )


class Scenario(Input):
    links: dict[Key, Road] = Field(min_length=1, max_length=1000)
    batches: list[Cohort] = Field(min_length=1, max_length=50)
    detour: float = Field(default=0.20, ge=0, le=1)


@router.post("/allocate")
def coordinate(request: Scenario):
    if sum(b.trips for b in request.batches) > 1000:
        raise HTTPException(422, "At most 1000 trips per departure window")
    links = {name: Link(**road.model_dump()) for name, road in request.links.items()}
    batches = [
        Batch(b.trips, {k: tuple(p) for k, p in b.routes.items()})
        for b in request.batches
    ]
    try:
        result = allocate(links, batches, detour=request.detour)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return dict(
        scope="simulation",
        **result,
        network_seconds=network_seconds(links, result["loads"]),
    )


@router.get("/replay")
def simulate(
    demand: Annotated[int, Query(ge=0, le=120)] = 36,
    event: Literal["delay", "shift", "none"] = "delay",
    seed: Annotated[int, Query(ge=0, le=9999)] = 7,
):
    return replay(seed, demand, event)


def corridor_split(paths, costs, trips=36, capacity=24):
    # The snapshot already includes typical background pressure. Stress-test
    # additional demand only. A shared bus link gets one hypothetical budget.
    routes = {}
    for name, path in paths.items():
        route = tuple(path["links"])
        if route not in routes.values():
            routes[name] = route
    links = {
        key: Link(costs[key]["seconds"], capacity)
        for path in routes.values()
        for key in path
    }
    plan = allocate(links, [Batch(trips, routes)])
    return {
        "scope": "hypothetical additional trips",
        "trips": trips,
        "capacity": capacity,
        "counts": plan["counts"],
        "overflow_trips": plan["overflow_trips"],
        "fastest_minutes": network_seconds(links, dict.fromkeys(routes["time"], trips))
        / 60,
        "coordinated_minutes": network_seconds(links, plan["loads"]) / 60,
    }
