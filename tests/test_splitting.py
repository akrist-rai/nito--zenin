import pytest

from controllers.splitting import (
    assign_riders,
    damp,
    floor_shares,
    herding_index,
    shares_from_counts,
)


def test_shares_from_counts_normalises():
    assert shares_from_counts({"a": 3, "b": 1}) == {"a": 0.75, "b": 0.25}
    with pytest.raises(ValueError):
        shares_from_counts({"a": 0, "b": 0})


def test_floor_shares_enforces_minimum_and_sums_to_one():
    out = floor_shares({"a": 1.0, "b": 0.0}, 0.05)
    assert out["a"] == pytest.approx(0.95)
    assert out["b"] == pytest.approx(0.05)
    assert sum(out.values()) == pytest.approx(1.0)


def test_floor_shares_rejects_impossible_floor():
    with pytest.raises(ValueError):
        floor_shares({"a": 0.5, "b": 0.3, "c": 0.2}, 0.4)


def test_damp_is_a_convex_step():
    out = damp({"a": 1.0, "b": 0.0}, {"a": 0.0, "b": 1.0}, 0.25)
    assert out["a"] == pytest.approx(0.75)
    assert out["b"] == pytest.approx(0.25)
    for lam in (0, -0.1, 1.5):
        with pytest.raises(ValueError):
            damp({"a": 1.0, "b": 0.0}, {"a": 0.0, "b": 1.0}, lam)
    with pytest.raises(ValueError):
        damp({"a": 1.0}, {"b": 1.0}, 0.5)


def test_assign_riders_is_deterministic_and_order_independent():
    shares = {"a": 0.5, "b": 0.3, "c": 0.2}
    riders = [f"r{i}" for i in range(200)]
    first = assign_riders(shares, riders, seed=7)
    assert assign_riders(shares, riders, seed=7) == first
    shuffled = list(reversed(riders))
    again = assign_riders(shares, shuffled, seed=7)
    assert all(again[r] == first[r] for r in riders)
    other = assign_riders(shares, riders, seed=8)
    assert any(other[r][0] != first[r][0] for r in riders)


def test_assign_riders_logs_propensity_and_matches_shares():
    shares = {"a": 0.7, "b": 0.3}
    riders = [f"r{i}" for i in range(4000)]
    out = assign_riders(shares, riders, seed=1)
    assert all(p == shares[route] for route, p in out.values())
    on_a = sum(route == "a" for route, _ in out.values()) / len(riders)
    assert abs(on_a - 0.7) < 0.03


def test_herding_index_separates_argmax_from_sampling():
    assert herding_index([1.0, 0.0] * 50, 100) > 5
    shares = {"a": 0.5, "b": 0.5}
    series = []
    for window in range(200):
        riders = [f"w{window}-r{i}" for i in range(100)]
        out = assign_riders(shares, riders, seed=window)
        series.append(sum(r == "a" for r, _ in out.values()) / 100)
    assert 0.7 < herding_index(series, 100) < 1.4
    assert herding_index([0.0] * 10, 100) == 0.0
    assert herding_index([1.0] * 10, 100) == 0.0


def test_rounding_fallback_never_picks_a_zero_share_route(monkeypatch):
    # Total is 1 - 5e-10 (inside the 1e-9 tolerance) and the sorted-last route has
    # share 0. A draw above the cumulative sum must not land on that route.
    from types import SimpleNamespace

    from controllers import splitting

    class AboveTotal:
        def __init__(self, _seed):
            pass

        def random(self):
            return 1 - 1e-10

    monkeypatch.setattr(splitting, "random", SimpleNamespace(Random=AboveTotal))
    shares = {"a": 0.5, "b": 0.5 - 5e-10, "c": 0.0}
    out = assign_riders(shares, ["r1", "r2"], seed=3)
    for route, propensity in out.values():
        assert shares[route] > 0
        assert propensity > 0
