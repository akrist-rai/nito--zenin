import numpy as np
import pytest

from experiments.stack_ladder import evaluate_ladder, paired

N_DAYS, PER_DAY, H, S = 12, 20, 3, 4


def _world(seed=0, sd_a=1.0, sd_b=1.0, with_noise_expert=False):
    """truth + independent Gaussian noise experts; windows x horizons x sensors."""
    rng = np.random.default_rng(seed)
    n = N_DAYS * PER_DAY
    days = np.repeat(np.arange(N_DAYS), PER_DAY)
    truth = 50.0 + 5.0 * rng.standard_normal((n, H, S))
    preds = {"a": truth + sd_a * rng.standard_normal(truth.shape),
             "b": truth + sd_b * rng.standard_normal(truth.shape)}
    if with_noise_expert:
        preds["c"] = 50.0 + 5.0 * rng.standard_normal(truth.shape)  # unrelated to truth
    return preds, truth, days


def test_equal_average_beats_both_independent_noisy_experts():
    preds, truth, days = _world()
    r = evaluate_ladder(preds, truth, days, seed=0)
    mae = {k: v["mae"] for k, v in r["rungs"].items()}
    assert mae["equal"] < mae["a"] and mae["equal"] < mae["b"]
    est, low, high = r["rungs"]["equal"]["diff_vs_best"]
    assert est < 0 and high < 0  # interval excludes 0, equal is better
    assert est == pytest.approx(mae["equal"] - min(mae["a"], mae["b"]))
    assert r["best_single"] in ("a", "b")


def test_stack_gives_near_zero_weight_to_a_pure_noise_expert():
    preds, truth, days = _world(with_noise_expert=True)
    r = evaluate_ladder(preds, truth, days, seed=0)
    assert np.all(r["weights"]["c"] < 0.05)
    # the weights are a simplex point per fold and horizon
    fw = r["fold_weights"]
    assert fw.shape[1:] == (H, 3)
    assert np.all(fw >= 0) and np.allclose(fw.sum(-1), 1.0)
    # the two real experts share the weight roughly equally
    assert r["weights"]["a"].mean() == pytest.approx(0.5, abs=0.15)
    # and the stack beats the unrelated expert's presence in the equal average
    assert r["rungs"]["stack"]["mae"] < r["rungs"]["equal"]["mae"]


def test_stack_puts_all_weight_on_a_perfect_expert():
    preds, truth, days = _world()
    preds["perfect"] = truth.copy()
    r = evaluate_ladder(preds, truth, days, seed=0)
    assert np.all(r["weights"]["perfect"] > 0.99)
    assert r["rungs"]["stack"]["mae"] == pytest.approx(0.0, abs=1e-9)
    assert r["best_single"] == "perfect"
    assert r["const_blend_weights"]["perfect"] == pytest.approx(1.0)


def test_missing_truth_is_ignored():
    preds, truth, days = _world(seed=3)
    full = evaluate_ladder(preds, truth, days, seed=0)
    rng = np.random.default_rng(99)
    holed = truth.copy()
    holed[rng.random(truth.shape) < 0.2] = np.nan
    part = evaluate_ladder(preds, holed, days, seed=0)
    assert part["n_valid"] == int(np.isfinite(holed).sum()) < full["n_valid"]
    for k, v in part["rungs"].items():
        assert np.isfinite(v["mae"]), k
        assert all(np.isfinite(v["diff_vs_best"])), k
        # sd of |noise| ~0.6 over ~5.5k kept elements -> se ~0.01; 0.06 is a wide tolerance
        assert abs(v["mae"] - full["rungs"][k]["mae"]) < 0.06, k
    assert np.all(np.isfinite(part["weights"]["a"]))


def test_cross_fit_does_not_use_test_day():
    preds, truth, days = _world(seed=1)
    base = evaluate_ladder(preds, truth, days, seed=0)
    target_day = 5
    fold = next(i for i, f in enumerate(base["folds"]) if target_day in f)
    assert len(base["folds"][fold]) > 1  # the fold holds other days too
    # scramble that day's truth into something expert "a" gets exactly right: any fit that
    # saw the day would be pulled hard toward "a"
    shuffled = truth.copy()
    rows = np.flatnonzero(days == target_day)
    shuffled[rows] = preds["a"][rows]
    alt = evaluate_ladder(preds, shuffled, days, seed=0)
    # the fold that holds the day out fits its weights without it: identical weights
    np.testing.assert_array_equal(alt["fold_weights"][fold], base["fold_weights"][fold])
    # so the stack error of that fold's other days is untouched; only the corrupted day moves
    other = np.isin(days, [d for d in base["folds"][fold] if d != target_day])
    np.testing.assert_array_equal(alt["window_loss"]["stack"][other], base["window_loss"]["stack"][other])
    assert not np.allclose(alt["window_loss"]["stack"][rows], base["window_loss"]["stack"][rows])
    # the other folds were trained on the corrupted day, so their weights are free to move
    # (not asserted: that is training, not leakage)


def test_folds_partition_the_days_and_are_contiguous():
    preds, truth, days = _world()
    r = evaluate_ladder(preds, truth, days, seed=0)
    allf = np.concatenate(r["folds"])
    assert sorted(allf.tolist()) == list(range(N_DAYS))
    for f in r["folds"]:
        assert np.all(np.diff(f) == 1)


def test_const_blend_is_one_global_simplex_point_and_paired_helper_matches():
    preds, truth, days = _world(seed=2, sd_a=1.0, sd_b=2.0)
    r = evaluate_ladder(preds, truth, days, seed=0)
    w = np.array([r["const_blend_weights"][k] for k in ("a", "b")])
    assert np.all(w >= 0) and w.sum() == pytest.approx(1.0)
    assert w[0] > w[1]  # the less noisy expert gets more weight
    est, low, high = paired(r, "const_blend", "a", seed=0)
    assert est == pytest.approx(r["rungs"]["const_blend"]["mae"] - r["rungs"]["a"]["mae"])
    assert low <= est <= high


def test_same_seed_same_result():
    preds, truth, days = _world()
    r1 = evaluate_ladder(preds, truth, days, seed=4)
    r2 = evaluate_ladder(preds, truth, days, seed=4)
    assert r1["rungs"] == r2["rungs"]


def test_bad_inputs_raise():
    preds, truth, days = _world()
    with pytest.raises(ValueError):
        evaluate_ladder({"a": preds["a"]}, truth, days)  # one expert is not a combiner
    with pytest.raises(ValueError):
        evaluate_ladder({**preds, "c": preds["a"], "d": preds["b"], "e": preds["a"]}, truth, days)  # > 4 experts
    with pytest.raises(ValueError):
        evaluate_ladder({"a": preds["a"], "b": preds["b"][:-1]}, truth, days)
    with pytest.raises(ValueError):
        evaluate_ladder(preds, truth, np.zeros(len(days), dtype=int))  # one day cannot be cross-fitted
