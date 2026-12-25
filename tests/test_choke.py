"""Tests of the choke point simulator, the controllers and the fallback. They need output/choke (python -m choke.plans, then choke.fit)."""

from pathlib import Path

import numpy as np
import pytest

pytestmark = pytest.mark.skipif(not Path("output/choke/worlds.npz").exists(), reason="choke point data not built")
if Path("output/choke/worlds.npz").exists():
    from choke import chennai, exam, fit, links, sim

    SPECS, WORLDS = fit.load()
    INDEX = {s["name"]: i for i, s in enumerate(SPECS)}
    CALM = dict(day_sd=0.0, slot_sd=0.0, incident=0.0, sensor_sd=0.0, turn_from=1e9)


def net_of(name, world=0):
    i = INDEX[name]
    demand, pattern = WORLDS[i, world]
    return sim.junction(SPECS[i], demand, pattern, fit.stored(SPECS[i], demand, pattern, 230))


def simple(load, greens=(44, 44), lanes=2):
    """Two roads, two phases, the same traffic all day."""
    s = dict(key="x", name="x", plan=[list(greens)] * 17, crossing=[], lanes={0: lanes, 1: lanes}, streams=[dict(approach=a, kind="all", phases=[a]) for a in (0, 1)])
    rate = np.array([load * sim.flow(s, st) * (g - sim.LOST) / sum(greens) for st, g in zip(s["streams"], greens)])
    return sim.junction(s, np.tile(rate, (17, 1))), rate, sim.flow(s, s["streams"][0])


@pytest.mark.parametrize("load", [0.4, 0.7, 0.9])
def test_waiting_matches_websters_formula(load):
    net, rate, flow = simple(load)
    s = sim.summary(sim.run(net, sim.option(sim.POLICE, **CALM), range(40)))
    c, share, q = 88.0, 40 / 88, rate[0]
    theory = c * (1 - share) ** 2 / (2 * (1 - load * share)) + load**2 / (2 * q * (1 - load)) - 0.65 * (c / q**2) ** (1 / 3) * load ** (2 + 5 * share)
    assert np.nanmean(s["delay"][:, 0, 0]) == pytest.approx(theory, rel=0.10)


def test_no_car_is_lost_or_invented():
    net = net_of("Kadubeesanahalli")
    for name, o in exam.CONTROLS.items():
        opt = sim.option(**o)
        out, came = sim.run(net, opt, [5], counts=True)
        _, film = sim.run(net, opt, [5], trace=True)
        left = sum(film[-1, 0, a] * net.lanes[a] / sim.SPACE for a in range(net.approaches))
        assert came.sum() * 3600 == pytest.approx(out[0, 0, 3] + left, rel=1e-4), name


def test_every_controller_meets_the_same_cars():
    net = net_of("Mekhri Circle")
    seen = [sim.run(net, sim.option(**o, turn_from=1e9), [3, 4], counts=True)[1] for o in exam.CONTROLS.values()]
    assert all(np.array_equal(seen[0], x) for x in seen)


def test_same_seed_same_day():
    net, o = net_of("Silk Board"), sim.option(**exam.OURS)
    assert np.array_equal(sim.run(net, o, [1, 2]), sim.run(net, o, [1, 2]))


@pytest.mark.parametrize("failure", range(7))
def test_nobody_waits_for_ever(failure):
    for name in ("Kundalahalli Gate", "Nagavara", "Silk Board", "Veerannapalya"):
        for a in (0, 1):
            red = sim.summary(sim.run(net_of(name), sim.option(**exam.OURS, failure=failure, fail_approach=a), range(5)))["longest_red"].max()
            assert red <= 240, (name, a)


