"""The documentation site quotes these replay numbers (nito-zenin/content/*.md and nito-zenin/web/lab.html).
If the replay or its baselines change, these fail and the pages must be updated with them."""

import pytest

from controllers.replay import paired_saving, replay

SEEDS = range(100, 140)


@pytest.fixture(scope="module")
def runs():
    return {
        (event, demand): [replay(s, demand, event) for s in SEEDS]
        for event, demand in [("delay", 36), ("none", 36), ("shift", 36), ("delay", 90), ("delay", 120)]
    }


def wins(rs):
    return sum(r["policies"]["coordinated"]["minutes"] < r["policies"]["logit"]["minutes"] for r in rs)


def test_default_demand_numbers_quoted_on_the_site(runs):
    delay = runs[("delay", 36)]
    assert paired_saving(delay, "fastest") == pytest.approx(9.09, abs=0.005)
    assert paired_saving(delay, "logit") == pytest.approx(0.18, abs=0.005)
    assert wins(delay) == 35
    assert paired_saving(runs[("none", 36)], "logit") == pytest.approx(0.84, abs=0.005)
    assert paired_saving(runs[("none", 36)], "fastest") == pytest.approx(8.36, abs=0.005)
    assert paired_saving(runs[("shift", 36)], "logit") == pytest.approx(1.38, abs=0.005)
    assert paired_saving(runs[("shift", 36)], "fastest") == pytest.approx(5.93, abs=0.005)
    assert wins(runs[("none", 36)]) == wins(runs[("shift", 36)]) == 40


def test_heavy_load_numbers_quoted_on_the_site(runs):
    assert paired_saving(runs[("delay", 90)], "logit") == pytest.approx(6.96, abs=0.005)
    assert paired_saving(runs[("delay", 120)], "logit") == pytest.approx(8.55, abs=0.005)


def test_splitting_alone_is_worse_than_softmax_riders_in_the_delay_scenario(runs):
    delay = runs[("delay", 36)]
    mean = lambda p: sum(r["policies"][p]["minutes"] for r in delay) / len(delay)  # noqa: E731
    assert mean("split") == pytest.approx(6301.57, abs=0.01)
    assert mean("logit") == pytest.approx(6266.73, abs=0.01)
    assert mean("split") > mean("logit")


# Saving of coordinated over softmax riders by assumed temperature (seconds):
# (delay saving %, delay runs better, no-event saving %, shift saving %).
# Quoted in findings.md, route-lab.md, evidence.md and nito-zenin/web/lab.html; matches
# research note 22-logit-sensitivity.md. The temperature has no real-data calibration.
TEMPERATURE_SWEEP = {
    5: (5.22, 40, 3.44, 2.49),
    10: (2.76, 40, 1.79, 1.32),
    30: (0.18, 35, 0.84, 1.38),
    60: (-0.05, 15, 0.87, 1.84),
    120: (0.06, 24, 1.04, 2.34),
    300: (0.16, 32, 1.13, 2.49),
}


def test_temperature_sweep_quoted_on_the_site():
    for theta, (delay, delay_wins, none, shift) in TEMPERATURE_SWEEP.items():
        rs = {
            e: [replay(s, 36, e, theta_s=float(theta)) for s in SEEDS]
            for e in ("delay", "none", "shift")
        }
        assert paired_saving(rs["delay"], "logit") == pytest.approx(delay, abs=0.005), theta
        assert wins(rs["delay"]) == delay_wins, theta
        assert paired_saving(rs["none"], "logit") == pytest.approx(none, abs=0.005), theta
        assert paired_saving(rs["shift"], "logit") == pytest.approx(shift, abs=0.005), theta
        assert wins(rs["none"]) == wins(rs["shift"]) == 40, theta


def test_replay_window_shown_in_the_essay():
    """The first essay shows window 13 (index 12) of replay(7, 36, 'delay'); every value is checked here."""
    r = replay(7, 36, "delay")
    w = r["windows"][12]
    assert (w["elapsed_s"], w["event"], w["incident_s"], w["share"], w["alert"]) == (390, True, 90, 0.0, False)
    assert round(w["reference"], 2) == 0.41
    counts = {p: dict(r["policies"][p]["history"][12]["counts"]) for p in ("fastest", "logit", "coordinated")}
    assert counts["fastest"] == {"B": 24, "D": 12}
    assert counts["logit"] == {"A": 8, "B": 13, "C": 3, "D": 7, "E": 5}
    assert counts["coordinated"] == {"A": 3, "B": 21, "C": 0, "D": 7, "E": 5}
    minutes = {p: round(r["policies"][p]["history"][12]["minutes"], 1) for p in counts}
    assert minutes == {"fastest": 214.4, "logit": 192.5, "coordinated": 204.9}
    assert {p: round(r["policies"][p]["minutes"]) for p in ("fastest", "logit", "coordinated")} == {
        "fastest": 6918, "logit": 6263, "coordinated": 6258}
    # in this window the softmax riders lost the least, which the essay says in words
    assert minutes["logit"] < minutes["coordinated"] < minutes["fastest"]


def test_share_strip_figure_is_a_real_draw_of_assign_riders():
    """src/diagrams/share-strip.svg and the essay show this draw: B A B B B A B A B B (7 of 10 on B)."""
    from controllers.splitting import assign_riders

    out = assign_riders({"A": 0.3, "B": 0.7}, [f"r{i}" for i in range(1, 11)], 7)
    assert "".join(route for route, _ in out.values()) == "BABBBABABB"
    assert {p for _, p in out.values()} == {0.3, 0.7}
