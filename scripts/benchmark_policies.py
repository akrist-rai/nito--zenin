"""Interleaved one-thread CPU time for all eligible windows of the router audit."""

import argparse
import json
import platform
import time
from pathlib import Path

import numpy as np
import onnxruntime

from dataset.traffic_dataset import load_world, make_splits
from service.router import RoutedRuntime, sha256


def benchmark(data, bundles):
    policies = {path.name: RoutedRuntime(path) for path in bundles}
    reports = [json.loads((path / "routing-report.json").read_text()) for path in bundles]
    ref = next(iter(policies.values()))
    a, b = reports[0]["audit_rows"]
    digest = sha256(data)
    for router, report in zip(policies.values(), reports, strict=True):
        if (
            report["split"] != "val"
            or report["audit_rows"] != [a, b]
            or router.manifest["data_sha256"] != digest
            or any(
                getattr(router, role).manifest["model_sha256"] != getattr(ref, role).manifest["model_sha256"]
                for role in ("mlp", "mamba")
            )
        ):
            raise ValueError("Expected matching data, experts and validation windows")
    sets, _, bounds = make_splits(load_world(data))
    start, end = bounds["val"]
    if not start <= a < b <= end:
        raise ValueError("Audit is outside validation")
    raw = sets["val"].raw.numpy()[a - start : b - start]
    cal = sets["val"].tf.numpy()[a - start : b - start]
    engines = {**policies, "mlp": ref.mlp, "mamba": ref.mamba}
    samples = {k: [] for k in engines}
    calls = dict.fromkeys(engines, 0)
    rng = np.random.default_rng(42)
    for i in range(len(raw) - 23):
        h, c = raw[i : i + 12], cal[i : i + 12]
        mask = h > 0
        if (
            mask.mean() < 0.5
            or (~mask.any(axis=0)).mean() > ref.mamba.max_silent
            or not (raw[i + 12 : i + 24] > 0).any()
        ):
            continue
        if not samples["mlp"]:
            for _ in range(5):
                for expert in (ref.mlp, ref.mamba):
                    expert.forward(h, c)
        for name in rng.permutation(list(engines)):
            policy = engines[name]
            tick = time.perf_counter()
            expert = policy.select(h, c)[0] if name in policies else policy
            expert.forward(h, c)
            samples[name].append(1000 * (time.perf_counter() - tick))
            calls[name] += int(expert.manifest["architecture"].startswith("stmamba"))
    for name, report in zip(policies, reports, strict=True):
        if (
            calls[name] != report["both_eligible"]["mamba_calls"]
            or len(samples[name]) != report["both_eligible"]["windows"]
        ):
            raise ValueError("Serving decision counts differ from replay")
    return dict(
        cpu=platform.machine(),
        onnxruntime=onnxruntime.__version__,
        audit_rows=[a, b],
        data_sha256=digest,
        windows=len(samples["mlp"]),
        scope="CPU, single thread, five expert warmups, interleaved selection and forward only",
        policies={
            name: dict(
                mean_ms=float(np.mean(v)),
                p50_ms=float(np.median(v)),
                p95_ms=float(np.percentile(v, 95)),
                mamba_calls=calls[name],
            )
            for name, v in samples.items()
        },
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data", type=Path)
    parser.add_argument("bundles", nargs="+", type=Path)
    args = parser.parse_args()
    print(json.dumps(benchmark(args.data, args.bundles), indent=2))
