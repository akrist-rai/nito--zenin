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

import numpy as np
import pandas as pd


def build(h5_path, adj_pkl, dist_csv=None, out="data/metr_la.npz", edge_thresh=0.1):
    if str(h5_path).endswith(".csv"):                      # e.g. METR-LA.csv from the Zenodo "PEMS-BAY and METR-LA in csv" record
        df = pd.read_csv(h5_path, index_col=0)
        df.index = pd.to_datetime(df.index)
        df.columns = [int(float(c)) for c in df.columns]
        df = df.fillna(0.0)
    else:
        df = pd.read_hdf(h5_path)                          # needs `pip install tables`
    data = df.values.astype(np.float32)                    # zeros mark missing readings
    with open(adj_pkl, "rb") as f:
        ids, id_to_idx, adj_w = pickle.load(f, encoding="latin1")
    ids = [int(i) for i in ids]
    cols = [int(c) for c in df.columns]
    order = [ids.index(c) for c in cols]
    adj_w = np.asarray(adj_w)[np.ix_(order, order)]
    adj = (adj_w > edge_thresh).astype(np.float32)
    np.fill_diagonal(adj, 0)
    adj = np.maximum(adj, adj.T)

    N = data.shape[1]
    dist = np.zeros((N, N), dtype=np.float32)
    if dist_csv:
        d = pd.read_csv(dist_csv)
        idx = {c: i for i, c in enumerate(cols)}
        for a, b, cost in d.itertuples(index=False):
            if int(a) in idx and int(b) in idx:
                dist[idx[int(a)], idx[int(b)]] = cost / 1000.0
        dist = np.minimum(np.where(dist > 0, dist, np.inf), np.where(dist.T > 0, dist.T, np.inf))
        dist = np.where(np.isinf(dist), 0, dist)
    # route only over edges that have a distance; fall back to 1 km
    dist = np.where(adj > 0, np.where(dist > 0, dist, 1.0), 0.0).astype(np.float32)

    clean = pd.DataFrame(np.where(data == 0, np.nan, data)).ffill().bfill().values.astype(np.float32)
    start = pd.Timestamp(df.index[0])
    np.savez_compressed(
        out, data=data[:, :, None], clean=clean, adj=adj, dist=dist,
        pos=np.zeros((N, 2), np.float32), steps_per_day=np.array(288),
        start_dow=np.array(start.dayofweek),
    )
    print(f"saved {out}: data {data.shape}, edges {int(adj.sum() // 2)}, zeros {np.mean(data == 0):.1%}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--h5", required=True)
    ap.add_argument("--adj", required=True)
    ap.add_argument("--dist", default=None)
    ap.add_argument("--out", default="data/metr_la.npz")
    a = ap.parse_args()
    build(a.h5, a.adj, a.dist, a.out)
