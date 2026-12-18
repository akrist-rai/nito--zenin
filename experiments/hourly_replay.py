"""Evaluate the shared hourly policy on an earlier-only reference and later traffic."""

import argparse
import hashlib
import json
from pathlib import Path
import warnings

import numpy as np

from india.adaptive import train


def replay(path, epochs=6, seed=42, outlier_weight=None, mamba_epochs=None):
    with np.load(path, allow_pickle=False) as data:
        if str(data["network_id"]) != "metr-la" or int(data["steps_per_day"]) != 288:
            raise ValueError("Expected the prepared five-minute METR-LA archive")
        # Exclude all test rows and the incomplete final hour.
        count = int(len(data["data"]) * 0.8) // 12
        raw = data["data"][: count * 12, :, 0].reshape(count, 12, -1)
        clocks = data["timestamps"][: count * 12 : 12].astype("datetime64[h]")
        adjacency = data["adj"].astype(np.float32)
        np.fill_diagonal(adjacency, 0)
    observed = raw > 0
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        hourly = np.nanmedian(np.where(observed, raw, np.nan), axis=1) * 1.609344
        hourly[observed.sum(axis=1) < 6] = np.nan
        # Four weeks of reference-only measurements, before any model fitting.
        cut = 28 * 24
        hours = clocks.astype(int) % 24
        ref = np.array([np.nanmedian(hourly[:cut][hours[:cut] == h], axis=0) for h in range(24)])
        free = np.nanpercentile(hourly[:cut], 90, axis=0)
    snapshots = []
    for i in range(cut, count):
        hour = int(hours[i])
        rows = {
            int(k): [
                float(hourly[i, k]),
                0.0,
                float(free[k]),
                float(ref[hour, k]),
                int(observed[i, :, k].sum()),
                float(ref[(hour + 1) % 24, k]),
            ]
            for k in np.flatnonzero(np.isfinite(hourly[i] + free + ref[hour] + ref[(hour + 1) % 24]))
        }
        day = int(clocks[i].astype("datetime64[D]").astype(int))
        snapshots.append(
            dict(
                source_updated=int(clocks[i].astype(int)) * 3600,
                rows=rows,
                hour=hour,
                weekend=int((day + 3) % 7 >= 5),
            )
        )
    pairs = [
        (a, b) for a, b in zip(snapshots, snapshots[1:]) if b["source_updated"] - a["source_updated"] == 3600
    ]
    _, report = train(
        pairs, adjacency, epochs=epochs, seed=seed, outlier_weight=outlier_weight, mamba_epochs=mamba_epochs
    )
    return dict(
        report,
        network="METR-LA",
        units="km/h",
        hourly_pairs=len(pairs),
        reference_hours=cut,
        data_sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
        exclusive_row_end=count * 12,
        time_basis="local wall clock expressed in seconds since 1970, no timezone conversion",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path)
    parser.add_argument("--epochs", type=int, default=6)
    parser.add_argument("--mamba-epochs", type=int, help="Override only the temporal expert budget")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--outlier-weight", type=float)
    args = parser.parse_args()
    print(json.dumps(replay(**vars(args)), indent=2, allow_nan=False))
