"""Evaluate one frozen run on validation by default. Test requires explicit selection."""
import argparse
import json
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import DataLoader

from dataset.traffic_dataset import Scaler, load_world, make_splits
from experiments.diagnostics import Diagnostics, ratio
from experiments.legacy.train import build_model, file_digest
from utils.metrics import SLOW_MPH
from utils.provenance import source_metadata


def load_run(run, data, device='cpu'):
    run = Path(run)
    config = json.loads((run / 'config.json').read_text())
    if config.get('data_sha256') != file_digest(data):
        raise ValueError('Dataset hash differs from training; re-establish provenance before evaluation')
    if (run / 'progress.json').exists():
        progress = json.loads((run / 'progress.json').read_text())
        if progress['best_sha256'] != file_digest(run / 'best.pt'):
            raise ValueError('Best weights differ from training record')
    world = load_world(data)
    sets, scaler, bounds = make_splits(world, calibration=config.get('calibration_split', False))
    if config['split_bounds'] != {k: list(v) for k, v in bounds.items()} or not np.allclose(
            config['scaler'], [scaler.mean, scaler.std], rtol=1e-5):
        raise ValueError('Split or normalization differs from training')
    # Floating-point reductions differ slightly by platform. Replay the training scaler exactly.
    scaler = Scaler(*config['scaler'])
    for ds in sets.values():
        ds.sm[..., 0] = scaler.transform(ds.raw) * ds.sm[..., 1]
    model = build_model(config['model'], world['adj'], config['d_model'], config['layers']).to(device)
    model.load_state_dict(torch.load(run / 'best.pt', map_location=device, weights_only=True))
    return model.eval(), config, sets, scaler, bounds


@torch.inference_mode()
def evaluate(run, data, split='val', device='cpu', outage_fraction=0., outage_seed=42):
    if split not in ('val', 'test') or not 0 <= outage_fraction <= 1:
        raise ValueError('Expected val/test and an outage fraction in [0,1]')
    model, config, sets, scaler, bounds = load_run(run, data, device)
    diagnostics = Diagnostics()
    dataset = sets[split]
    nodes = dataset.raw.shape[1]
    hidden = np.random.default_rng(outage_seed).choice(nodes, round(nodes * outage_fraction), replace=False)
    sums = np.zeros((5, dataset.horizon))
    method = None
    offset = 0
    histories = dataset.raw.unfold(0, dataset.hist, 1).transpose(1, 2)
    for x, y in DataLoader(dataset, batch_size=min(32, config['batch'])):
        history = histories[offset:offset + len(x)].numpy().copy()
        offset += len(x)
        if len(hidden):
            x[:, :, hidden, :2] = 0  # Fixed outage on the input only, across all windows.
            history[:, :, hidden] = 0
        truth = y.numpy()
        probability = scale = None
        if getattr(model, 'risk_head', None) is not None:
            mean, logb, logits = model.forecast(x.to(device))
            probability = logits.sigmoid().cpu().numpy()
            method = 'binary_head'
        else:
            mean, logb = model(x.to(device))
        point = scaler.inverse(mean).cpu().numpy()
        if logb is not None and config.get('loss') != 'mae':
            scale = logb.exp().cpu().numpy() * scaler.std
            if probability is None:
                z = (SLOW_MPH - point) / scale
                tail = .5 * np.exp(-np.abs(z))
                probability = np.where(z < 0, tail, 1 - tail)
                method = 'nominal_laplace_cdf'
        diagnostics.add(history, truth, point, scale, probability)
        mask = truth > 0
        err = np.abs(point - truth)
        for row, value in zip(sums, (mask, err * mask, err**2 * mask, truth > 1,
                                    err / np.maximum(truth, 1) * (truth > 1) * 100)):
            row += value.sum(axis=(0, 2), dtype=np.float64)
    if (sums[0] == 0).any() or not np.isfinite(sums).all():
        raise ValueError('Missing observed targets or nonfinite errors')
    report = diagnostics.report()
    intervals = report['nominal_intervals'].get('0.8')
    rows = [dict(minutes=5*(h+1), observed_count=int(n), mae=float(a/n), rmse=float(np.sqrt(sq/n)),
                 mape=ratio(mape, mape_n), nominal_80_coverage=intervals[h]['coverage'] if intervals else None,
                 nominal_80_width_mph=intervals[h]['width_mph'] if intervals else None)
            for h, (n, a, sq, mape_n, mape) in enumerate(sums.T)]
    return dict(model=config['model'], seed=config['seed'], data_kind=config['data_kind'],
                evaluation_source_sha256=source_metadata()['source_sha256'],
                data_sha256=config['data_sha256'], training_source_sha256=config.get('source_sha256'),
                weights_sha256=file_digest(Path(run)/'best.pt'), split=split, split_bounds=bounds, units='mph',
                per_horizon=rows, all_horizon_mae=float(sums[1].sum()/sums[0].sum()),
                all_horizon_rmse=float(np.sqrt(sums[2].sum()/sums[0].sum())),
                uncertainty='Uncalibrated Laplace' if intervals else 'unavailable',
                mape_mask='truth > 1 mph; MAE/RMSE truth > 0', slow_probability_method=method,
                outage=dict(fraction=outage_fraction, seed=outage_seed, sensor_indices=hidden.tolist()),
                **report)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--run', required=True)
    p.add_argument('--data', required=True)
    p.add_argument('--split', choices=['val','test'], default='val')
    p.add_argument('--device', default='cpu', choices=['cpu','cuda'])
    p.add_argument('--outage-fraction', type=float, default=0.)
    p.add_argument('--outage-seed', type=int, default=42)
    a = p.parse_args()
    result = evaluate(a.run, a.data, a.split, a.device, a.outage_fraction, a.outage_seed)
    suffix = f'-outage-{a.outage_fraction}-{a.outage_seed}' if a.outage_fraction else ''
    out = Path(a.run) / f'{a.split}{suffix}-metrics.json'
    out.write_text(json.dumps(result, indent=2, allow_nan=False)+'\n')
    print(f"{out}: MAE {result['all_horizon_mae']:.4f} mph ({result['data_kind']})")
