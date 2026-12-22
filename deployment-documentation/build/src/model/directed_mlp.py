"""Direct, masked multi-horizon forecasting with separate incoming/outgoing histories."""
import math

import torch
from torch import nn


def last_observed(speed, mask):
    """[B,N,T] normalized speeds. Return zero (train mean) for an empty history."""
    index = torch.arange(speed.shape[-1], device=speed.device)
    last = (mask * index).amax(-1, keepdim=True).long()
    return torch.gather(speed * mask, -1, last)


def neighbor_history(weights, speed, mask):
    """Row i reads neighbors j. Missing readings contribute neither mass nor speed."""
    mass = weights @ mask
    pooled = (weights @ (speed * mask)) / mass.clamp_min(1e-6)
    return torch.cat([pooled, mass], dim=-1)


class DirectedMLP(nn.Module):
    """One graph aggregation over the full history, followed by shared residual blocks.

    The two supports have independent edge corrections, shared across examples
    and time. Support stays restricted to known links. No batch-sized N x N scores.
    """
    def __init__(self, adj, width=32, layers=2, history=12, horizon=12, graph=True, risk=False):
        super().__init__()
        self.horizon = horizon
        self.graph = graph
        a = torch.as_tensor(adj, dtype=torch.float32).clone()
        a.fill_diagonal_(0)
        if graph:
            self.register_buffer('supports', torch.stack([a, a.T]))
            self.edge_logits = nn.Parameter(torch.zeros_like(self.supports))
        self.node = nn.Parameter(torch.randn(len(a), width) * 0.1)
        self.slot = nn.Embedding(288, width)
        self.day = nn.Embedding(7, width)
        nn.init.normal_(self.slot.weight, std=0.1)
        nn.init.normal_(self.day.weight, std=0.1)
        hidden = width * 2
        features = (6 if graph else 2) * history + 3 * width + 4
        self.project = nn.Linear(features, hidden)
        self.blocks = nn.ModuleList([
            nn.Sequential(nn.Linear(hidden, hidden), nn.SiLU(), nn.Dropout(0.1),
                          nn.Linear(hidden, hidden)) for _ in range(layers)
        ])
        self.head = nn.Linear(hidden, 2 * horizon)
        self.risk_head = nn.Linear(hidden, horizon) if risk else None

    def forward(self, x):
        mean, logb, _ = self.forecast(x)
        return mean, logb

    def forecast(self, x):
        speed, mask = x[..., 0].transpose(1, 2), x[..., 1].transpose(1, 2)
        last = last_observed(speed, mask)
        calendar = x[:, -1, :, 2:]
        angle = torch.atan2(calendar[:, 0, 0], calendar[:, 0, 1])
        slot = torch.round(angle * (288 / (2 * math.pi))).long() % 288
        day = torch.round(calendar[:, 0, 2] * 6).long().clamp(0, 6)
        nodes = self.node[None].expand(x.shape[0], -1, -1)
        features = [(speed - last) * mask, mask, last, calendar, nodes,
                    self.slot(slot)[:, None].expand_as(nodes), self.day(day)[:, None].expand_as(nodes)]
        if self.graph:
            weights = self.supports * self.edge_logits.clamp(-6, 6).exp()
            weights = weights / weights.sum(-1, keepdim=True).clamp_min(1e-6)
            for direction in (0, 1):
                features.append(neighbor_history(weights[direction], speed, mask))
        h = self.project(torch.cat(features, dim=-1))
        for block in self.blocks:
            h = h + block(h)
        delta, logb = self.head(h).split(self.horizon, dim=-1)
        logits = self.risk_head(h).transpose(1, 2) if self.risk_head is not None else None
        return (last + delta).transpose(1, 2), logb.clamp(-4, 3).transpose(1, 2), logits
