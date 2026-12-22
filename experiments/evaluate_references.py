"""Persistence and train-only time-of-week references on the shared split/windows."""
import argparse
import json
from pathlib import Path

import numpy as np

from dataset.traffic_dataset import load_world, make_splits, time_features
from experiments.legacy.train import file_digest


def evaluate_references(data, split='val', calibration=False):
    world = load_world(data)
    sets, scaler, bounds = make_splits(world, calibration=calibration)
    raw = world['data'][..., 0]
    spd = int(world['steps_per_day'])
    tf = world.get('calendar_features')
    if tf is None:
        tf = time_features(np.arange(len(raw)) + int(world.get('start_slot', 0)), spd, int(world['start_dow']))
    tod = np.rint((np.arctan2(tf[:, 0], tf[:, 1]) % (2 * np.pi)) / (2 * np.pi) * spd).astype(int) % spd
    slots = np.rint(tf[:, 2] * 6).astype(int) * spd + tod
    train_start, train_end = bounds['train']
    train = raw[train_start:train_end]
    sums = np.zeros((7 * spd, raw.shape[1]))
    counts = np.zeros_like(sums)
    np.add.at(sums, slots[train_start:train_end], np.where(train > 0, train, 0))
    np.add.at(counts, slots[train_start:train_end], train > 0)
    table = np.full_like(sums, scaler.mean)
    np.divide(sums, counts, out=table, where=counts > 0)
    totals = {model: np.zeros((5, 12)) for model in ('persistence', 'historical_average')}
    start, end = bounds[split]
    for origin in range(start + 12, end - 12 + 1):
        history = raw[origin - 12:origin]
        # Last observed within the same 12-frame history; never reach across a split.
        last_index = np.where(history > 0, np.arange(12)[:, None], -1).max(axis=0)
        last = history[np.maximum(last_index, 0), np.arange(raw.shape[1])]
        last = np.where(last_index >= 0, last, scaler.mean)
        truth = raw[origin:origin + 12]
        mask, mape_mask = truth > 0, truth > 1
        predictions = {'persistence': np.broadcast_to(last, truth.shape),
                       'historical_average': table[slots[origin:origin + 12]]}
        for model, prediction in predictions.items():
            err = np.abs(prediction - truth)
            totals[model] += np.stack([mask.sum(1), (err * mask).sum(1),
                (err**2 * mask).sum(1), mape_mask.sum(1),
                (err / np.maximum(truth, 1) * mape_mask * 100).sum(1)])
    results = {}
    for model, (n, absolute, squared, mape_n, mape) in totals.items():
        if (n == 0).any():
            raise ValueError('No observed targets at a horizon')
        results[model] = dict(all_horizon_mae=float(absolute.sum() / n.sum()), per_horizon=[
            dict(minutes=5*(h+1), observed_count=int(n[h]), mae=float(absolute[h]/n[h]),
                 rmse=float(np.sqrt(squared[h]/n[h])),
                 mape=float(mape[h]/mape_n[h]) if mape_n[h] else None) for h in range(12)])
    return dict(data_sha256=file_digest(data), data_kind=str(world.get('data_kind', 'unknown')),
                split=split, split_bounds=bounds, windows=len(sets[split]), units='mph',
                persistence='Last observed in 12 input frames; train mean if all missing',
                historical_average='Train-only sensor/time-of-week means; global train mean for unseen slots',
                results=results)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data', required=True)
    parser.add_argument('--output', required=True)
    parser.add_argument('--split', choices=['val', 'test'], default='val')
    parser.add_argument('--calibration-split', action='store_true')
    args = parser.parse_args()
    result = evaluate_references(args.data, args.split, args.calibration_split)
    Path(args.output).write_text(json.dumps(result, indent=2, allow_nan=False) + '\n')
    print({name: value['all_horizon_mae'] for name, value in result['results'].items()})
