"""
Real METR-LA loader -> same npz layout as dataset/synthetic.py.

Files (from the DCRNN release, https://github.com/liuxu77/LargeST or the DCRNN README):
    metr-la.h5 or METR-LA.csv  speed table, 34272 x 207 (timestamps x sensor ids)
    adj_mx.pkl                 (sensor_ids, id_to_idx, weighted adjacency)
    distances_la_2012.csv      from,to,cost (metres)

    python -m dataset.metr_la --h5 metr-la.h5 --adj adj_mx.pkl --dist distances_la_2012.csv
"""
import argparse
import pickle
from pathlib import Path

import numpy as np
import pandas as pd


def build(h5_path, adj_pkl, dist_csv=None, out="data/metr_la.npz", edge_thresh=0.1,
          network_id="metr-la", timezone="America/Los_Angeles"):
    if str(h5_path).endswith(".csv"):                      # e.g. METR-LA.csv from the Zenodo "PEMS-BAY and METR-LA in csv" record
        df = pd.read_csv(h5_path, index_col=0)
        df.index = pd.to_datetime(df.index)
        df.columns = [int(float(c)) for c in df.columns]
        df = df.fillna(0.0)
    else:
        df = pd.read_hdf(h5_path)                          # needs `pip install tables`
    df.index = pd.to_datetime(df.index)
    if not df.index.is_monotonic_increasing or not df.index.is_unique:
        raise ValueError("Timestamps must be unique and increasing")
    if len(df) < 2 or not ((df.index[1:] - df.index[:-1]) == pd.Timedelta(minutes=5)).all():
        raise ValueError("Expected regular five-minute timestamps; repair gaps explicitly")
    ticks = df.index if df.index.tz is None else df.index.tz_convert("UTC")
    if (ticks != ticks.floor("5min")).any():
        raise ValueError("Timestamps must align with five-minute boundaries")
    if not df.columns.is_unique:
        raise ValueError("Duplicate sensor IDs")
    df = df.fillna(0.0)
    data = df.values.astype(np.float32)                    # zeros mark missing readings
    with open(adj_pkl, "rb") as f:
        ids, id_to_idx, adj_w = pickle.load(f, encoding="latin1")
    ids = [int(i) for i in ids]
    cols = [int(c) for c in df.columns]
    if len(set(ids)) != len(ids) or len(set(cols)) != len(cols) or set(cols) != set(ids):
        raise ValueError("Sensor IDs must be unique and match the adjacency catalog")
    if np.shape(adj_w) != (len(ids), len(ids)) or not np.isfinite(adj_w).all() or (np.asarray(adj_w) < 0).any():
        raise ValueError("Invalid adjacency matrix")
    order = [ids.index(c) for c in cols]
    adj_w = np.asarray(adj_w)[np.ix_(order, order)]
    adj = np.where(adj_w > edge_thresh, adj_w, 0).astype(np.float32)
    np.fill_diagonal(adj, 0)

    N = data.shape[1]
    dist = np.zeros((N, N), dtype=np.float32)
    if dist_csv:
        d = pd.read_csv(dist_csv)
        idx = {c: i for i, c in enumerate(cols)}
        for a, b, cost in d.itertuples(index=False):
            if int(a) in idx and int(b) in idx:
                dist[idx[int(a)], idx[int(b)]] = cost / 1000.0
        if not np.isfinite(dist).all() or (dist < 0).any():
            raise ValueError("Invalid directed sensor distances")
    # Sensor distances are metadata, not a validated drivable topology. No invented links.
    dist = np.where(adj > 0, dist, 0.0).astype(np.float32)
    clean = pd.DataFrame(np.where(data == 0, np.nan, data)).ffill().fillna(0.0).values.astype(np.float32)
    calendar = df.index.tz_convert(timezone) if df.index.tz is not None else df.index
    start = pd.Timestamp(calendar[0])
    angle = (calendar.hour * 60 + calendar.minute).to_numpy() / 1440 * 2 * np.pi
    calendar_features = np.stack([np.sin(angle), np.cos(angle), calendar.day_of_week.to_numpy() / 6], -1).astype(np.float32)
    if not np.isfinite(data).all() or (data < 0).any():
        raise ValueError("Speeds must be finite and nonnegative")
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        out, data=data[:, :, None], clean=clean, adj=adj, dist=dist,
        pos=np.zeros((N, 2), np.float32), steps_per_day=np.array(288),
        start_dow=np.array(start.day_of_week),
        start_slot=np.array(start.hour * 12 + start.minute // 5),
        sensor_ids=np.array([str(c) for c in cols]), data_kind=np.array("real"),
        network_id=np.array(network_id), timezone=np.array(timezone),
        start_timestamp=np.array(start.isoformat()), routing_validated=np.array(False),
        calendar_features=calendar_features, timestamps=np.array(df.index.astype(str), dtype=str),
    )
    print(f"saved {out}: data {data.shape}, directed edges {int((adj > 0).sum())}, zeros {np.mean(data == 0):.1%}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--h5", required=True)
    ap.add_argument("--adj", required=True)
    ap.add_argument("--dist", default=None)
    ap.add_argument("--out", default="data/metr_la.npz")
    ap.add_argument("--network-id", default="metr-la")
    ap.add_argument("--timezone", default="America/Los_Angeles", help="Source calendar convention; verify against dataset metadata")
    a = ap.parse_args()
    build(a.h5, a.adj, a.dist, a.out, network_id=a.network_id, timezone=a.timezone)
