from statistics import fmean

import pytest

from controllers.coordination import Batch, allocate
from experiments.herding_providers import (
    TOY_BATCH,
    TOY_LINKS,
    run_providers,
)

MODES = ("central", "blind", "shared")
SEEDS = range(20)


def _batch(trips):
    return Batch(trips=trips, routes=TOY_BATCH.routes)


@pytest.mark.parametrize("mode", MODES)
@pytest.mark.parametrize("k", (1, 3, 8))
def test_counts_sum_to_demand_in_every_mode(mode, k):
    out = run_providers(TOY_LINKS, _batch(40), k, mode, seed=3)
    assert sum(out["counts"].values()) == 40
    assert out["counts"].keys() == TOY_BATCH.routes.keys()
    small = run_providers(TOY_LINKS, _batch(5), 8, mode, seed=3)
    assert sum(small["counts"].values()) == 5
    zero = run_providers(TOY_LINKS, _batch(0), k, mode, seed=3)
    assert set(zero["counts"].values()) == {0}
    assert zero["network_seconds"] >= 0


def test_central_equals_allocate():
    batch = _batch(40)
    out = run_providers(TOY_LINKS, batch, 8, "central", seed=1)
    assert out["counts"] == allocate(TOY_LINKS, [batch])["counts"]


def test_unknown_mode_and_bad_k_rejected():
    with pytest.raises(ValueError):
        run_providers(TOY_LINKS, _batch(10), 2, "oracle", seed=0)
    with pytest.raises(ValueError):
        run_providers(TOY_LINKS, _batch(10), 0, "blind", seed=0)


def test_same_seed_reproduces_and_advice_is_a_distribution():
    a = run_providers(TOY_LINKS, TOY_BATCH, 8, "shared", seed=5)
    b = run_providers(TOY_LINKS, TOY_BATCH, 8, "shared", seed=5)
    assert a == b
    for shares in a["advised_shares"]:
        assert sum(shares.values()) == pytest.approx(1)


def _mean_seconds(mode, k=8):
    return fmean(
        run_providers(TOY_LINKS, TOY_BATCH, k, mode, seed=s)["network_seconds"]
        for s in SEEDS
    )


def test_blind_is_not_better_than_central_over_seeds():
    # Direction only; the measured gap is recorded in research/2026-12-20/21.
    assert _mean_seconds("blind") >= _mean_seconds("central")


def test_shared_never_worse_than_blind_on_average():
    assert _mean_seconds("shared") <= _mean_seconds("blind")
