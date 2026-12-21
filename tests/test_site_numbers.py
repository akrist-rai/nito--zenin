"""The documentation site quotes these replay numbers (nito-zenin/content/*.md and web/lab.html).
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
