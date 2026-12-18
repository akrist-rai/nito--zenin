"""Route a whole network forecast before either ONNX expert runs."""
import hashlib
import json
from pathlib import Path

import numpy as np

from service.runtime import ForecastRuntime

FEATURES = (
    'sin_time', 'cos_time', 'weekend', 'missing', 'latest_missing',
    'mean_speed', 'speed_sd', 'slow_fraction', 'latest_slow_fraction',
    'speed_change', 'mean_abs_change', 'large_drop_fraction',
    'mean_abs_step', 'abrupt_step_fraction',
)

REGIME_FEATURES = FEATURES + (
    'recent_change', 'recent_abs_change', 'recent_onset', 'recent_recovery',
    'persistent_slow', 'relative_loss', 'slow_tail', 'recent_abrupt_drop',
)

SHARED = ('network_id', 'sensor_ids', 'nodes', 'history', 'horizon', 'cadence_seconds',
          'units', 'timezone', 'data_kind', 'data_sha256', 'feature_schema', 'missing_value',
          'has_uncertainty', 'interval_method', 'calibration_status')


def features(raw, calendar, regime=False):
    """Only measurements available at issuance. Ignore differences spanning missing values."""
    mask = raw > 0
    values = raw[mask]
    latest = raw[-1, mask[-1]]
    paired = mask[0] & mask[-1]
    change = (raw[-1] - raw[0])[paired]
    steps = np.abs(np.diff(raw, axis=0))[mask[1:] & mask[:-1]]

    def avg(a):
        return a.mean() if a.size else 0.

    base = np.array([
        calendar[-1, 0], calendar[-1, 1], calendar[-1, 2] > .75,
        1 - mask.mean(), 1 - mask[-1].mean(), avg(values), values.std() if values.size else 0.,
        avg(values < 35), avg(latest < 35), avg(change), avg(np.abs(change)),
        avg(change < -10), avg(steps), avg(steps > 10),
    ], dtype=np.float32)
    if not regime:
        return base

    # Same-site comparisons prevent changing coverage from looking like a queue.
    paired = mask[-4] & mask[-1]
    before, after = raw[-4, paired], raw[-1, paired]
    recent = mask[-4:].all(axis=0)
    delta = after - before
    peak = raw.max(axis=0)[recent]
    loss = 1 - raw[-1, recent] / peak
    step = (raw[-1] - raw[-2])[mask[-1] & mask[-2]]
    return np.asarray([
        *base, avg(delta), avg(np.abs(delta)), avg((before >= 35) & (after < 35)),
        avg((before < 35) & (after >= 35)), avg((raw[-4:, recent] < 35).all(axis=0)),
        avg(loss), np.percentile(latest, 10) if latest.size else 0., avg(step < -10),
    ], dtype=np.float32)


def score(trees, row):
    """Numeric XGBoost binary:logistic trees, base_score=0.5, finite float32 features."""
    margin = 0.
    for tree in trees:
        i = 0
        while len(tree[i]) != 1:
            index, cutoff, left, right = tree[i]
            i = left if row[index] < np.float32(cutoff) else right
        margin += tree[i][0]
    return float(1 / (1 + np.exp(-margin)))


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def shared_metadata(mlp, mamba):
    a, b = mlp.manifest, mamba.manifest
    for k in SHARED:
        if a[k] != b[k]:
            raise ValueError(f'Expert mismatch: {k}')
    if not a['data_sha256'] or a['units'] != 'mph' or not a['has_uncertainty']:
        raise ValueError('Expected tracked mph experts with trained Laplace heads')
    if a['architecture'] not in ('directed_mlp', 'directed_risk', 'identity_mlp', 'local_mlp'):
        raise ValueError('Expected an MLP expert')
    if not b['architecture'].startswith('stmamba') or mlp.max_silent < mamba.max_silent:
        raise ValueError('Invalid Mamba expert or incompatible missingness policy')
    return {k: a[k] for k in SHARED}


class RoutedRuntime(ForecastRuntime):
    """Share the request parser with single experts. Delegate exactly one forward pass."""
    def __init__(self, artifact_dir):
        root = Path(artifact_dir)
        self.manifest = m = json.loads((root / 'manifest.json').read_text())
        if m['schema_version'] != 3 or sha256(root / 'router.json') != m['model_sha256']:
            raise ValueError('Invalid router version or checksum')
        self.gate = g = json.loads((root / 'router.json').read_text())
        policy = g.get('policy', 'xgboost')
        if (policy not in ('xgboost', 'onset_rule') or not 0 <= g['threshold'] <= 1
                or g['features'] not in (list(FEATURES), list(REGIME_FEATURES))
                or (policy == 'onset_rule' and g['features'] != list(REGIME_FEATURES))
                or (policy == 'xgboost' and not g['trees'])):
            raise ValueError('Invalid gate configuration')
        for name in ('mlp', 'mamba'):
            if sha256(root / name / 'manifest.json') != g['expert_manifests'][name]:
                raise ValueError(f'{name} expert manifest checksum mismatch')
        self.mlp, self.mamba = ForecastRuntime(root / 'mlp'), ForecastRuntime(root / 'mamba')
        shared = shared_metadata(self.mlp, self.mamba)
        if any(m[k] != v for k, v in shared.items()) or m['max_silent_fraction'] != self.mlp.max_silent:
            raise ValueError('Router metadata differs from experts')
        self.timezone = self.mlp.timezone

    def select(self, raw, calendar):
        # The original ST-Mamba endpoint requires history at every site.
        silent = ~(raw > 0).any(axis=0)
        if silent.mean() > self.mamba.max_silent:
            return self.mlp, None
        regime = self.gate.get('features') == list(REGIME_FEATURES)
        if self.gate.get('policy') == 'onset_rule':
            paired = (raw[-4] > 0) & (raw[-1] > 0)
            onset = (raw[-4, paired] >= 35) & (raw[-1, paired] < 35)
            value = float(onset.mean()) if onset.size else 0.
        else:
            value = score(self.gate['trees'], features(raw, calendar, regime))
        return (self.mamba if value >= self.gate['threshold'] else self.mlp), value

    def predict_history(self, raw, calendar, observed_at, interval_level):
        expert, value = self.select(raw, calendar)
        result = expert.predict_history(raw, calendar, observed_at, interval_level)
        result['routing'] = dict(
            expert_id=result['model_id'], expert_sha256=result['artifact_sha256'],
            reason='incomplete_history' if value is None else self.gate.get('policy', 'xgboost'),
            mamba_score=value, threshold=self.gate['threshold'],
            required_gain_mph=self.gate['required_gain_mph'])
        result['model_id'] = self.manifest['model_id']
        result['artifact_sha256'] = self.manifest['model_sha256']
        result['warnings'].append('Experimental model selection. Routing scores are uncalibrated.')
        return result
