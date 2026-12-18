"""Router contract tests. No real data or trained artifacts required."""
import json
from types import SimpleNamespace

import numpy as np
import pytest

from service.router import FEATURES, SHARED, RoutedRuntime, features, score, shared_metadata
from service.runtime import load_runtime


def test_only_measured_changes_contribute():
    raw = np.full((12, 3), 60., np.float32)
    raw[:, 0] = 0.
    raw[-1, 1] = 20.
    raw[-1, 2] = 0.
    cal = np.zeros((12, 3))
    row = dict(zip(FEATURES, features(raw, cal)))
    assert row['speed_change'] == -40
    assert row['large_drop_fraction'] == 1
    assert row['mean_abs_step'] == pytest.approx(40 / 21)
    assert row['latest_slow_fraction'] == 1
    assert np.isfinite(features(np.zeros_like(raw), cal)).all()


def test_gate_delegates_exactly_once_and_keeps_response_identity():
    router = RoutedRuntime.__new__(RoutedRuntime)
    router.manifest = {'model_id': 'router', 'model_sha256': 'router-hash'}
    router.gate = {'trees': [[[5, 40., 1, 2], [1.], [-1.]]], 'required_gain_mph': .1, 'threshold': .5}
    calls = []

    def fake_expert(name):
        def predict(*args):
            calls.append(name)
            return dict(model_id=name, artifact_sha256='hash-'+name, warnings=[], point=[[42.]])
        return SimpleNamespace(max_silent=0., predict_history=predict)

    router.mlp = fake_expert('fast')
    router.mamba = fake_expert('slow')
    raw = np.full((12, 10), 40., np.float32)
    for speed, expected, reason in [(40., 'fast', 'xgboost'), (30., 'slow', 'xgboost'),
                                    (30., 'fast', 'incomplete_history')]:
        calls.clear()
        raw.fill(speed)
        if reason == 'incomplete_history':
            raw[:, 0] = 0
        result = router.predict_history(raw, np.zeros((12, 3)), None, .8)
        assert calls == [expected]
        assert result['model_id'] == 'router' and result['artifact_sha256'] == 'router-hash'
        assert result['routing']['expert_id'] == expected and result['routing']['reason'] == reason
        assert result['point'] == [[42.]]


def test_mismatched_sensor_order_fails():
    manifest = dict.fromkeys(SHARED, True)
    manifest.update(units='mph', sensor_ids=['a','b'], architecture='directed_mlp')
    fast = SimpleNamespace(manifest=manifest, max_silent=.1)
    slow = SimpleNamespace(manifest=dict(manifest, sensor_ids=['b','a'], architecture='stmamba'), max_silent=0.)
    with pytest.raises(ValueError, match='sensor_ids'):
        shared_metadata(fast, slow)


def test_modified_classifier_fails_closed(tmp_path):
    (tmp_path/'manifest.json').write_text(json.dumps(
        dict(architecture='xgboost_router', schema_version=3, model_sha256='bad')))
    (tmp_path/'router.json').write_text('{}')
    with pytest.raises(ValueError, match='checksum'):
        load_runtime(tmp_path)


def test_xgboost_and_portable_scores_match():
    pytest.importorskip('xgboost')
    from experiments.train_router import Examples, fit, evaluate
    x = np.random.default_rng(42).normal(size=(200, len(FEATURES))).astype('float32')
    fast = np.where(x[:, 1] > 0, 2., .9)
    both = np.ones(200, dtype=bool)
    both[-5:] = False
    data = Examples(x, np.ones(200), fast, np.where(both, 1., fast), both, 0, 0)
    model, trees = fit(data, .1)
    scores = np.array([score(trees, row) for row in x])
    np.testing.assert_allclose(scores, model.predict_proba(x)[:, 1], atol=1e-6)
    result = evaluate(data, scores, .5, .1)
    assert result['forced_mlp'] == 5
    assert result['both_eligible']['missed_mamba'] == 0
    assert result['all_scored']['routed_mae'] == pytest.approx(result['all_scored']['oracle_mae'])
    with pytest.raises(ValueError, match='both outcomes'):
        fit(data, 10.)


def test_eligibility_and_masked_labels():
    pytest.importorskip('xgboost')
    from experiments.train_router import collect
    h = np.full((24, 10), 60., np.float32)
    h[:12, 0] = 0.
    h[12:, 1] = 0.
    fast = SimpleNamespace(max_silent=.1, forward=lambda *args: (np.full((12, 10), 55.), None, None))
    slow = SimpleNamespace(max_silent=0., forward=lambda *args: pytest.fail('Should be ineligible'))
    data = collect(h, np.zeros((24, 3)), fast, slow)
    assert not data.eligible[0]
    assert data.count[0] == 108 and data.fast[0] == 5 * 108
    h[12:] = 0.
    with pytest.raises(ValueError, match='No scoreable'):
        collect(h, np.zeros((24, 3)), fast, slow)


def test_rule_uses_paired_sites_and_respects_missing_history():
    from service.router import REGIME_FEATURES
    raw = np.full((12, 100), 60., np.float32)
    raw[-1, :2] = 30.
    raw[-1, 3] = 0.
    router = RoutedRuntime.__new__(RoutedRuntime)
    router.gate = dict(policy='onset_rule', features=list(REGIME_FEATURES), threshold=.02)
    router.mlp = SimpleNamespace(max_silent=.1)
    router.mamba = SimpleNamespace(max_silent=0.)
    cal = np.zeros((12, 3))
    found = features(raw, cal, regime=True)
    assert found[REGIME_FEATURES.index('recent_onset')] == pytest.approx(2/99)
    assert router.select(raw, cal)[0] is router.mamba
    raw[-4, 0] = 0.
    assert router.select(raw, cal)[0] is router.mlp
    raw[:, 3] = 0.
    assert router.select(raw, cal)[1] is None
