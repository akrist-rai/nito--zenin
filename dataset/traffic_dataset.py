"""
Sliding-window dataset with lazy windowing, observed-only normalisation and
time features.

Input  X: [H, N, F]   F = (z-speed, observed-mask, sin tod, cos tod, day-of-week/6)
Target Y: [P, N]      RAW speed (0 = missing) so metrics/masks stay in real units
"""
import numpy as np
import torch
from torch.utils.data import Dataset

F_IN = 5


class Scaler:
    def __init__(self, mean, std):
        self.mean, self.std = float(mean), float(std)

    @classmethod
    def fit(cls, raw):
        obs = raw[raw > 0]
        if not len(obs) or not np.isfinite(obs).all():
            raise ValueError("Training data must contain finite observed speeds")
        return cls(obs.mean(), obs.std() + 1e-6)

    def transform(self, x):
        return (x - self.mean) / self.std

    def inverse(self, z):
        return z * self.std + self.mean


def time_features(t_idx, steps_per_day=288, start_dow=0):
    """t_idx: int array of global step indices -> [len, 3] (sin tod, cos tod, dow/6)."""
    t_idx = np.asarray(t_idx)
    tod = (t_idx % steps_per_day) / steps_per_day
    dow = ((t_idx // steps_per_day) + start_dow) % 7
    return np.stack([np.sin(2 * np.pi * tod), np.cos(2 * np.pi * tod), dow / 6.0], -1).astype(np.float32)


def split_bounds(T, train=0.7, val=0.1):
    a, b = int(T * train), int(T * round(train + val, 12))
    return {"train": (0, a), "val": (a, b), "test": (b, T)}


class TrafficWindows(Dataset):
    def __init__(self, raw, offset, scaler, steps_per_day=288, start_dow=0, hist=12, horizon=12):
        """raw: [T_split, N] raw speeds of ONE split; offset: global index of its first row."""
        self.hist, self.horizon = hist, horizon
        self.raw = torch.from_numpy(raw.astype(np.float32))
        mask = (self.raw > 0).float()
        z = scaler.transform(self.raw) * mask
        tf = torch.from_numpy(time_features(np.arange(len(raw)) + offset, steps_per_day, start_dow))
        self.sm = torch.stack([z, mask], -1)            # [T, N, 2]
        self.tf = tf                                    # [T, 3]
        self.n = len(raw) - hist - horizon + 1
        if self.n <= 0:
            raise ValueError("Split too short for the window size")

    def __len__(self):
        return self.n

    def __getitem__(self, i):
        sm = self.sm[i:i + self.hist]                                       # [H, N, 2]
        tf = self.tf[i:i + self.hist, None, :].expand(-1, sm.shape[1], -1)  # [H, N, 3]
        return torch.cat([sm, tf], -1), self.raw[i + self.hist:i + self.hist + self.horizon]


def load_world(path):
    with np.load(path, allow_pickle=False) as w:
        world = {k: w[k] for k in w.files}
    raw, adj = world["data"], world["adj"]
    if raw.ndim != 3 or raw.shape[-1] != 1 or adj.shape != (raw.shape[1], raw.shape[1]):
        raise ValueError("Expected data [time,sensor,1] and matching square adjacency")
    if not np.isfinite(raw).all() or (raw < 0).any() or not np.isfinite(adj).all() or (adj < 0).any():
        raise ValueError("Speeds and adjacency must be finite and nonnegative")
    if "sensor_ids" in world:
        ids = world["sensor_ids"]
        if ids.shape != (raw.shape[1],) or len(set(ids.tolist())) != len(ids):
            raise ValueError("Sensor catalog must have one unique ID per node")
    return world


def make_splits(world, hist=12, horizon=12, calibration=False):
    raw = world["data"][..., 0]
    spd, sdow = int(world["steps_per_day"]), int(world["start_dow"])
    if calibration:
        a, b, c = (int(len(raw) * f) for f in (0.6, 0.7, 0.8))
        bounds = {"train": (0, a), "val": (a, b), "cal": (b, c), "test": (c, len(raw))}
    else:
        bounds = split_bounds(len(raw))
    scaler = Scaler.fit(raw[slice(*bounds["train"])])
    start_slot = int(world.get("start_slot", 0))
    sets = {k: TrafficWindows(raw[a:b], a + start_slot, scaler, spd, sdow, hist, horizon) for k, (a, b) in bounds.items()}
    if 'calendar_features' in world:
        tf = np.asarray(world['calendar_features'], dtype=np.float32)
        if tf.shape != (len(raw), 3) or not np.isfinite(tf).all():
            raise ValueError('Invalid calendar features')
        for k, (a, b) in bounds.items():
            sets[k].tf = torch.from_numpy(tf[a:b].copy())
    return sets, scaler, bounds
