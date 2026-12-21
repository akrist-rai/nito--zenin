import json
from pathlib import Path

import numpy as np
import pytest
import torch

from controllers.closed_loop_eval import choose_od_pairs
from controllers.traffic_router import RoadNetwork
from controllers.traffic_simulator import TrafficSimulator
from dataset.traffic_dataset import Scaler
from experiments.diagnostics import Diagnostics
from experiments.evaluate_run import evaluate
from model.directed_mlp import last_observed, neighbor_history
from scripts.kaggle_resume_watch import training_status
from experiments.legacy.train import batch_loss, build_model, file_digest, mask_histories
from utils.conformal import aci_run


def test_direction_and_observation_mass():
    speed = torch.tensor([[[2., 4.], [8., 99.], [9., 7.]]])
    mask = torch.tensor([[[1., 1.], [1., 0.], [0., 0.]]])
    weights = torch.tensor([[0., .5, .5], [1., 0., 0.], [0., 0., 0.]])
    torch.testing.assert_close(last_observed(speed, mask), torch.tensor([[[4.], [8.], [0.]]]))
    result = neighbor_history(weights, speed, mask)
    torch.testing.assert_close(result, torch.tensor([[[8., 0., .5, 0.], [2., 4., 1., 1.], [0., 0., 0., 0.]]]))


@pytest.mark.parametrize('kind', ['directed_mlp', 'local_mlp', 'directed_risk'])
def test_missing_forecast_and_gradients(kind):
    x = torch.randn(3, 12, 3, 5)
    x[..., 1] = 1.
    x[:, :, 1, :2] = 0.
    masked = mask_histories(x, 1.)
    assert not masked[..., :2].any()
    torch.testing.assert_close(masked[..., 2:], x[..., 2:])
    model = build_model(kind, np.ones((3, 3)), 8, 1).eval()
    y = torch.full((3, 12, 3), 30.)
    y[:, :, 0] = 0
    loss, mean = batch_loss(model, x, y, Scaler(50., 10.))
    loss.backward()
    assert torch.isfinite(mean).all()
    assert torch.isfinite(model(masked)[0]).all()
    if kind == 'directed_risk':
        assert model.risk_head.weight.grad.abs().sum() > 0
        assert model.edge_logits.grad.abs().sum() > 0


def test_diagnostics_denominators_and_alerts():
    history = np.array([[[50., 50., 0.]]])
    truth = np.array([[[20., 55., 0.]]])
    d = Diagnostics()
    d.add(history, truth, np.array([[[25., 54., 999.]]]), np.ones_like(truth),
          np.array([[[.7, .3, .99]]]))
    result = d.report()
    assert result['slices']['silent_sensor']['mae'] is None
    assert result['slices']['from_50_plus_to_below_35']['mae'] == 5
    assert result['below_35_mph']['all']['brier'] == pytest.approx(.09)
    assert result['below_35_mph']['from_50_plus']['alerts']['0.1']['false_alarms'] == 1
    row = result['nominal_intervals']['0.8'][0]
    assert row['coverage'] == .5
    assert row['interval_score_mph'] == pytest.approx(2*np.log(5) + 5*(5-np.log(5)))


def test_aci_only_updates_on_arrival():
    cal = np.arange(1., 101.)[:, None, None].repeat(2, axis=1)
    test = np.zeros((5, 2, 1))
    args = [cal, cal > 0, test, test >= 0]
    with pytest.raises(ValueError, match='delay'):
        aci_run(*args, delay=1)
    before = aci_run(*args, delay=2)
    test[0] = 200
    after = aci_run(*args, delay=2)
    np.testing.assert_array_equal(before[:2], after[:2])
    assert (after[2] > before[2]).all()


def test_router_arrival_and_impossible_od():
    dist = np.array([[0., 1., 0.], [1., 0., 1.], [0., 1., 0.]])
    net = RoadNetwork(dist)
    np.testing.assert_allclose(net.arrival_minutes(np.array([3., 7., 1.]), 0), [0, 3, 10])
    with pytest.raises(ValueError, match='Too few'):
        choose_od_pairs(net, TrafficSimulator(dist, np.ones(3)), 1, np.random.default_rng(1))


