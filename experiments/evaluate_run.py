"""Evaluate one frozen run, aggregating observed entries rather than batch means."""
import argparse
import json
from pathlib import Path
import numpy as np
import torch
from torch.utils.data import DataLoader
from dataset.traffic_dataset import load_world, make_splits
from train import build_model, file_digest


def evaluate(run, data, split='test', device='cpu'):
    run = Path(run)
    config = json.loads((run / 'config.json').read_text())
    digest = file_digest(data)
    if config.get('data_sha256') != digest:
        raise ValueError('Dataset hash differs from training; re-establish provenance before evaluation')
    world = load_world(data)
    sets, scaler, bounds = make_splits(world, calibration=config.get('calibration_split', False))
    model = build_model(config['model'], world['adj'], config['d_model'], config['layers']).to(device)
    model.load_state_dict(torch.load(run / 'best.pt', map_location=device, weights_only=True))
    model.eval()
    sums = {k: np.zeros(12) for k in ['n','abs','squared','mape','mape_n','covered','width']}
    has_intervals = False
    with torch.inference_mode():
        for x, y in DataLoader(sets[split], batch_size=32):
            mean, logb = model(x.to(device))
            pred = scaler.inverse(mean).cpu().numpy()
            truth = y.numpy()
            mask = truth > 0
            err = np.abs(pred - truth)
            for name, value in [('n', mask), ('abs', err * mask), ('squared', err**2 * mask), ('mape_n', truth > 1), ('mape', err / np.maximum(truth, 1) * (truth > 1) * 100)]:
                sums[name] += value.sum(axis=(0, 2), dtype=np.float64)
            if logb is not None:
                has_intervals = True
                half = -np.log(.2) * logb.exp().cpu().numpy() * scaler.std
                sums['covered'] += ((err <= half) & mask).sum(axis=(0, 2))
                sums['width'] += (2 * half * mask).sum(axis=(0, 2), dtype=np.float64)
    if (sums['n'] == 0).any():
        raise ValueError('No observed targets at a horizon')
    rows = []
    for h in range(12):
        n = sums['n'][h]
        rows.append(dict(minutes=5*(h+1), observed_count=int(n), mae=float(sums['abs'][h]/n), rmse=float(np.sqrt(sums['squared'][h]/n)), mape=float(sums['mape'][h]/sums['mape_n'][h]) if sums['mape_n'][h] else None, nominal_80_coverage=float(sums['covered'][h]/n) if has_intervals else None, nominal_80_width_mph=float(sums['width'][h]/n) if has_intervals else None))
    return dict(model=config['model'], seed=config['seed'], data_kind=str(world.get('data_kind','unknown')), data_sha256=digest, weights_sha256=file_digest(run/'best.pt'), split=split, split_bounds=bounds, units='mph', per_horizon=rows, all_horizon_mae=float(sums['abs'].sum()/sums['n'].sum()), uncertainty='Nominal Laplace intervals only; no calibrated coverage guarantee', mape_mask='truth > 1 mph; MAE/RMSE truth > 0')


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--run', required=True)
    p.add_argument('--data', required=True)
    p.add_argument('--split', choices=['val','test'], default='test')
    p.add_argument('--device', default='cpu', choices=['cpu','cuda'])
    a = p.parse_args()
    result = evaluate(a.run, a.data, a.split, a.device)
    out = Path(a.run) / f'{a.split}-metrics.json'
    out.write_text(json.dumps(result, indent=2, allow_nan=False)+'\n')
    print(f"{out}: MAE {result['all_horizon_mae']:.4f} mph ({result['data_kind']})")
