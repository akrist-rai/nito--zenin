"""
Closed-loop traffic world (quasi-static, 5-minute steps).

Reality = background speeds (ground-truth data) slowed down by the load that
OUR routing policy adds. Managed load persists as a decaying queue, so a policy
that herds everyone onto one road makes that road slow for several steps.

    q_t      = decay * q_{t-1} + load_t                (vehicle-equivalents per node)
    speed_t  = base_t / (1 + gain * (q_t / cap)^power)  (BPR-style slowdown)
    tt_i     = len_i / speed_i                          (minutes to cross node i)
"""
import numpy as np

KM_PER_MILE = 1.609344


class TrafficSimulator:
    def __init__(self, dist_km, capacity, decay=0.8, gain=0.9, power=2.0):
        adj = dist_km > 0
        self.len_mi = (np.where(adj, dist_km, np.nan))
        self.len_mi = np.nanmean(self.len_mi, axis=1) / KM_PER_MILE          # mean edge length per node
        self.cap, self.decay, self.gain, self.power = capacity, decay, gain, power
        self.q = np.zeros(len(capacity))

    def reset(self):
        self.q = np.zeros_like(self.q)

    def speeds(self, base):
        return base / (1.0 + self.gain * (self.q / self.cap) ** self.power)

    def step(self, base, loads):
        """loads: [N] vehicles entering each node this step. Returns realised speeds [N]."""
        self.q = self.decay * self.q + loads
        return self.speeds(base)

    def utilisation(self):
        return self.q / self.cap

    def node_minutes(self, speeds):
        return self.len_mi / np.maximum(speeds, 1.0) * 60.0

    def path_minutes(self, path, speeds):
        return float(self.node_minutes(speeds)[list(path)].sum())
