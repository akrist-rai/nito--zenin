import pytest

from experiments.logit_sensitivity import sweep


def test_sweep_is_deterministic_and_complete():
    args = ((10.0, 60.0), range(100, 103), ("delay", "none"))
    first = sweep(*args)
    assert set(first) == {10.0, 60.0}
    for by_event in first.values():
        assert set(by_event) == {"delay", "none"}
        for est, low, high in by_event.values():
            assert low <= est <= high
    assert first == sweep(*args)


def test_theta_30_matches_phase_0_2_number():
    est, low, high = sweep((30.0,), range(100, 140), ("delay",))[30.0]["delay"]
    assert est == pytest.approx(0.18, abs=0.02)
    assert low <= est <= high


def test_logit_policy_is_sensitive_to_theta():
    out = sweep((5.0, 300.0), range(100, 105), ("delay",))
    assert out[5.0]["delay"][0] != out[300.0]["delay"][0]
