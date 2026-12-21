import numpy as np
import pytest

from experiments.metrics import (
    average_precision,
    block_bootstrap_ci,
    brier_skill,
    cost_threshold,
    ece_equal_mass,
    paired_diff_ci,
    regret_minutes,
)


def test_average_precision_known_values():
    y = np.array([1, 0, 1, 0])
    assert average_precision(np.array([0.9, 0.8, 0.7, 0.6]), y) == pytest.approx((1 / 1 + 2 / 3) / 2)
    assert average_precision(np.array([0.9, 0.8, 0.2, 0.1]), np.array([1, 1, 0, 0])) == pytest.approx(1.0)


def test_average_precision_ties_are_order_independent():
    # all scores equal: one threshold, precision = base rate, recall jumps 0 -> 1
    y = np.array([1, 0, 0, 1])
    s = np.full(4, 0.5)
    assert average_precision(s, y) == pytest.approx(0.5)
    perm = np.array([2, 0, 3, 1])
    assert average_precision(s[perm], y[perm]) == pytest.approx(0.5)


def test_average_precision_needs_a_positive():
    with pytest.raises(ValueError):
        average_precision(np.array([0.1, 0.2]), np.array([0, 0]))


def test_brier_skill_is_zero_for_base_rate_and_positive_for_better():
    y = np.array([1, 0, 0, 0, 1, 0, 0, 0, 0, 0])
    base = np.full(len(y), y.mean())
    assert brier_skill(base, y) == pytest.approx(0.0, abs=1e-12)
    assert brier_skill(y.astype(float), y) == pytest.approx(1.0)
    assert brier_skill(np.clip(y * 0.8 + 0.1, 0, 1), y) > 0.5


def test_brier_skill_undefined_without_both_classes():
    with pytest.raises(ValueError):
        brier_skill(np.array([0.1, 0.2]), np.array([0, 0]))


def test_ece_equal_mass_is_zero_for_calibrated_and_large_for_miscalibrated():
    rng = np.random.default_rng(7)
    p = rng.uniform(size=20_000)
    y = (rng.uniform(size=20_000) < p).astype(float)
    assert ece_equal_mass(p, y) < 0.02
    rng = np.random.default_rng(8)
    y2 = (rng.uniform(size=20_000) < 0.1).astype(float)
    assert ece_equal_mass(np.full(20_000, 0.9), y2) > 0.7


def test_cost_threshold_matches_report():
    assert cost_threshold(3.35, 19.4) == pytest.approx(0.147, abs=5e-4)
    assert round(cost_threshold(3.35, 19.4), 3) == 0.147
    assert cost_threshold(1.0, 1.0) == 0.5


def test_cost_threshold_rejects_non_positive_costs():
    with pytest.raises(ValueError):
        cost_threshold(0.0, 0.0)
    with pytest.raises(ValueError):
        cost_threshold(-1.0, 2.0)


def test_regret_minutes_non_negative_and_rejects_negative():
    assert regret_minutes(np.array([5.0, 7.0, 4.0]), np.array([4.0, 7.0, 3.0])) == pytest.approx(2 / 3)
    with pytest.raises(ValueError):
        regret_minutes(np.array([5.0, 3.0]), np.array([4.0, 4.0]))


def _blocky(seed=0, n_blocks=12, per=50):
    rng = np.random.default_rng(seed)
    blocks = np.repeat(np.arange(n_blocks), per)
    offset = rng.normal(0, 1.0, n_blocks)[blocks]
    values = offset + rng.normal(0, 0.2, n_blocks * per)
    return values, blocks


def test_block_bootstrap_ci_covers_and_resamples_blocks():
    values, blocks = _blocky()
    est, lo, hi = block_bootstrap_ci(values, blocks, n_boot=1000, seed=1)
    assert lo < est < hi
    assert est == pytest.approx(values.mean())
    # the same data bootstrapped row-by-row (every row its own block) ignores the day effect
    _, rlo, rhi = block_bootstrap_ci(values, np.arange(len(values)), n_boot=1000, seed=1)
    assert (hi - lo) > 3 * (rhi - rlo)


def test_block_bootstrap_ci_is_seeded_and_accepts_stat_and_level():
    values, blocks = _blocky()
    a = block_bootstrap_ci(values, blocks, n_boot=300, seed=5)
    assert a == block_bootstrap_ci(values, blocks, n_boot=300, seed=5)
    assert a != block_bootstrap_ci(values, blocks, n_boot=300, seed=6)
    est, lo, hi = block_bootstrap_ci(values, blocks, stat=np.median, n_boot=300, seed=5)
    assert est == pytest.approx(np.median(values)) and lo < hi
    _, lo90, hi90 = block_bootstrap_ci(values, blocks, n_boot=500, seed=5, level=0.90)
    _, lo99, hi99 = block_bootstrap_ci(values, blocks, n_boot=500, seed=5, level=0.99)
    assert (hi99 - lo99) > (hi90 - lo90)


