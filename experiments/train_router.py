"""Fit a request-level XGBoost selector on chronological validation windows only."""
import argparse
import json
import shutil
import tempfile
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import xgboost as xgb

from dataset.traffic_dataset import load_world, make_splits
from service.export import export_run
from service.router import (
    FEATURES,
    REGIME_FEATURES,
    RoutedRuntime,
    features,
    score,
    sha256,
    shared_metadata,
)
from service.runtime import ForecastRuntime
from utils.provenance import source_metadata


@dataclass
class Examples:
    x: np.ndarray
    count: np.ndarray
    fast: np.ndarray
    slow: np.ndarray
    eligible: np.ndarray
    rejected: int
    unlabeled: int


def collect(raw, calendar, mlp, mamba, regime=False):
    """Replay the two frozen exports offline. Store masked absolute error sums."""
    rows = []
    rejected = unlabeled = 0
    for i in range(len(raw) - 23):
        h, y, cal = raw[i:i+12], raw[i+12:i+24], calendar[i:i+12]
        observed = h > 0
        silent = (~observed.any(axis=0)).mean()
        if silent > mlp.max_silent or observed.mean() < .5:
            rejected += 1
            continue
        valid = y > 0
        if not valid.any():
            unlabeled += 1
            continue

        def error(expert):
            point, _, _ = expert.forward(h, cal)
            return np.abs(point - y)[valid].sum(dtype=np.float64)

        eligible = silent <= mamba.max_silent
        fast = error(mlp)
        slow = error(mamba) if eligible else fast
        rows.append((features(h, cal, regime), valid.sum(), fast, slow, eligible))
    if not rows:
        raise ValueError('No scoreable windows')
    arrays = [np.asarray(column) for column in zip(*rows)]
    return Examples(*arrays, rejected, unlabeled)


def flatten_tree(tree):
    # Retain the native yes/no comparison, including at the split point.
    nodes = {}

    def visit(node):
        if 'leaf' in node:
            nodes[node['nodeid']] = [node['leaf']]
        else:
            nodes[node['nodeid']] = [int(node['split'][1:]), node['split_condition'],
                                     node['yes'], node['no']]
            for child in node['children']:
                visit(child)
    visit(tree)
    return [nodes[i] for i in range(len(nodes))]


def fit(data, gain):
    if not np.isfinite(gain) or gain < 0:
        raise ValueError('Required MAE improvement must be finite and nonnegative')
    keep = data.eligible
    x = data.x[keep]
    # Weight by total avoidable cost: a tiny near-tie should have little influence.
    advantage = (data.fast - data.slow - gain * data.count)[keep]
    y = (advantage > 0).astype(int)
    if len(x) < 50 or min((advantage > 0).sum(), (advantage < 0).sum()) < 5:
        raise ValueError('Need more eligible validation windows with both outcomes to fit a router')
    weight = np.abs(advantage)
    model = xgb.XGBClassifier(
        objective='binary:logistic', base_score=.5, n_estimators=40, max_depth=2,
        learning_rate=.08, min_child_weight=4, reg_lambda=3, n_jobs=1, random_state=42)
    model.fit(x, y, sample_weight=weight / weight.mean())
    trees = [flatten_tree(json.loads(t)) for t in model.get_booster().get_dump(dump_format='json')]
    return model, trees


def evaluate(data, scores, threshold, gain):
    """Report performance of the complete policy and the subset allowing both experts."""
    routed = (scores >= threshold) & data.eligible
    need = (data.fast - data.slow) > gain * data.count

    def metrics(mask):
        if not mask.any():
            raise ValueError('No eligible windows for routing evaluation')
        n = int(data.count[mask].sum())
        fast, slow = data.fast[mask], data.slow[mask]
        choices = routed[mask]
        fraction = float(choices.mean())
        mae = float(np.where(choices, slow, fast).sum() / n)
        return dict(windows=int(mask.sum()), targets=n, mlp_calls=int((~choices).sum()),
                    mamba_calls=int(choices.sum()), mamba_fraction=fraction, routed_mae=mae,
                    mlp_mae=float(fast.sum()/n), mamba_when_allowed_mae=float(slow.sum()/n),
                    oracle_mae=float(np.minimum(fast, slow).sum()/n))

    both = metrics(data.eligible)
    f = both['mamba_fraction']
    both['random_same_share_expected_mae'] = (1-f)*both['mlp_mae'] + f*both['mamba_when_allowed_mae']
    both['correct_mamba'] = int((need & routed).sum())
    both['unnecessary_mamba'] = int((~need & routed).sum())
    both['missed_mamba'] = int((need & ~routed).sum())
    return dict(all_scored=metrics(data.count > 0), both_eligible=both,
                forced_mlp=int((~data.eligible).sum()), rejected=data.rejected, unlabeled=data.unlabeled)


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2, allow_nan=False) + '\n')


