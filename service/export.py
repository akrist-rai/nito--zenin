"""Export a trusted local checkpoint; no training or public checkpoint uploads."""
import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch

from experiments.legacy.train import build_model
from utils.provenance import source_metadata
from utils.metrics import SLOW_MPH


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


class ForecastExport(torch.nn.Module):
    def __init__(self, model, mean, std, intervals=True):
        super().__init__()
        self.model, self.mean, self.std = model, mean, std
        self.intervals = intervals

    def forward(self, features):
        if getattr(self.model, 'risk_head', None) is not None:
            point, logb, logits = self.model.forecast(features)
            extra = (logits.sigmoid(),)
        else:
            point, logb = self.model(features)
            extra = ()
        scale = torch.zeros_like(point) if not self.intervals or logb is None else logb.exp() * self.std
        return (point * self.std + self.mean, scale) + extra


def export_run(run, output, model_id, network_id, data_kind, timezone, sensor_ids=None):
    run, output = Path(run), Path(output)
    config = json.loads((run / 'config.json').read_text())
    state = torch.load(run / 'best.pt', map_location='cpu', weights_only=True)
    if any('._fast.' in key for key in state):
        raise ValueError('Legacy GPU/CPU model-switch checkpoint cannot be exported safely; retrain with shared weights')
    if sensor_ids is None:
        if data_kind != 'synthetic' or 'node_emb' not in state:
            raise ValueError('Supply verified ordered sensor IDs for real networks or graph-free models')
        sensor_ids = [f'synthetic-{i:03d}' for i in range(len(state['node_emb']))]
    if len(set(sensor_ids)) != len(sensor_ids) or not sensor_ids:
        raise ValueError('Sensor IDs must be nonempty and unique')
    for key, value in [('sensor_ids', sensor_ids), ('data_kind', data_kind), ('network_id', network_id),
                       ('timezone', timezone)]:
        if key in config and config[key] != value:
            raise ValueError(f'Export {key} disagrees with training')
    if (run / 'progress.json').exists():
        if json.loads((run / 'progress.json').read_text())['best_sha256'] != sha256(run / 'best.pt'):
            raise ValueError('Best weights differ from training record')
    nodes = len(sensor_ids)
    model = build_model(config['model'], np.zeros((nodes, nodes), np.float32),
                        config['d_model'], config['layers']).eval()
    model.load_state_dict(state, strict=True)
    intervals = config.get('loss') != 'mae' and config['model'] not in ('gru', 'linear')
    risk = getattr(model, 'risk_head', None) is not None
    partial = config['model'] in ('directed_risk', 'directed_mlp')
    wrapper = ForecastExport(model, *config['scaler'], intervals=intervals).eval()
    output.mkdir(parents=True, exist_ok=False)
    torch.set_num_threads(2)
    rng = np.random.default_rng(7)
    cases = []
    for missing in (0.0, 0.1, 0.3):
        x = np.zeros((1, 12, nodes, 5), np.float32)
        x[..., 0] = rng.normal(size=(1, 12, nodes))
        x[..., 1] = (rng.random((1, 12, nodes)) >= missing)
        x[..., 0] *= x[..., 1]
        angle = np.arange(12) / 288 * 2 * math.pi
        x[0, :, :, 2] = np.sin(angle)[:, None]
        x[0, :, :, 3] = np.cos(angle)[:, None]
        x[..., 4] = 2 / 6
        cases.append(x)
    if partial:
        outage = cases[0].copy()
        outage[:, :, 0, :2] = 0
        cases.append(outage)
    path = output / 'model.onnx'
    torch.onnx.export(wrapper, torch.from_numpy(cases[0]), str(path), opset_version=17,
                      dynamo=False, input_names=['features'], output_names=['point', 'scale'] + (['slow_probability'] if risk else []))
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.inter_op_num_threads = 1
    session = ort.InferenceSession(str(path), sess_options=opts, providers=['CPUExecutionProvider'])
    differences = []
    with torch.inference_mode():
        for x in cases:
            expected = wrapper(torch.from_numpy(x))
            actual = session.run(None, {'features': x})
            errors = []
            for e, a in zip(expected, actual):
                e = e.numpy()
                if not np.isfinite(a).all():
                    raise ValueError('Nonfinite exported output')
                np.testing.assert_allclose(e, a, rtol=1e-4, atol=1e-3)
                errors.append(float(np.max(np.abs(e - a))))
            differences.append(errors)
    manifest = {
        'schema_version': 2 if risk or partial else 1, 'model_id': model_id, 'network_id': network_id,
        'architecture': config['model'], 'sensor_ids': sensor_ids, 'nodes': nodes,
        'history': 12, 'horizon': 12, 'cadence_seconds': 300, 'units': 'mph',
        'timezone': timezone, 'data_kind': data_kind, 'missing_value': 'null_or_zero',
        'feature_schema': ['z_speed', 'observed_mask', 'sin_time_of_day', 'cos_time_of_day', 'day_of_week_over_6'],
        'scaler': config['scaler'], 'has_uncertainty': intervals,
        'training_source_sha256': config.get('source_sha256'),
        'max_silent_fraction': 0.1 if partial else 0.,
        'slow_threshold_mph': SLOW_MPH if risk else None,
        'interval_method': 'nominal_laplace' if intervals else 'unavailable',
        'calibration_status': 'not_calibrated', 'validation_status': 'synthetic_only' if data_kind == 'synthetic' else 'pending_review',
        'model_sha256': sha256(path), 'source_checkpoint_sha256': sha256(run / 'best.pt'),
        'data_sha256': config.get('data_sha256'),
        **source_metadata(),
        'export_versions': {'torch': str(torch.__version__), 'onnxruntime': ort.__version__, 'numpy': np.__version__},
        'limitations': ['Fixed trained sensor network; no transfer to arbitrary roads.',
                        'No live traffic feed or routing recommendations.',
                        'Intervals are nominal model outputs, not coverage guarantees.',
                        'Zero speed is treated as missing by this legacy feature schema.'],
    }
    if risk:
        manifest['limitations'].append('Slow-speed probabilities are experimental and uncalibrated.')
    if data_kind == 'synthetic':
        manifest['limitations'].insert(0, 'Trained on synthetic data; not validated on METR-LA or real-world traffic.')
    (output / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    (output / 'export-validation.json').write_text(json.dumps({
        'cases': len(cases), 'missing_fractions': [0.0, 0.1, 0.3],
        'max_absolute_errors_by_output': differences, 'silent_sensor_case': partial, 'atol': 0.001, 'rtol': 0.0001,
        'scope': 'Numerical export parity only; not forecasting validation.'}, indent=2) + '\n')
    (output / 'MODEL_CARD.md').write_text(
        f'# {model_id}\n\nArchitecture: {config["model"]}. Data: **{data_kind}**.\n\n'
        'Intended use: educational forecasting and API integration for the registered sensor network.\n\n'
        'Not suitable for real navigation, safety decisions, or claims of congestion reduction.\n\n'
        'This release verifies numerical export parity. See manifest.json for training provenance, '\
        'feature semantics, limitations and hashes; export-validation.json for parity checks. '\
        'Real-data evaluation is not established by exporting a checkpoint.\n')
    return manifest


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--run', required=True)
    p.add_argument('--output', required=True)
    p.add_argument('--model-id', required=True)
    p.add_argument('--network-id', required=True)
    p.add_argument('--data-kind', choices=['synthetic', 'real'], required=True)
    p.add_argument('--timezone', required=True)
    p.add_argument('--sensor-ids', help='JSON array of ordered source sensor IDs')
    a = p.parse_args()
    ids = json.loads(Path(a.sensor_ids).read_text()) if a.sensor_ids else None
    m = export_run(a.run, a.output, a.model_id, a.network_id, a.data_kind, a.timezone, ids)
    print(json.dumps({'model_id': m['model_id'], 'sha256': m['model_sha256']}, indent=2))
