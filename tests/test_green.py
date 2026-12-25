"""The second signal lab: green/. Needs the private junction data, so it is skipped where that is missing."""

from pathlib import Path

import numpy as np
import pytest

if not Path("output/green/worlds.npz").exists():
    pytest.skip("the junction data is private", allow_module_level=True)

from green import places, sim, tailor

W = tuple(np.load("output/green/final.npz")["w"])
LEARN = dict(control=sim.LEARN, w=W)
NETS = [net for *_, net in places.load("train")[::45]]


def day(net, seeds=(1, 2), **kw):
    return sim.summary(sim.run(net, sim.option(**kw), seeds)[:, 0])


@pytest.mark.parametrize("net", NETS)
def test_nobody_waits_longer_than_the_red_limit(net):
    for kw in (LEARN, dict(LEARN, failure=sim.ALL_DARK), dict(LEARN, failure=sim.STUCK), dict(LEARN, failure=sim.CRASH)):
        assert day(net, **kw)["longest_red"].max() <= 240


@pytest.mark.parametrize("net", NETS)
def test_the_order_never_changes_and_people_on_foot_always_get_their_turn(net):
    _, film = sim.run(net, sim.option(**LEARN), [3], trace=True)
    phase = film[:, 0, -1].astype(int)
    turns = phase[np.flatnonzero(np.diff(phase, prepend=-1))]
    for now, then in zip(turns, turns[1:]):
        between = [(now + i) % net.phases for i in range(1, (then - now) % net.phases)]
        assert all(min(net.police[h][p] for h in range(17)) <= 0 for p in between)


def test_every_controller_meets_the_same_arrivals():
    easy = dict(turn_from=1e9)
    came = [sim.run(NETS[0], sim.option(**kw, **easy), [5], counts=True)[1] for kw in (LEARN, dict(control=sim.POLICE))]
    assert np.allclose(*came)


def test_asked_drivers_come_back_the_same_day():
    easy = dict(turn_from=1e9, rain=0.0)
    total = [sim.run(NETS[1], sim.option(**LEARN, **easy, ask=a, ask_level=0.6), range(40), counts=True)[1].sum() for a in (0.0, 0.1)]
    assert total[1] == pytest.approx(total[0], rel=0.01)


def test_an_ambulance_gets_through_sooner():
    waits = [np.nanmean([np.nanmean(day(n, range(8), **LEARN, ambulances=2.0, priority=p)["ambulance_s"]) for n in NETS]) for p in (0.0, 1.0)]
    assert waits[1] < 0.5 * waits[0]


def test_a_new_phase_order_is_the_same_junction():
    net = NETS[0]
    turned = tailor.reorder(net, tuple(range(1, net.phases)) + (0,))
    for k in range(net.streams):
        assert sum(turned.police[4][p] for p in range(net.phases) if turned.serves[k] >> p & 1) == sum(net.police[4][p] for p in range(net.phases) if net.serves[k] >> p & 1)


def test_the_digital_copy_knows_only_what_cameras_counted():
    copy = tailor.twin(NETS[0])
    assert np.array_equal(np.ctypeslib.as_array(copy.demand), np.ctypeslib.as_array(NETS[0].pattern))


def test_training_never_sees_the_exam():
    role = {r: {s["key"] for _, _, s, _ in places.load(r)} for r in ("old", "train", "exam")}
    assert not role["train"] & role["exam"] and not role["old"] & (role["train"] | role["exam"])
    assert "exam" not in Path("green/evolve.py").read_text()


def test_the_bridge_for_other_simulators_runs_the_same_lights():
    import ctypes as c
    net, opt, state = NETS[0], sim.option(control=sim.POLICE), c.create_string_buffer(sim.LIB.state_bytes())
    zero, out, noise = np.zeros(10), np.zeros(sim.WIDTH), c.c_uint64(1)
    sim.LIB.open_junction(c.byref(net), c.byref(opt), state, 36000)
    seen = [sim.LIB.tick(c.byref(net), c.byref(opt), state, t, zero.ctypes.data, zero.ctypes.data, c.byref(noise), out.ctypes.data) // 2 for t in range(36000, 36000 + 400)]
    first = next(p for p in range(net.phases) if net.police[0][p] > 0)
    assert seen[0] == first and abs(seen.index(next(x for x in seen if x != first)) - net.police[10][first]) <= 1
