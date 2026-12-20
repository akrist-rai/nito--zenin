import pytest

from controllers.coordination import Batch, Link, allocate, network_seconds
from controllers.patterns import ShareMonitor, learn_wait
from controllers.replay import END, START, STEPS, replay


def test_shared_junction_and_unavoidable_overload():
    links = {"J": Link(10, 6, background=2), "Y": Link(12, 5), "Z": Link(12, 5)}
    batches = [
        Batch(6, {"A": ("J",), "B": ("Y",)}),
        Batch(6, {"C": ("J",), "D": ("Z",)}),
    ]
    result = allocate(links, batches)
    counts = result["counts"]
    assert counts["A"] + counts["C"] == result["loads"]["J"] <= 4
    assert counts["A"] + counts["B"] == counts["C"] + counts["D"] == 6
    assert result["overflow_trips"] == 0
    assert network_seconds(links, result["loads"]) < network_seconds(links, {"J": 12})
    stuck = allocate(links, [Batch(10, {"A": ("J",)})])
    assert stuck["counts"] == {"A": 10}
    assert stuck["overflow_trips"] == 6


def test_detour_constraint_and_marginal_externality():
    roads = {"X": Link(10, 10, background=8), "Y": Link(14, 10)}
    group = Batch(1, {"one": ("X",), "two": ("Y",)})
    assert allocate(roads, [group], detour=0)["counts"]["one"] == 1
    assert allocate(roads, [group])["counts"]["two"] == 1
    assert roads["X"].marginal(0) == pytest.approx(
        network_seconds(roads, {"X": 1}) - network_seconds(roads, {})
    )
    with pytest.raises(ValueError):
        allocate(roads, [group, group])


def test_wait_learner_falls_back_and_recovers_different_cycle():
    times = list(range(1200))
    flat = learn_wait(times, [4] * len(times))
    assert flat.period_s is None and flat.predict(1457) == 4
    profile = learn_wait(times, [max(0, 45 - t % 95) for t in times])
    assert profile.period_s == 95
    assert profile.predict(1900) > 39 and profile.predict(1960) == 0
    with pytest.raises(ValueError):
        learn_wait(times[::-1], times)


def test_monitor_ignores_sparse_data_and_waits_for_recovery():
    monitor = ShareMonitor()
    for _ in range(6):
        assert not monitor.observe(20, 50)
    assert not monitor.observe(8, 20)  # lower overall volume, same share
    assert not monitor.observe(0, 40)
    assert monitor.observe(0, 3) is None
    assert not monitor.observe(0, 40)
    assert monitor.observe(0, 40)
    assert [monitor.observe(20, 50) for _ in range(3)] == [True, True, False]


def test_paired_replay_conserves_flow_and_uses_only_available_evidence():
    delay = replay()
    shift = replay(event="shift")
    normal = replay(event="none")
    assert delay["detection_s"] == shift["detection_s"] == 60
    assert delay["false_alert_windows"] == 0
    assert not delay["windows"][END + 2]["alert"]
    assert normal["policies"]["periodic"] == normal["policies"]["coordinated"]
    assert delay["model"]["replay_mae_s"] < delay["model"]["typical_mae_s"]
    for name, p in delay["policies"].items():
        assert sum(p["counts"].values()) == STEPS * delay["demand"]
        for i, window in enumerate(p["history"]):
            assert sum(window["counts"].values()) == delay["demand"]
            if i < START + 4:  # delay and harmless shift have identical observations
                assert (
                    window["counts"] == shift["policies"][name]["history"][i]["counts"]
                )
    full = delay["policies"]["coordinated"]
    assert full["minutes"] < delay["policies"]["fastest"]["minutes"]
    assert full["peak"] < delay["policies"]["fastest"]["peak"]
    assert (
        full["history"][: START + 1]
        == delay["policies"]["periodic"]["history"][: START + 1]
    )


def test_saturation_and_no_participants():
    busy = replay(demand=120)["policies"]["coordinated"]
    assert busy["overflow_trips"] > 0
    assert sum(busy["counts"].values()) == 120 * STEPS
    empty = replay(demand=0)["policies"]
    assert empty["coordinated"]["minutes"] == empty["fastest"]["minutes"]
