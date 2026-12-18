"""Measure ONNX Runtime batch-one CPU forward latency with one intra-op thread."""
import argparse
import json
from pathlib import Path
import platform
import time

import numpy as np
import onnxruntime as ort

from service.runtime import ForecastRuntime


def benchmark(artifact, repeats=100):
    if repeats < 1:
        raise ValueError("repeats must be positive")
    start = time.perf_counter()
    runtime = ForecastRuntime(artifact)
    load_ms = 1000 * (time.perf_counter() - start)
    m = runtime.manifest
    features = np.zeros((1, 12, m['nodes'], 5), dtype=np.float32)
    features[..., 1] = 1
    features[..., 3] = 1
    samples = []
    for _ in range(10 + repeats):
        start = time.perf_counter()
        runtime.session.run(None, {'features': features})
        samples.append(1000 * (time.perf_counter() - start))
    return dict(architecture=m['architecture'], weights_sha256=m['source_checkpoint_sha256'],
                model_sha256=m['model_sha256'], onnx_bytes=(Path(artifact)/'model.onnx').stat().st_size,
                cpu=platform.processor() or platform.machine(), onnxruntime=ort.__version__,
                repetitions=repeats, load_ms=load_ms, first_ms=samples[0],
                p50_ms=float(np.median(samples[10:])), p95_ms=float(np.percentile(samples[10:], 95)),
                scope='CPU model execution only, one thread, fixed input, ten warmups')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('artifact', type=Path)
    parser.add_argument('--repeats', type=int, default=100)
    args = parser.parse_args()
    print(json.dumps(benchmark(args.artifact, args.repeats), indent=2))