def test_pedestrians_cross_in_every_round_and_the_order_never_changes():
    net, spec = net_of("Hope Farm"), SPECS[INDEX["Hope Farm"]]
    phase = np.floor(sim.run(net, sim.option(**exam.OURS), [2], trace=True)[1][:, 0, -1]).astype(int)
    order = phase[np.flatnonzero(np.diff(phase, prepend=-1))]
    assert spec["crossing"] == [4] and np.array_equal(order % 5, (np.arange(len(order)) + order[0]) % 5)
    start = np.flatnonzero(np.diff(phase, prepend=-1))
    crossing = np.flatnonzero(order[:-1] == 4)
    published = [spec["plan"][min(start[c] // 3600, 16)][4] for c in crossing]      # the police shorten it to 7 s late in the evening
    assert np.array_equal(np.diff(start)[crossing], published)


def test_greens_are_never_too_short():
    phase = np.floor(sim.run(net_of("Nagavara"), sim.option(**exam.OURS), [2], trace=True)[1][:, 0, -1])
    assert np.diff(np.flatnonzero(np.diff(phase, prepend=-1))).min() >= 10


def test_overlapping_greens_are_cleared():
    """Nagavara once did three times worse than an actuated signal, because no phase felt responsible for the overlap."""
    net = net_of("Nagavara")
    ours, other = (sim.summary(sim.run(net, sim.option(**exam.CONTROLS[n]), range(20)))["jam"].mean() for n in ("Choke Guard", "Actuated"))
    assert ours < other + 6


def test_a_dark_camera_is_noticed_and_the_fallback_helps():
    for name in ("Hope Farm", "Naganathapura", "Silk Board"):
        i = INDEX[name]
        broken = dict(failure=sim.DARK, fail_approach=exam.busiest(SPECS[i], WORLDS[i, 0][0]))
        safe, naked = (sim.summary(sim.run(net_of(name), sim.option(**o, **broken), range(10))) for o in (exam.OURS, exam.NAKED))
        assert safe["fallback_min"].mean() > 600                   # of the 720 minutes it is broken
        assert safe["jam"].mean() < naked["jam"].mean() - 20


def test_healthy_cameras_are_trusted():
    minutes = [sim.summary(sim.run(net_of(s["name"]), sim.option(**exam.OURS), range(5)))["fallback_min"].mean() for s in SPECS]
    assert np.mean(minutes) < 10


def test_a_full_road_is_never_overfilled():
    for (first, second), gates in links.PAIRS.items():
        net, far = links.join(SPECS, WORLDS, first, second, *gates, 0, 230)
        _, film = sim.run(net, sim.option(**exam.OURS), [1], trace=True)
        assert film[:, 1, gates[0]].max() <= far * 1.35            # cars from side streets may still squeeze in
    assert 400 < far < 1500


def test_stored_plan_keeps_cycle_and_crossing():
    for spec, i in ((s, INDEX[s["name"]]) for s in SPECS):
        plan = fit.webster(spec, WORLDS[i, 0][1], 230)
        police = np.array(spec["plan"], dtype=float)
        assert np.array_equal(plan[:, spec["crossing"]], police[:, spec["crossing"]]) and ((plan > 0) == (police > 0)).all()
        assert plan.sum(1).max() <= 231 and plan[plan > 0].min() >= min(5, police[police > 0].min())


def test_the_fit_reproduces_the_police_record():
    miss = []
    for (i, w), (demand, _) in WORLDS.items():
        found = sim.jam(sim.run(sim.junction(SPECS[i], demand), sim.option(sim.POLICE), fit.FIT_DAYS))[:, 0].mean(0)
        miss.append(np.abs(100 * found - SPECS[i]["jam"]).mean())
    assert np.mean(miss) < 1.5


def test_chennai_numbers_follow_the_paper():
    assert chennai.balance(chennai.SITES["Panagal Park"]) == pytest.approx((1.76, 1.213), abs=0.01)
    spec, demand, _ = chennai.spec("Panagal Park")
    green = (np.array(spec["plan"][0]) - sim.LOST) / 120
    assert demand.max(0) / [sim.flow(spec, s) for s in spec["streams"]] / green == pytest.approx([1.76, 1.225, 0.72, 1.33], rel=0.01)


def test_practice_and_exam_never_meet():
    assert not set(exam.days("practice", 30, 7, 38)) & {d for i in range(39) for b in range(8) for d in exam.days("exam", 30, b, i)}
    roles = [s["role"] for s in SPECS]
    assert roles.count("exam") == 25 and roles.count("practice") == 13


def test_the_exam_runs_only_once(tmp_path, monkeypatch):
    monkeypatch.setattr(exam, "OUT", tmp_path)
    (tmp_path / "exam.json").write_text("{}")
    source = Path(exam.__file__).read_text()
    assert source.index('if (OUT / "exam.json").exists():\n            raise SystemExit("The exam has been taken once') < source.index('result = everything("exam")')


def test_an_interval_knows_when_there_is_no_difference():
    low, high = exam.interval(np.random.default_rng(1).normal(0, 1, 25))[1:]
    assert low < 0 < high