def test_block_bootstrap_ci_does_not_depend_on_row_order_of_blocks():
    values, blocks = _blocky(n_blocks=6, per=10)
    perm = np.random.default_rng(3).permutation(len(values))
    a = block_bootstrap_ci(values, blocks, n_boot=200, seed=2)
    b = block_bootstrap_ci(values[perm], blocks[perm], n_boot=200, seed=2)
    # estimate identical; interval identical because block ids are resampled from sorted unique ids
    assert a[0] == pytest.approx(b[0])
    assert a[1] == pytest.approx(b[1]) and a[2] == pytest.approx(b[2])


def test_paired_diff_ci_detects_a_constant_shift():
    rng = np.random.default_rng(0)
    blocks = np.repeat(np.arange(10), 30)
    b = rng.normal(0, 1, len(blocks)) + rng.normal(0, 1, 10)[blocks]
    a = b + 0.1 + rng.normal(0, 0.02, len(b))
    est, lo, hi = paired_diff_ci(a, b, blocks, n_boot=1000, seed=0)
    assert est == pytest.approx(0.1, abs=0.01)
    assert lo > 0 and lo < 0.1 < hi


def test_paired_diff_ci_exact_constant_shift():
    blocks = np.repeat(np.arange(10), 5)
    b = np.linspace(0, 1, 50)
    est, lo, hi = paired_diff_ci(b + 0.1, b, blocks, n_boot=200, seed=0)
    assert lo > 0 and lo <= est <= hi
    assert est == pytest.approx(0.1)


def test_single_block_raises():
    v = np.arange(10.0)
    with pytest.raises(ValueError, match="block"):
        block_bootstrap_ci(v, np.zeros(10, dtype=int))
    with pytest.raises(ValueError, match="block"):
        paired_diff_ci(v, v + 1, np.zeros(10, dtype=int))
    with pytest.raises(ValueError, match="block"):
        block_bootstrap_ci(np.array([1.0]), np.array([0]))


def test_nan_leaving_a_single_block_raises():
    v = np.array([1.0, 2.0, np.nan, np.nan])
    blocks = np.array([0, 0, 1, 1])
    with pytest.raises(ValueError, match="block"):
        block_bootstrap_ci(v, blocks)


def test_shape_mismatch_raises():
    with pytest.raises(ValueError):
        block_bootstrap_ci(np.arange(4.0), np.array([0, 0, 1]))
    with pytest.raises(ValueError):
        paired_diff_ci(np.arange(4.0), np.arange(3.0), np.array([0, 0, 1, 1]))


def test_nan_rows_are_dropped_before_scoring():
    values, blocks = _blocky(n_blocks=6, per=10)
    dirty = values.copy()
    bad = np.array([3, 17, 42])
    dirty[bad] = np.nan
    keep = np.setdiff1d(np.arange(len(values)), bad)
    assert block_bootstrap_ci(dirty, blocks, n_boot=200, seed=4) == block_bootstrap_ci(
        values[keep], blocks[keep], n_boot=200, seed=4
    )

    # paired: NaN in either a or b drops the row from both
    rng = np.random.default_rng(1)
    a, b = rng.normal(size=60), rng.normal(size=60)
    a_d, b_d = a.copy(), b.copy()
    a_d[5] = np.nan
    b_d[40] = np.nan
    keep = np.setdiff1d(np.arange(60), [5, 40])
    assert paired_diff_ci(a_d, b_d, blocks, n_boot=200, seed=4) == paired_diff_ci(
        a[keep], b[keep], blocks[keep], n_boot=200, seed=4
    )

    # scoring metrics: NaN in p drops the matching y
    p = np.array([0.9, 0.8, np.nan, 0.6, 0.7])
    y = np.array([1, 0, 1, 0, 1])
    k = ~np.isnan(p)
    assert average_precision(p, y) == average_precision(p[k], y[k])
    assert brier_skill(p, y) == brier_skill(p[k], y[k])
    assert ece_equal_mass(p, y, bins=2) == ece_equal_mass(p[k], y[k], bins=2)
    c = np.array([5.0, np.nan, 6.0])
    best = np.array([4.0, 9.0, 6.0])  # the NaN row would be a "negative regret" if it were kept
    assert regret_minutes(c, best) == pytest.approx(0.5)


def test_n_boot_below_one_raises_value_error():
    values, blocks = _blocky()
    for bad in (0, -5):
        with pytest.raises(ValueError, match="n_boot"):
            block_bootstrap_ci(values, blocks, n_boot=bad)
