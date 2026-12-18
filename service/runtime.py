"""CPU-only serving; deliberately independent of torch and training packages."""
from datetime import timedelta
import hashlib
import json
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
import onnxruntime as ort


class ForecastRuntime:
    def __init__(self, artifact_dir):
        root = Path(artifact_dir)
        self.manifest = json.loads((root / 'manifest.json').read_text())
        m = self.manifest
        if m['schema_version'] not in (1, 2) or m['history'] != 12 or m['horizon'] != 12 or m['cadence_seconds'] != 300:
            raise ValueError('Unsupported artifact schema')
        if not 1 <= m['nodes'] <= 512 or len(m['sensor_ids']) != m['nodes'] or len(set(m['sensor_ids'])) != m['nodes']:
            raise ValueError('Invalid artifact sensor catalog')
        if not np.isfinite(m['scaler']).all() or m['scaler'][1] <= 0:
            raise ValueError('Invalid artifact normalization')
        model = root / 'model.onnx'
        if hashlib.sha256(model.read_bytes()).hexdigest() != m['model_sha256']:
            raise ValueError('Artifact checksum mismatch')
        self.max_silent = m.get('max_silent_fraction', 0.)
        self.risk = m.get('slow_threshold_mph') is not None
        if not 0 <= self.max_silent <= .1 or (m['schema_version'] == 1 and (self.max_silent or self.risk)):
            raise ValueError('Invalid artifact capabilities')
        self.timezone = ZoneInfo(m['timezone'])
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 1
        opts.inter_op_num_threads = 1
        self.session = ort.InferenceSession(str(model), sess_options=opts, providers=['CPUExecutionProvider'])
        if self.session.get_inputs()[0].shape != [1, 12, m['nodes'], 5]:
            raise ValueError('Artifact feature shape mismatch')

        outputs = self.session.get_outputs()
        if len(outputs) != 2 + int(self.risk) or any(o.shape != [1, 12, m['nodes']] for o in outputs):
            raise ValueError('Artifact output shape mismatch')

    def predict(self, request):
        m = self.manifest
        if request.network_id != m['network_id'] or request.sensor_ids != m['sensor_ids']:
            raise ValueError('network_id and ordered sensor_ids must match the model catalog exactly')
        if any(len(row) != m['nodes'] for row in request.speeds):
            raise ValueError(f"Expected speeds shape [12, {m['nodes']}]")
        raw = np.array([[0.0 if v is None else v for v in row] for row in request.speeds], dtype=np.float32)
        calendar = []
        for t in range(12):
            instant = (request.observed_at + timedelta(minutes=5 * (t - 11))).astimezone(self.timezone)
            angle = (instant.hour * 60 + instant.minute) / 1440 * 2 * np.pi
            calendar.append([np.sin(angle), np.cos(angle), instant.weekday() / 6])
        return self.predict_history(raw, np.asarray(calendar, dtype=np.float32), request.observed_at,
                                    request.interval_level)

    def predict_history(self, raw, calendar, observed_at, interval_level):
        observed = raw > 0
        silent = ~observed.any(axis=0)
        if silent.mean() > self.max_silent:
            raise ValueError(f'Fraction of sensors without history exceeds {self.max_silent:.0%}')
        missing = float(1 - observed.mean())
        if missing > 0.5:
            raise ValueError('More than half the history is missing; forecast rejected')
        point, scale, extra = self.forward(raw, calendar)
        return self.response(point, scale, extra, observed_at, interval_level, missing, silent)

    def forward(self, raw, calendar):
        m = self.manifest
        observed = raw > 0
        x = np.zeros((1, 12, m['nodes'], 5), np.float32)
        x[0, ..., 0] = ((raw - m['scaler'][0]) / m['scaler'][1]) * observed
        x[0, ..., 1] = observed
        x[0, ..., 2:] = calendar[:, None, :]
        point, scale, *extra = self.session.run(None, {'features': x})
        if not np.isfinite(point).all() or not np.isfinite(scale).all() or (scale < 0).any():
            raise RuntimeError('Model returned invalid predictions')
        return point[0], scale[0], extra

    def response(self, point, scale, extra, observed_at, interval_level, missing, silent):
        m = self.manifest
        warnings = list(m['limitations'])
        details = {}
        if self.risk:
            risk = extra[0][0]
            if not np.isfinite(risk).all() or np.any((risk < 0) | (risk > 1)):
                raise RuntimeError('Invalid slow-speed probabilities')
            details.update(slow_probability=risk.tolist(), slow_threshold_mph=m['slow_threshold_mph'])
        if self.max_silent:
            details['silent_sensor_ids'] = [s for s, absent in zip(m['sensor_ids'], silent) if absent]
        if silent.any():
            warnings.append('Sensors without history rely on network and calendar patterns. Treat with caution.')
        if missing > 0.1:
            warnings.append('More than 10% of input readings are missing; reliability may degrade.')
        if (point < 0).any() or (point > 150).any():
            warnings.append('Some predicted speeds fall outside the input physical bounds; outputs are not clipped.')
        half = -np.log(1 - interval_level) * scale
        if m['has_uncertainty'] and ((point - half) < 0).any():
            warnings.append('Some nominal interval bounds are negative; intervals are untruncated model outputs.')
        return dict(model_id=m['model_id'], artifact_sha256=m['model_sha256'], network_id=m['network_id'],
                    data_kind=m['data_kind'], observed_at=observed_at,
                    forecast_timestamps=[observed_at + timedelta(minutes=5 * h) for h in range(1, 13)],
                    sensor_ids=m['sensor_ids'], units=m['units'], point=point.tolist(),
                    lower=(point - half).tolist() if m['has_uncertainty'] else None,
                    upper=(point + half).tolist() if m['has_uncertainty'] else None,
                    interval_method=m['interval_method'], nominal_coverage=interval_level if m['has_uncertainty'] else None,
                    input_missing_fraction=missing, warnings=warnings, **details)

    def example(self):
        m = self.manifest
        return dict(model_id=m['model_id'], network_id=m['network_id'], sensor_ids=m['sensor_ids'],
                    observed_at='2012-01-02T08:00:00+00:00', units='mph', interval_level=0.8,
                    speeds=[[round(45 + 5 * np.sin(i / 7 + t / 9), 2) for i in range(m['nodes'])] for t in range(12)])


def load_runtime(artifact_dir):
    root = Path(artifact_dir)
    if json.loads((root / 'manifest.json').read_text()).get('architecture') in ('xgboost_router', 'onset_router'):
        from service.router import RoutedRuntime
        return RoutedRuntime(root)
    return ForecastRuntime(root)
