"""Inexpensive comparators. IdentityMLP is STID-inspired, not a reproduction."""
import math

import torch
from torch import nn


class TemporalLinear(nn.Module):
    def __init__(self, history=12, horizon=12):
        super().__init__()
        self.head = nn.Linear(history * 2, horizon)

    def forward(self, x):
        # Shared weights; use speeds and missingness, without node identities.
        h = x[..., :2].permute(0, 2, 1, 3).flatten(2)
        mean = self.head(h) + x[:, -1, :, 0, None]
        return mean.permute(0, 2, 1), None


class IdentityMLP(nn.Module):
    """Node/calendar identities + residual MLP + Laplace head; no graph mixing."""
    def __init__(self, nodes, width=32, layers=2, history=12, horizon=12):
        super().__init__()
        self.horizon = horizon
        self.history = nn.Linear(history * 2, width)
        self.node = nn.Parameter(torch.randn(nodes, width) * 0.02)
        self.tod = nn.Embedding(288, width)
        self.dow = nn.Embedding(7, width)
        self.blocks = nn.ModuleList([
            nn.Sequential(nn.Linear(4 * width, 4 * width), nn.ReLU(), nn.Dropout(0.1),
                          nn.Linear(4 * width, 4 * width)) for _ in range(layers)
        ])
        self.head = nn.Linear(4 * width, 2 * horizon)

    def forward(self, x):
        h = self.history(x[..., :2].permute(0, 2, 1, 3).flatten(2))
        angle = torch.atan2(x[:, -1, 0, 2], x[:, -1, 0, 3]) % (2 * math.pi)
        tod = torch.round(angle / (2 * math.pi) * 288).long() % 288
        dow = torch.round(x[:, -1, 0, 4] * 6).long().clamp(0, 6)
        z = torch.cat([h, self.node[None].expand_as(h),
                       self.tod(tod)[:, None].expand_as(h), self.dow(dow)[:, None].expand_as(h)], -1)
        for block in self.blocks:
            z = z + block(z)
        out = self.head(z)
        mean = out[..., :self.horizon] + x[:, -1, :, 0, None]
        return mean.permute(0, 2, 1), out[..., self.horizon:].clamp(-4, 3).permute(0, 2, 1)