def test_watcher_recognizes_legacy_stopped_and_capped_runs(tmp_path):
    (tmp_path/'log.csv').write_text('epoch,val_mae\n0,2\n1,3\n2,2\n')
    for patience, cap, reason in [(2, 10000, 'early stopping'), (3, 3, 'epoch cap'), (3, 4, None)]:
        (tmp_path/'config.json').write_text(json.dumps(dict(epochs=cap, patience=patience)))
        assert training_status(tmp_path) == (3, reason)


def test_notebook_code():
    nb = json.loads(Path('notebooks/kaggle_research.ipynb').read_text())
    for i, cell in enumerate(nb['cells']):
        if cell['cell_type'] == 'code':
            compile(''.join(cell['source']), str(i), 'exec')


def test_onnx_risk_and_partial_outages(tmp_path):
    from service.export import export_run
    from service.runtime import ForecastRuntime
    from service.schemas import ForecastRequest
    sensors = [str(i) for i in range(10)]
    adj = np.ones((10, 10), dtype=np.float32)
    model = build_model('directed_risk', adj, 8, 1)
    torch.save(model.state_dict(), tmp_path/'best.pt')
    data = tmp_path/'traffic.npz'
    np.savez(data, data=np.full((300, 10, 1), 45., np.float32), adj=adj, start_dow=0, steps_per_day=288)
    (tmp_path/'config.json').write_text(json.dumps(dict(model='directed_risk', sensor_ids=sensors,
        loss='mae', d_model=8, layers=1, scaler=[45., 1e-6], batch=4, seed=1,
        split_bounds=dict(train=[0,210], val=[210,240], test=[240,300]),
        data_kind='synthetic', data_sha256=file_digest(data))))
    report = evaluate(tmp_path, data, outage_fraction=.1)
    assert report['slices']['silent_sensor']['count'] == 12 * report['input_windows']['total']
    assert report['nominal_intervals'] == {}
    with pytest.raises(ValueError, match='sensor_ids'):
        export_run(tmp_path, tmp_path/'bad', 'demo', 'roads', 'synthetic', 'UTC', sensors[::-1])
    export_run(tmp_path, tmp_path/'export', 'demo', 'roads', 'synthetic', 'UTC', sensors)
    engine = ForecastRuntime(tmp_path/'export')
    payload = engine.example()
    for row in payload['speeds']:
        row[0] = None
    result = engine.predict(ForecastRequest(**payload))
    assert result['silent_sensor_ids'] == ['0']
    assert result['lower'] is None
    assert np.asarray(result['slow_probability']).shape == (12, 10)
    for row in payload['speeds']:
        row[1] = None
    with pytest.raises(ValueError, match='exceeds'):
        engine.predict(ForecastRequest(**payload))


def test_compare_pairs_matching_seeds_and_rejects_mismatched_data(tmp_path):
    from experiments.compare import compare
    folders = []
    for kind, seed, error in [('a', 1, 3), ('a', 2, 2), ('b', 2, 1)]:
        folder = tmp_path/f'{kind}-{seed}'
        folder.mkdir()
        folders.append(folder)
        config = dict(model=kind, seed=seed, split_bounds={}, data_sha256='data')
        (folder/'config.json').write_text(json.dumps(config))
        report = dict(**config, split='val', units='mph', outage=dict(fraction=0),
                      per_horizon=[dict(observed_count=10, mae=error)], all_horizon_mae=error,
                      slices=dict(below_35=dict(mae=error)), below_35_mph={}, weights_sha256='best')
        (folder/'val-metrics.json').write_text(json.dumps(report))
    result = compare(folders)
    assert result['paired_seeds'] == [2]
    assert result['comparisons'][1]['paired_mae_change_vs_first'] == {2: -1}
    report['data_sha256'] = 'other'
    (folder/'val-metrics.json').write_text(json.dumps(report))
    with pytest.raises(ValueError, match='protocol'):
        compare(folders)


def test_stmamba_risk_backward():
    model = build_model('stmamba_risk', np.eye(4), 8, 1)
    x = torch.randn(2, 12, 4, 5)
    y = torch.full((2, 12, 4), 30.)
    loss, _ = batch_loss(model, x, y, Scaler(50., 10.))
    loss.backward()
    assert model.risk_head.weight.grad.abs().sum() > 0
