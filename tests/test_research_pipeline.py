import subprocess
import sys

import numpy as np
import pytest
import torch

from utils.conformal import conformal_q
from model.mamba_block import MambaBlock
from experiments.legacy.train import build_model


def test_finite_sample_quantile():
    scores = np.arange(1., 5.).reshape(4, 1, 1)
    mask = np.ones_like(scores, dtype=bool)
    assert conformal_q(scores, mask, .4)[0] == 3
    assert np.isinf(conformal_q(scores, mask, .1)[0])
    with pytest.raises(ValueError):
        conformal_q(scores, ~mask, .2)


@pytest.mark.parametrize('kind', ['linear', 'identity_mlp'])
def test_compact_models(kind):
    model = build_model(kind, np.eye(4), 8, 1)
    mean, logb = model(torch.randn(2, 12, 4, 5))
    assert mean.shape == (2, 12, 4)
    mean.mean().backward()
    assert any(p.grad is not None for p in model.parameters())


def test_single_mamba_parameter_path():
    assert not any('_fast' in k for k in MambaBlock(8).state_dict())


@pytest.mark.skipif(not torch.cuda.is_available(), reason='CUDA unavailable; run on Kaggle before GPU release')
def test_cuda_cpu_parity():
    model = MambaBlock(8).eval()
    x = torch.randn(2, 12, 8)
    expected = model(x)
    actual = model.cuda()(x.cuda()).cpu()
    torch.testing.assert_close(actual, expected, atol=1e-4, rtol=1e-4)


def test_exact_resume(tmp_path):
    rng = np.random.default_rng(1)
    data = tmp_path / 'tiny.npz'
    np.savez(data, data=rng.uniform(20, 60, (300, 4, 1)).astype('float32'), adj=np.eye(4, dtype='float32'), steps_per_day=288, start_dow=0, data_kind='synthetic')
    base = [sys.executable, '-m', 'experiments.legacy.train', '--data', str(data), '--runs-dir', str(tmp_path), '--model', 'identity_mlp', '--d-model', '8', '--layers', '1', '--batch', '4', '--threads', '1', '--max-train-batches', '2', '--device', 'cpu']
    for args in [['--name', 'full', '--epochs', '2'], ['--name', 'resumed', '--epochs', '1'], ['--name', 'resumed', '--epochs', '2', '--resume', str(tmp_path / 'resumed/last.pt')]]:
        subprocess.run(base + args, check=True, capture_output=True, text=True, timeout=90)
    a = torch.load(tmp_path / 'full/last.pt', weights_only=True)
    b = torch.load(tmp_path / 'resumed/last.pt', weights_only=True)
    assert a['epoch'] == b['epoch'] == 1
    assert a['best'] == b['best']
    for key in a['model']:
        torch.testing.assert_close(a['model'][key], b['model'][key], atol=0, rtol=0)
    from experiments.evaluate_run import evaluate
    metrics = evaluate(tmp_path / 'full', data, 'val')
    assert len(metrics['per_horizon']) == 12
    assert np.isfinite(metrics['all_horizon_mae'])


@pytest.mark.parametrize('kind', ['linear', 'identity_mlp'])
def test_compact_export_and_runtime(tmp_path, kind):
    import json
    from service.export import export_run
    from service.runtime import ForecastRuntime
    from service.schemas import ForecastRequest
    run = tmp_path / 'run'
    run.mkdir()
    model = build_model(kind, np.eye(4, dtype=np.float32), 8, 1)
    torch.save(model.state_dict(), run / 'best.pt')
    (run / 'config.json').write_text(json.dumps(dict(model=kind, d_model=8, layers=1, scaler=[40., 10.])))
    export_run(run, tmp_path / 'export', 'candidate', 'test-network', 'synthetic', 'UTC', ['a','b','c','d'])
    engine = ForecastRuntime(tmp_path / 'export')
    result = engine.predict(ForecastRequest(**engine.example()))
    assert np.asarray(result['point']).shape == (12, 4)
    assert (result['lower'] is None) == (kind == 'linear')


def test_real_loader_preserves_calendar_and_directed_graph(tmp_path):
    import pandas as pd
    import pickle
    from dataset.metr_la import build
    from dataset.traffic_dataset import load_world, make_splits
    idx = pd.date_range('2024-01-01 09:35', periods=300, freq='5min', tz='UTC')
    df = pd.DataFrame(np.full((300, 2), 40.), index=idx, columns=[101, 102])
    df.iloc[0, 0] = float('nan')
    csv = tmp_path / 'speeds.csv'
    df.to_csv(csv)
    adj = tmp_path / 'adj.pkl'
    with adj.open('wb') as f:
        pickle.dump(([101, 102], {101:0,102:1}, np.array([[0., .6],[.2, 0.]])), f)
    out = tmp_path / 'data.npz'
    build(csv, adj, out=out, timezone='America/Los_Angeles')
    world = load_world(out)
    assert world['clean'][0,0] == 0  # no backward fill from the future
    assert world['adj'][0,1] != world['adj'][1,0]
    assert len(world['timestamps']) == 300
    sets, _, bounds = make_splits(world)
    np.testing.assert_allclose(sets['train'].tf[0], world['calendar_features'][0])
    angle = (1 * 60 + 35) / 1440 * 2 * np.pi
    np.testing.assert_allclose(sets['train'].tf[0,:2], [np.sin(angle), np.cos(angle)], atol=1e-6)
