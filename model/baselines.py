"""Reference baselines: Historical Average, persistence, and a per-node GRU."""
import numpy as np
import torch
import torch.nn as nn


class GRUBaseline(nn.Module):
    """Shared-weight GRU over each sensor's own history. No spatial information."""

    def __init__(self, in_features=5, d_model=64, horizon=12, **_):
        super().__init__()
        self.inp = nn.Linear(in_features, d_model)
        self.gru = nn.GRU(d_model, d_model, num_layers=2, batch_first=True, dropout=0.1)
        self.head = nn.Linear(d_model, horizon)
        self.horizon = horizon

    def forward(self, x):                              # [B,T,N,F]
        B, T, N, F = x.shape
        last = x[:, -1, :, 0]
        seq = self.inp(x.permute(0, 2, 1, 3).reshape(B * N, T, F))
        out, _ = self.gru(seq)
        mean = self.head(out[:, -1]).view(B, N, -1) + last.unsqueeze(-1)
        return mean.permute(0, 2, 1), None


def persistence_forecast(raw_hist_last, horizon=12):
    """raw_hist_last [B,N] -> [B,P,N] repeat the last observed raw speed."""
    return raw_hist_last.unsqueeze(1).repeat(1, horizon, 1)


class HistoricalAverage:
    """Mean raw speed per (day-of-week, time-of-day) slot, fit on train only."""

    def __init__(self, raw_train, steps_per_day=288, start_dow=0, offset=0):
        self.spd, self.sdow = steps_per_day, start_dow
        T, N = raw_train.shape
        idx = self._slot(np.arange(T) + offset)
        s, c = np.zeros((7 * steps_per_day, N)), np.zeros((7 * steps_per_day, N))
        m = raw_train > 0
        np.add.at(s, idx, np.where(m, raw_train, 0))
        np.add.at(c, idx, m)
        self.table = s / np.maximum(c, 1)
        fallback = raw_train[m].mean()
        self.table[c == 0] = fallback

    def _slot(self, t):
        return (((t // self.spd) + self.sdow) % 7) * self.spd + (t % self.spd)

    def predict(self, global_t0, horizon=12):
        """Forecast for global steps [t0, t0+horizon) -> [P, N]."""
        return self.table[self._slot(global_t0 + np.arange(horizon))]
