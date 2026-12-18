"""Compare saved validation runs without loading torch, raw data or test labels."""
import argparse
import json
from pathlib import Path
from statistics import mean, stdev


def compare(folders):
    groups, protocol = {}, None
    for folder in map(Path, folders):
        cfg = json.loads((folder/'config.json').read_text())
        report = json.loads((folder/'val-metrics.json').read_text())
        key = (report['data_sha256'], report['split_bounds'], report['units'],
               [row['observed_count'] for row in report['per_horizon']])
        if report['split'] != 'val' or report['outage']['fraction'] or (protocol and key != protocol):
            raise ValueError(f'Different validation protocol in {folder}')
        protocol = key
        for field in ('model', 'seed', 'split_bounds', 'data_sha256'):
            if cfg[field] != report[field]:
                raise ValueError(f'Config disagrees with report in {folder}: {field}')
        if (folder/'progress.json').exists():
            progress = json.loads((folder/'progress.json').read_text())
            if progress['best_sha256'] != report['weights_sha256']:
                raise ValueError(f'Stale evaluation in {folder}')
        recipe = dict(model=cfg['model'], loss=cfg.get('loss', 'auto'),
                      sensor_dropout=cfg.get('sensor_dropout', 0.),
                      **{k: cfg.get(k) for k in ('batch', 'd_model', 'layers', 'lr', 'epochs', 'patience',
                                                 'max_train_batches', 'init_sha256', 'source_sha256')})
        group = groups.setdefault(json.dumps(recipe, sort_keys=True), dict(recipe=recipe, seeds={}))
        seed = cfg['seed']
        if seed in group['seeds']:
            raise ValueError(f'Duplicate model recipe and seed in {folder}')
        events = report['below_35_mph'].get('from_50_plus', {})
        group['seeds'][seed] = dict(mae=report['all_horizon_mae'],
            mae_60=report['per_horizon'][-1]['mae'], slow_mae=report['slices']['below_35']['mae'],
            onset_brier=events.get('brier'), weights_sha256=report['weights_sha256'])
    if not groups:
        raise ValueError('Supply at least one run folder')
    common = sorted(set.intersection(*(set(g['seeds']) for g in groups.values())))
    if not common:
        raise ValueError('No common seeds across all recipes')
    base = next(iter(groups.values()))['seeds']
    for group in groups.values():
        rows = group['seeds']
        errors = [rows[s]['mae'] for s in common]
        group.update(mean_mae=mean(errors), sample_sd=stdev(errors) if len(common) > 1 else None,
                     paired_mae_change_vs_first={s: rows[s]['mae'] - base[s]['mae'] for s in common})
    return dict(data_sha256=protocol[0], split_bounds=protocol[1], paired_seeds=common,
                units=protocol[2], comparisons=list(groups.values()))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('runs', nargs='+', type=Path)
    print(json.dumps(compare(parser.parse_args().runs), indent=2, allow_nan=False))
