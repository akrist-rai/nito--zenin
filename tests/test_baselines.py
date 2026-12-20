import pytest

from controllers.baselines import logit_counts
from controllers.replay import POLICIES, replay


def test_counts_sum_to_trips_and_are_deterministic():
    times = {"A": 70.0, "B": 85.0, "C": 120.0}
    for trips in (1, 7, 36, 101):
        counts = logit_counts(trips, times)
        assert sum(counts.values()) == trips
        assert set(counts) == set(times)
        assert counts == logit_counts(trips, times)
    assert logit_counts(36, times)["A"] > logit_counts(36, times)["C"]


def test_equal_times_split_evenly():
    assert logit_counts(10, {"A": 70, "B": 70}) == {"A": 5, "B": 5}


def test_small_theta_approaches_all_to_fastest():
    assert logit_counts(10, {"A": 70, "B": 80, "C": 90}, theta_s=0.1) == {
        "A": 10,
        "B": 0,
        "C": 0,
    }


def test_zero_trips_and_single_route():
    assert logit_counts(0, {"A": 70, "B": 80}) == {"A": 0, "B": 0}
    assert logit_counts(9, {"A": 70}) == {"A": 9}


def test_nonpositive_theta_is_rejected():
    for theta in (0, -1.0):
        with pytest.raises(ValueError):
            logit_counts(5, {"A": 1, "B": 2}, theta_s=theta)


def test_logit_policy_conserves_flow():
    result = replay(seed=3, demand=36, event="delay")
    assert "logit" in POLICIES
    logit, fastest = result["policies"]["logit"], result["policies"]["fastest"]
    assert sum(logit["counts"].values()) == sum(fastest["counts"].values())
    assert all(sum(w["counts"].values()) == 36 for w in logit["history"])
    # Unlike fastest, riders spread over several routes within a cohort.
    assert len(logit["counts"]) > len(fastest["counts"])
    assert logit["overflow_trips"] is None


def test_paired_saving_is_percent_of_baseline_minutes():
    from controllers.replay import paired_saving

    def run(base, coord):
        return {"policies": {"fastest": {"minutes": base}, "coordinated": {"minutes": coord}}}

    assert paired_saving([run(100, 90), run(200, 200)], "fastest") == pytest.approx(5.0)
    assert paired_saving([run(100, 110)], "fastest") == pytest.approx(-10.0)
    assert paired_saving([], "fastest") == 0.0
    assert paired_saving([run(0, 0)], "fastest") == 0.0
