"""Regression coverage for uploaded archives, epoch budgets and reference leakage."""
import json
from pathlib import Path
import subprocess
import sys
import zipfile

import numpy as np
import pytest
import torch

from experiments.evaluate_references import evaluate_references
from dataset.traffic_dataset import load_world, make_splits
from utils.provenance import source_metadata


ROOT = Path(__file__).resolve().parents[1]


def test_archive_provenance_detects_changes(tmp_path):
    legacy = tmp_path / 'experiments/legacy'
    legacy.mkdir(parents=True)
    (legacy / 'train.py').write_text('version = 1\n')
    original = source_metadata(tmp_path)
    assert original['source_revision'] is None
    (tmp_path / 'source-manifest.json').write_text(json.dumps(original))
    assert source_metadata(tmp_path)['source_sha256'] == original['source_sha256']
    (legacy / 'train.py').write_text('version = 2\n')
    with pytest.raises(ValueError, match='differs'):
        source_metadata(tmp_path)


def test_uploaded_archive_budget_and_resume(tmp_path):
    archive = tmp_path / 'source.zip'
    subprocess.run([sys.executable, 'scripts/package_kaggle.py', '--output', str(archive)],
                   cwd=ROOT, check=True, capture_output=True)
    with zipfile.ZipFile(archive) as zipped:
        assert not any('/.git/' in name or '/runs/' in name for name in zipped.namelist())
        zipped.extractall(tmp_path / 'unpack')
    source = tmp_path / 'unpack/nito-zenin'
    data = tmp_path / 'tiny.npz'
    rng = np.random.default_rng(1)
    np.savez(data, data=rng.uniform(20, 60, (300, 4, 1)).astype('float32'),
             adj=np.eye(4, dtype='float32'), steps_per_day=288, start_dow=0, data_kind='synthetic')
    base = [sys.executable, '-m', 'experiments.legacy.train', '--data', str(data), '--runs-dir', str(tmp_path / 'runs'),
            '--name', 'pilot', '--model', 'linear', '--batch', '4', '--threads', '1',
            '--max-train-batches', '2', '--device', 'cpu']
    result = subprocess.run(base + ['--epochs', '3', '--max-seconds', '0.0001'],
                            cwd=source, check=True, capture_output=True, text=True, timeout=90)
    assert 'Soft time budget reached' in result.stdout
    run = tmp_path / 'runs/pilot'
    state = torch.load(run / 'last.pt', weights_only=True)
    assert state['epoch'] == 0
    assert state['config']['source_sha256'] == source_metadata(source)['source_sha256']
    subprocess.run(base + ['--epochs', '2', '--resume', str(run / 'last.pt')],
                   cwd=source, check=True, capture_output=True, text=True, timeout=90)
    assert torch.load(run / 'last.pt', weights_only=True)['epoch'] == 1


def test_reference_baselines_use_train_only_and_shared_windows(tmp_path):
    data = tmp_path / 'data.npz'
    raw = np.full((500, 2, 1), 40, dtype='float32')
    raw[350:400] = 80  # Validation is a different level; historical mean cannot see it.
    raw[400:] = 120
    np.savez(data, data=raw, adj=np.eye(2), steps_per_day=288, start_dow=0)
    result = evaluate_references(data)
    sets, _, _ = make_splits(load_world(data))
    assert result['windows'] == len(sets['val'])
    assert result['results']['persistence']['all_horizon_mae'] == 0
    assert result['results']['historical_average']['all_horizon_mae'] == 40
    counts = [row['observed_count'] for row in result['results']['historical_average']['per_horizon']]
    assert counts == [2 * len(sets['val'])] * 12
