"""Causality, dispatch and activation contracts with small independent time groups."""

import numpy as np
import pytest

pytest.importorskip("sklearn")
from india.adaptive import NAMES, Bank, examples, partitions, stop_messages
from india.models import future


def history(n=76):
    rows = []
    for i in range(n):
        # An artificial fixture with a directional ring and a daily level.
        now = 1700000000 + i * 4200
        rows.append(
            dict(
                city="bengaluru",
                source_updated=now,
                collected=now + 60,
                hour=i % 24,
                weekend=int(i // 24 >= 5),
                rows={
                    f"bengaluru:{j}|{(j + 1) % 35}": [
                        10 if (j + i) % 5 == 0 else 22,
                        500.0,
                        30.0,
                        20.0,
                        5,
                        21.0,
                    ]
                    for j in range(35)
                },
            )
        )
    return rows


def test_stop_messages_separate_both_directions_without_uturn():
    result = stop_messages(["c:a|b", "c:b|a", "c:d|a", "c:b|e", "c:f|g"], np.array([2, 100, 5, -3, 0]))
    assert result[0, 0] == 5
    assert result[0, 2] == -3
    assert (result[4] == 0).all()


def test_purge_gaps_and_future_do_not_change_features():
    h = history()
    pairs = list(zip(h, h[1:]))
    parts = partitions(pairs)
    for p, q in zip(parts, parts[1:]):
        assert p[-1][1]["source_updated"] < q[0][0]["source_updated"]
    x = examples(pairs[:4])
    assert x.complete.sum() == 35
    h[4]["rows"]["bengaluru:0|1"][0] = 77
    y = examples(pairs[:4])
    np.testing.assert_array_equal(x.x, y.x)
    assert (x.y != y.y).sum() == 1
    assert not examples(pairs[:3] + pairs[5:6]).complete.any()
    h[4]["rows"]["bengaluru:0|1"][1] = 999
    assert len(examples(pairs[:4]).y) == 139
    with pytest.raises(ValueError):
        partitions(pairs[:71])


def test_dispatch_only_selected_experts_and_no_mamba_with_missing_history(monkeypatch):
    h = history(6)
    pairs = list(zip(h, h[1:]))
    batch = examples(pairs)
    bank = Bank.__new__(Bank)

    class Fixed:
        def predict(self, x):
            return np.ones(len(x))

    bank.gates = {5: Fixed()}
    choices = bank.choose(batch)
    assert (choices[batch.complete] == 5).all()
    assert (choices[~batch.complete] == 0).all()
    calls = {}

    def predict(name, x):
        calls[name] = len(x)
        return np.ones(len(x))

    monkeypatch.setattr(bank, "predict", predict)
    bank.dispatch(batch, choices)
    assert calls == {"profile": 105, "spatial_mamba": 70}


def test_real_training_contract_on_fixture():
    h = history()
    result = future(h)
    audit = result["audit"]
    assert audit["mamba_epochs"] == 18 and audit["outlier_weight"] == 12
    assert sum(audit["assigned"].values()) == audit["validation_examples"]
    assert len(result["forecasts"]) == len(result["decisions"]) == 35
    assert set(result["decisions"].values()).issubset(NAMES)
    assert all(0.1 <= v <= 130 for v in result["forecasts"].values())
    base = audit["models"][audit["reference"]]
    if result["policy"] != audit["reference"]:
        selected = audit["models"][result["policy"]]
        assert selected["mae"] < 0.98 * base["mae"]
        assert selected["unusual"] <= base["unusual"]


def test_directional_probability_validation():
    from india.adaptive import Batch, event_labels, fit_events

    # Separate slow, ordinary and fast using only a current measurement.
    def block(n):
        x = np.zeros((n, 4, 16), dtype=np.float32)
        x[:, -1, 1] = 20 / 30
        x[:, -1, 0] = np.arange(n) % 3
        return Batch(x, np.resize(np.array([15, 20, 25]), n))

    training, later = block(1200), block(300)
    assert event_labels(later)[:3].tolist() == [0, 1, 2]
    model, audit = fit_events(training, later, 42)
    assert audit["active"] and audit["brier"] < audit["prior_brier"]
    assert model is not None
    later.y = later.y[::-1]
    rejected, audit = fit_events(training, later, 42)
    assert not audit["active"] and rejected is None
    later.y[:] = 20
    assert fit_events(training, later, 42)[1]["reason"] == "insufficient class support"


def test_score_only_issued_predictions_and_first_nonoverlapping_target():
    from india.models import score_issued

    old, new, _ = history(3)
    key = "bengaluru:0|1"
    assert score_issued([old], new) is None
    old.update(policy="profile", issued={key: [21, {"slow": 0.2, "ordinary": 0.8, "fast": 0}]})
    early = dict(new, source_updated=old["source_updated"] + 3600)
    assert score_issued([old], early) is None
    score = score_issued([old, early], new)
    assert score["matched"] == 1 and score["mae_kmh"] == 1
    assert score["brier"] == pytest.approx(0.08)
    assert score_issued([old, new], dict(new, source_updated=new["source_updated"] + 60)) is None
    new["rows"][key][1] += 1
    assert score_issued([old], new)["matched"] == 0
