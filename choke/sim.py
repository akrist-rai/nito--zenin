"""Python side of the simulator in engine.c."""

import ctypes as c
import hashlib
import subprocess
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
MJ, MS, MA, MP, HOURS, DAY, CHECKS, HEAD = 3, 10, 5, 8, 17, 61200, 68, 10
WIDTH = HEAD + CHECKS + 2 * MA + 1
POLICE, RETIMED, ACTUATED, DELAY, PRESSURE, GUARD = range(6)
FINE, DARK, STUCK, ALL_DARK, CRASH, UNDERCOUNT, FESTIVAL, NO_LINK = range(8)
LOST, SPACE, LANE_S = 4.0, 6.5, 525 * 3.5 / 3600


class Junction(c.Structure):
    _fields_ = [(n, c.c_int32) for n in ("streams", "approaches", "phases", "crossing")] + [
        ("approach", c.c_int32 * MS), ("serves", c.c_int32 * MS), ("to_junction", c.c_int32 * MS), ("to_approach", c.c_int32 * MS),
        ("travel", c.c_int32 * MS), ("to_share", c.c_double * MS), ("flow", c.c_double * MS), ("lanes", c.c_double * MA),
        ("room_m", c.c_double * MA), ("police", c.c_double * MP * HOURS), ("retimed", c.c_double * MP * HOURS),
        ("demand", c.c_double * MS * HOURS), ("pattern", c.c_double * MS * HOURS)]


class Option(c.Structure):
    _fields_ = [(n, c.c_int32) for n in ("control", "failure", "fail_from", "fail_to", "fail_approach", "use_pattern", "use_live",
                                         "use_links", "use_fallback")] + [
        (n, c.c_double) for n in ("p1", "p2", "p3", "day_sd", "slot_sd", "incident", "trim", "sensor_sd", "turn_from", "turn_over")]


def library():
    source = HERE / "engine.c"
    target = Path("output/choke") / f"engine-{hashlib.sha256(source.read_bytes()).hexdigest()[:10]}.so"
    if not target.exists():
        target.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["gcc", "-O2", "-march=native", "-Wall", "-Wextra", "-fPIC", "-shared", "-o", str(target), str(source), "-lm"], check=True)
    lib = c.CDLL(str(target.resolve()))
    lib.run_day.argtypes = [c.c_void_p, c.c_int, c.POINTER(Option), c.c_uint64, c.c_void_p, c.c_void_p, c.c_void_p]
    lib.run_days.argtypes = [c.c_void_p, c.c_int, c.POINTER(Option), c.c_void_p, c.c_int, c.c_void_p, c.c_void_p]
    lib.one_decision.argtypes, lib.one_decision.restype = [c.POINTER(Junction), c.POINTER(Option), c.c_int], c.c_double
    assert lib.out_width() == WIDTH and lib.junction_bytes() == c.sizeof(Junction)
    return lib


LIB = library()

# How much traffic varies. The 15-minute spread follows the Raghuvanahalli count (15% within an hour); the others are assumed.
TRAFFIC = dict(day_sd=0.08, slot_sd=0.12, incident=0.1, sensor_sd=0.10, turn_from=200.0, turn_over=600.0)


def option(control, p1=0.0, p2=0.0, p3=0.0, **kw):
    base = dict(control=control, p1=p1, p2=p2, p3=p3, use_pattern=1, use_live=1, use_links=1, use_fallback=1, fail_from=2 * 3600, fail_to=14 * 3600, **TRAFFIC)
    return Option(**{**base, **kw})


def fill(target, rows):
    for i, row in enumerate(np.asarray(rows, dtype=float)):
        for j, v in enumerate(row):
            target[i][j] = v


def junction(spec, demand, pattern=None, retimed=None):
    """spec: a row of junctions.json. demand: arrivals from outside, PCU per second, (17 hours, streams)."""
    g = Junction(streams=len(spec["streams"]), approaches=len(spec["lanes"]), phases=len(spec["plan"][0]), crossing=sum(1 << p for p in spec["crossing"]))
    order = sorted({s["approach"] for s in spec["streams"]})
    for a, old in enumerate(order):
        g.lanes[a] = lane_count(spec, old)
        g.room_m[a] = 1e9
    for k, s in enumerate(spec["streams"]):
        g.approach[k], g.serves[k], g.flow[k] = order.index(s["approach"]), sum(1 << p for p in s["phases"]), flow(spec, s)
        g.to_junction[k] = g.to_approach[k] = -1
    fill(g.police, spec["plan"])
    fill(g.retimed, spec["plan"] if retimed is None else retimed)
    fill(g.demand, demand)
    fill(g.pattern, demand if pattern is None else pattern)
    return g


def lane_count(spec, approach):
    return spec["lanes"].get(str(approach), spec["lanes"].get(approach))


def flow(spec, stream):
    """PCU per second at green. A right turn with its own green has a third of the road, the rest goes ahead."""
    share = {"all": 1, "ahead": 2 / 3, "right": 1 / 3}[stream["kind"]]
    return LANE_S * lane_count(spec, stream["approach"]) * share


def run(net, opt, seeds, trace=False, counts=False):
    """One row for each day and junction. With trace=True: also queue metres for each approach and the phase, every second of the first day.
    With counts=True: also who joined each queue, PCU per second for each hour."""
    net = net if isinstance(net, (list, tuple)) else [net]
    array, seeds = (Junction * len(net))(*net), np.asarray(seeds, dtype=np.uint64)
    out = np.zeros((len(seeds), len(net), WIDTH))
    if trace:
        film = np.zeros((DAY, len(net), MA + 1), dtype=np.float32)
        LIB.run_day(array, len(net), c.byref(opt), int(seeds[0]), out.ctypes.data, film.ctypes.data, None)
        return out, film
    came = np.zeros((len(net), HOURS, MS)) if counts else None
    LIB.run_days(array, len(net), c.byref(opt), seeds.ctypes.data, len(seeds), out.ctypes.data, came.ctypes.data if counts else None)
    return (out, came / len(seeds) / 3600) if counts else out


def jam(out):
    """Share of checks with a jam, one value for each hour, averaged over days."""
    return (out[..., HEAD:HEAD + CHECKS] >= 250).reshape(*out.shape[:-1], HOURS, 4).mean(-1)


def summary(out):
    """The scores of each day and junction."""
    waits, cars = out[..., HEAD + CHECKS:HEAD + CHECKS + MA], out[..., HEAD + CHECKS + MA:HEAD + CHECKS + 2 * MA]
    return dict(
        jam=100 * out[..., 0] / CHECKS, queue_jammed=np.divide(out[..., 1], out[..., 0], out=np.full(out.shape[:-1], np.nan), where=out[..., 0] > 0),
        queue=out[..., HEAD:HEAD + CHECKS].mean(-1), waited_h=out[..., 2] / 3600, through=out[..., 3], longest_red=out[..., 4],
        blocked_min=out[..., 5] / 60, countdown_error=np.divide(out[..., 6], out[..., 7], out=np.zeros(out.shape[:-1]), where=out[..., 7] > 0),
        fallback_min=out[..., 9] / 60, delay=np.divide(waits, cars, out=np.full(waits.shape, np.nan), where=cars > 0), worst=out[..., 8], turned_away=out[..., -1])
