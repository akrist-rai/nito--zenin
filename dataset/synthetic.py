"""
Synthetic METR-LA-like traffic world.

Used when the real METR-LA files are not available. It reproduces the structure
that matters for spatio-temporal forecasting:
  * a connected road graph (kNN + minimum spanning tree) with distances in km
  * weekday rush hours whose timing shifts along the commute axis (travelling waves)
  * weekend pattern, day-to-day variation
  * random incidents that spread to neighbouring sensors
  * missing readings stored as 0 (random dropouts + multi-hour sensor outages)

NOT real data: results on it must never be quoted as METR-LA results.
"""
import numpy as np
from scipy.sparse.csgraph import minimum_spanning_tree
from scipy.spatial.distance import cdist

STEPS_PER_DAY = 288  # 5-minute sampling


def make_road_graph(n_nodes: int, k: int = 4, seed: int = 0, size_km: float = 25.0):
    rng = np.random.default_rng(seed)
    pos = rng.uniform(0, size_km, size=(n_nodes, 2))
    D = cdist(pos, pos)
    A = np.zeros((n_nodes, n_nodes), dtype=bool)
    nn = np.argsort(D, axis=1)[:, 1:k + 1]
    for i in range(n_nodes):
        A[i, nn[i]] = True
    A |= A.T
    mst = minimum_spanning_tree(D).toarray() > 0
    A |= mst | mst.T          # guarantees a connected graph
    np.fill_diagonal(A, False)
    return pos, A, D


def generate(n_nodes=100, days=60, seed=0, steps_per_day=STEPS_PER_DAY,
             missing_rate=0.015, outages_per_node=2):
    rng = np.random.default_rng(seed)
    pos, A, D = make_road_graph(n_nodes, seed=seed)
    T = days * steps_per_day
    t = np.arange(T)
    hour = ((t % steps_per_day) / steps_per_day * 24)[:, None]
    weekday = (((t // steps_per_day) % 7) < 5)[:, None]

    p = (pos[:, 0] / pos[:, 0].max())[None]           # position on commute axis
    sens = rng.uniform(0.6, 1.2, n_nodes)[None]       # per-sensor susceptibility
    g = lambda h, mu, s: np.exp(-0.5 * ((h - mu) / s) ** 2)

    am = g(hour, 7.6 + 1.2 * p, 1.0)                  # morning wave moves east
    pm = g(hour, 17.2 + 1.0 * (1 - p), 1.2)           # evening wave moves west
    mid = 0.25 * g(hour, 12.5, 2.5)
    weekend = 0.35 * g(hour, 13.5, 3.5)
    day_factor = rng.normal(1.0, 0.12, days).clip(0.7, 1.4)
    day_factor = np.repeat(day_factor, steps_per_day)[:, None]
    demand = np.where(weekday, 0.95 * am + 1.0 * pm + mid, weekend) * sens * day_factor

    incident = np.zeros((T, n_nodes))
    for _ in range(int(days * 3)):
        s, node = rng.integers(0, T - 30), rng.integers(0, n_nodes)
        dur = rng.integers(6, 24)
        incident[s:s + dur, node] += rng.uniform(0.5, 1.0)

    P = A / A.sum(1, keepdims=True)
    rho, c = 0.88, np.zeros(n_nodes)
    cong = np.empty((T, n_nodes))
    drive = demand + incident
    for i in range(T):
        local = rho * c + (1 - rho) * drive[i]
        c = 0.82 * local + 0.18 * (P @ local) + rng.normal(0, 0.012, n_nodes)
        c = np.clip(c, 0, None)
        cong[i] = c

    v0 = rng.uniform(58, 69, n_nodes)[None]
    speed = v0 * (1 - 0.8 * np.tanh(1.5 * cong)) + rng.normal(0, 1.2, (T, n_nodes))
    clean = np.clip(speed, 4.0, 75.0).astype(np.float32)

    data = clean.copy()
    data[rng.random((T, n_nodes)) < missing_rate] = 0.0
    for j in range(n_nodes):
        for _ in range(outages_per_node):
            s = rng.integers(0, T - steps_per_day)
            data[s:s + rng.integers(12, 144), j] = 0.0

    dist_km = np.where(A, D, 0.0).astype(np.float32)
    return {
        "data": data[:, :, None], "clean": clean,
        "adj": A.astype(np.float32), "dist": dist_km, "pos": pos.astype(np.float32),
        "steps_per_day": np.array(steps_per_day), "start_dow": np.array(0),
        "start_slot": np.array(0), "data_kind": np.array("synthetic"),
        "network_id": np.array(f"synthetic-la-{n_nodes}"),
        "sensor_ids": np.array([f"synthetic-{i:03d}" for i in range(n_nodes)]),
    }


def save(path, world):
    np.savez_compressed(path, **world)
