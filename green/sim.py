"""Python side of green/engine.c. Same shape as choke/sim.py, with a harder world as the default."""

import ctypes as c
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np

from choke import sim as old
from choke.sim import CHECKS, DAY, HEAD, HOURS, LOST, MA, MS, Junction, flow, jam, junction, lane_count  # noqa: F401

HERE = Path(__file__).parent
WIDTH = old.WIDTH + 4
POLICE, RETIMED, ACTUATED, DELAY, PRESSURE, GUARD, PILOT, LEARN = range(8)
FINE, DARK, STUCK, ALL_DARK, CRASH, UNDERCOUNT, FESTIVAL, NO_LINK = range(8)


class Option(c.Structure):
    _fields_ = [(n, c.c_int32) for n in ("control", "failure", "fail_from", "fail_to", "fail_approach", "use_pattern", "use_live", "use_links", "use_fallback")] + [
        (n, c.c_double) for n in ("p1", "p2", "p3", "day_sd", "slot_sd", "incident", "trim", "sensor_sd", "flow_sd", "rain", "pocket", "second_eye", "ambulances", "priority", "ask", "ask_level", "ask_hold", "red_max")] + [("cap_all", c.c_int32), ("spare", c.c_int32)] + [
        ("w", c.c_double * 200), ("turn_from", c.c_double), ("turn_over", c.c_double)]


def library():
    source = HERE / "engine.c"
    target = Path("output/green") / f"engine-{hashlib.sha256(source.read_bytes()).hexdigest()[:10]}.so"
    if not target.exists():
        target.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["gcc", "-O3", "-march=native", "-ffast-math", "-Wall", "-Wextra", "-fPIC", "-shared", "-o", str(target), str(source), "-lm"], check=True)
    lib = c.CDLL(str(target.resolve()))
    lib.run_day.argtypes = [c.c_void_p, c.c_int, c.POINTER(Option), c.c_uint64, c.c_void_p, c.c_void_p, c.c_void_p]
    lib.run_days.argtypes = [c.c_void_p, c.c_int, c.POINTER(Option), c.c_void_p, c.c_int, c.c_void_p, c.c_void_p]
    lib.open_junction.argtypes = [c.c_void_p] * 3 + [c.c_int]
    lib.tick.argtypes, lib.tick.restype = [c.c_void_p, c.c_void_p, c.c_void_p, c.c_int, c.c_void_p, c.c_void_p, c.c_void_p, c.c_void_p], c.c_int
    assert lib.out_width() == WIDTH and lib.junction_bytes() == c.sizeof(Junction)
    return lib


LIB = library()
# Assumed: how much a road's strength differs from the handbook (10%), one rainy day in five (15% weaker), a 60 m turning pocket.
TRAFFIC = dict(day_sd=0.08, slot_sd=0.12, incident=0.1, sensor_sd=0.10, turn_from=200.0, turn_over=600.0, flow_sd=0.10, rain=0.2, pocket=60.0)
PILOT_W = (300.0, 235.0, 25.0, 0.10, 0.10)


def option(control, p1=0.0, p2=0.0, p3=0.0, w=None, **kw):
    base = dict(control=control, p1=p1, p2=p2, p3=p3, use_pattern=1, use_live=1, use_links=1, use_fallback=1, fail_from=2 * 3600, fail_to=14 * 3600, red_max=230.0, ask_level=0.9, ask_hold=1800.0, cap_all=1, **TRAFFIC)
    o = Option(**{**base, **kw})
    w = PILOT_W if w is None and control == PILOT else () if w is None else w
    for i, x in enumerate(w):
        o.w[i] = x
    return o


def run(net, opt, seeds, trace=False, counts=False):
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


def summary(out):
    s = old.summary(out[..., :old.WIDTH])
    s["ambulance_s"] = np.divide(out[..., -3], out[..., -2], out=np.full(out.shape[:-1], np.nan), where=out[..., -2] > 0)
    s["asked"] = 100 * out[..., 5] / (out[..., 3] + s["turned_away"])        # share of the day's cars that agreed to leave later
    s["asked_wait_min"] = np.divide(out[..., -4], out[..., 5], out=np.full(out.shape[:-1], np.nan), where=out[..., 5] > 0) / 60
    s["jammed_roads"] = 100 * out[..., -1] / CHECKS
    return s