def train_router(data, mlp_run, mamba_run, output, gain=.1, model_id=None, regime=False):
    model_id = model_id or ('traffic-router-regime' if regime else 'traffic-router-v1')
    data, output = Path(data), Path(output)
    if output.exists():
        raise ValueError('Use a fresh router output directory')
    world = load_world(data)
    digest = sha256(data)
    runs = dict(mlp=Path(mlp_run), mamba=Path(mamba_run))
    configs = {k: json.loads((r/'config.json').read_text()) for k, r in runs.items()}
    sets, _, bounds = make_splits(world, calibration=configs['mlp']['calibration_split'])
    if int(world['steps_per_day']) != 288:
        raise ValueError('Expected five-minute data')
    for cfg in configs.values():
        if cfg['data_sha256'] != digest or cfg['split_bounds'] != {k: list(v) for k, v in bounds.items()}:
            raise ValueError('Both experts must match the dataset and split boundaries')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        root = Path(tmp)/'bundle'
        for key, run in runs.items():
            export_run(run, root/key, cfg_id(configs[key], key), str(world['network_id']),
                       str(world['data_kind']), str(world.get('timezone', 'UTC')), world['sensor_ids'].tolist())
        mlp, mamba = ForecastRuntime(root/'mlp'), ForecastRuntime(root/'mamba')
        shared = shared_metadata(mlp, mamba)
        ds = sets['val']
        raw, cal = ds.raw.numpy(), ds.tf.numpy()
        # Partition rows BEFORE windowing. No target from fitting appears in audit histories.
        cut = int(len(raw)*.75)
        print('Scoring the first 75% of validation with frozen experts...', flush=True)
        train = collect(raw[:cut], cal[:cut], mlp, mamba, regime)
        model, trees = fit(train, gain)
        gate = dict(features=list(REGIME_FEATURES if regime else FEATURES), trees=trees, threshold=.5, required_gain_mph=gain,
                    expert_manifests={k: sha256(root/k/'manifest.json') for k in runs})
        write_json(root/'router.json', gate)
        write_json(root/'manifest.json', dict(
            **shared, schema_version=3, architecture='xgboost_router', model_id=model_id,
            model_sha256=sha256(root/'router.json'), max_silent_fraction=mlp.max_silent,
            experts={k: configs[k]['model'] for k in runs}, validation_status='experimental',
            limitations=['Validation-only selector on a fixed network. No live data or navigation.',
                         'The gate score is cost-weighted and uncalibrated.',
                         'Slow-speed probabilities are available only from experts with a binary head.']))
        router = RoutedRuntime(root)
        print('Checking the final 25% of validation...', flush=True)
        audit = collect(raw[cut:], cal[cut:], mlp, mamba, regime)
        scores = np.array([score(router.gate['trees'], row) for row in audit.x])
        native = model.predict_proba(audit.x)[:, 1]
        np.testing.assert_allclose(scores, native, atol=1e-6)
        np.testing.assert_array_equal(scores >= .5, native >= .5)
        start = bounds['val'][0]
        report = dict(
            data_sha256=digest, source_sha256=source_metadata()['source_sha256'],
            router_sha256=sha256(root/'router.json'), xgboost=xgb.__version__,
            expert_sha256=dict(mlp=mlp.manifest['model_sha256'], mamba=mamba.manifest['model_sha256']),
            features=gate['features'], required_gain_mph=gain, threshold=.5, fit_rows=[start, start+cut],
            audit_rows=[start+cut, bounds['val'][1]], split='val',
            trained_windows=int(train.eligible.sum()),
            positive_labels=int(((train.fast-train.slow) > gain*train.count).sum()),
            max_score_discrepancy=float(np.max(np.abs(scores-native))),
            **evaluate(audit, scores, .5, gain))
        if regime:
            # Same examples, targets and experts for every ablation.
            from dataclasses import replace
            base, _ = fit(replace(train, x=train.x[:, :len(FEATURES)]), gain)
            reference = base.predict_proba(audit.x[:, :len(FEATURES)])[:, 1]
            onset = audit.x[:, REGIME_FEATURES.index('recent_onset')]
            report['comparisons'] = {
                'original_gate': evaluate(audit, reference, .5, gain),
                'onset_rule': evaluate(audit, onset, .02, gain),
            }
        write_json(root/'routing-report.json', report)
        model.save_model(root/'native-xgboost.json')
        root.rename(output)
    return report


def export_onset_rule(source, output):
    """Export the audited 2% onset rule with the exact same two ONNX experts."""
    source, output = Path(source), Path(output)
    router = RoutedRuntime(source)
    report = json.loads((source/'routing-report.json').read_text())
    if report['router_sha256'] != router.manifest['model_sha256'] or 'comparisons' not in report:
        raise ValueError('Expected an audited regime gate')
    gate = dict(router.gate, policy='onset_rule', threshold=.02, trees=[], required_gain_mph=0.)
    output.mkdir(parents=True, exist_ok=False)
    for key in ('mlp', 'mamba'):
        shutil.copytree(source/key, output/key)
    write_json(output/'router.json', gate)
    manifest = dict(router.manifest, model_id='traffic-router-onset',
                    model_sha256=sha256(output/'router.json'), architecture='onset_router')
    write_json(output/'manifest.json', manifest)
    write_json(output/'routing-report.json', dict(
        policy='onset_rule', source_router=report['router_sha256'], router_sha256=manifest['model_sha256'],
        audit_rows=report['audit_rows'], split='val', threshold=.02,
        comparison_gain_mph=report['required_gain_mph'], **report['comparisons']['onset_rule']))
    RoutedRuntime(output)


def cfg_id(cfg, role):
    return cfg.get('name') or f"{role}-{cfg['model']}-seed{cfg['seed']}"


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ('data', 'mlp-run', 'mamba-run', 'output'):
        parser.add_argument('--'+arg, type=Path, required=True)
    parser.add_argument('--gain', type=float, default=.1, help='Required Mamba MAE gain in mph')
    parser.add_argument('--model-id')
    parser.add_argument('--regime', action='store_true', help='Include speed-loss and transition features')
    parser.add_argument('--rule-output', type=Path, help='Also export the 2% onset policy with --regime')
    args = vars(parser.parse_args())
    rule = args.pop('rule_output')
    if rule and not args['regime']:
        parser.error('--rule-output requires --regime')
    print(json.dumps(train_router(**args), indent=2))
    if rule:
        export_onset_rule(args['output'], rule)
