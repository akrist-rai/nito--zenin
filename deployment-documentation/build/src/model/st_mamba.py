"""
ST-Mamba: Graph attention (space) x Mamba SSM (time), with a probabilistic
multi-horizon head.

    input  [B, T, N, F]
      -> linear projection + learned node embedding
      -> L x [ GAT over nodes (every timestep)  ->  Mamba over time (every node) ]
      -> last-timestep state -> head -> mean & log-scale for all P horizons

The graph prior mixes the static road adjacency with a state-conditioned
adaptive graph (0.7 / 0.3, as in the original design) and is injected as an
additive bias on the attention logits.

Outputs are in z-score space, shape [B, P, N].
"""
import math

import torch
import torch.nn as nn
import torch.nn.functional as F

from model.mamba_block import MambaBlock


class GraphAttention(nn.Module):
    def __init__(self, d, heads=4, dropout=0.1):
        super().__init__()
        assert d % heads == 0
        self.h, self.hd = heads, d // heads
        self.qkv = nn.Linear(d, 3 * d, bias=False)
        self.out = nn.Linear(d, d)
        self.drop = nn.Dropout(dropout)

    def forward(self, x, bias):                  # x [B,T,N,D]  bias [B,N,N] (log-prior)
        B, T, N, D = x.shape
        q, k, v = self.qkv(x).view(B, T, N, 3, self.h, self.hd).permute(3, 0, 1, 4, 2, 5)
        s = q @ k.transpose(-1, -2) / math.sqrt(self.hd) + bias[:, None, None]
        a = self.drop(F.softmax(s, dim=-1))
        return self.out((a @ v).transpose(2, 3).reshape(B, T, N, D))


class STBlock(nn.Module):
    def __init__(self, d, heads, dropout, use_graph=True, use_mamba=True):
        super().__init__()
        self.use_graph, self.use_mamba = use_graph, use_mamba
        self.n_s, self.n_t = nn.LayerNorm(d), nn.LayerNorm(d)
        self.gat = GraphAttention(d, heads, dropout) if use_graph else None
        self.mamba = MambaBlock(d) if use_mamba else None
        self.drop = nn.Dropout(dropout)

    def forward(self, x, bias):
        if self.use_graph:
            x = x + self.drop(self.gat(self.n_s(x), bias))
        if self.use_mamba:
            B, T, N, D = x.shape
            t = self.n_t(x).permute(0, 2, 1, 3).reshape(B * N, T, D)
            t = self.mamba(t).view(B, N, T, D).permute(0, 2, 1, 3)
            x = x + self.drop(t)
        return x


class STMamba(nn.Module):
    def __init__(self, adj, in_features=5, d_model=32, num_layers=2, heads=4, horizon=12,
                 dropout=0.1, use_graph=True, dynamic_graph=True, use_mamba=True, probabilistic=True,
                 adaptive_emb=False, steps_per_day=288, hist=12, risk=False):
        super().__init__()
        N = adj.shape[0]
        a = torch.as_tensor(adj, dtype=torch.float32) + torch.eye(N)
        self.register_buffer("A_static", a / a.sum(-1, keepdim=True))
        self.horizon, self.probabilistic, self.dynamic = horizon, probabilistic, dynamic_graph and use_graph

        self.inp = nn.Linear(in_features, d_model)
        # STAEformer-style embeddings (v2): time-of-day, day-of-week and a free (time, node) table
        self.adaptive_emb, self.spd = adaptive_emb, steps_per_day
        if adaptive_emb:
            self.tod_emb = nn.Embedding(steps_per_day, d_model)
            self.dow_emb = nn.Embedding(7, d_model)
            self.st_emb = nn.Parameter(torch.randn(hist, N, d_model) * 0.02)
        self.node_emb = nn.Parameter(torch.randn(N, d_model) * 0.1)
        self.graph_q = nn.Linear(d_model, d_model)
        self.graph_scale = nn.Parameter(torch.ones(1))
        self.blocks = nn.ModuleList(
            [STBlock(d_model, heads, dropout, use_graph, use_mamba) for _ in range(num_layers)])
        self.norm = nn.LayerNorm(d_model)
        self.head = nn.Linear(d_model, horizon * (2 if probabilistic else 1))
        self.risk_head = nn.Linear(d_model, horizon) if risk else None

    def graph_bias(self, h):                      # h [B,T,N,D] -> [B,N,N] log-prior
        B, N = h.shape[0], h.shape[2]
        A = self.A_static.expand(B, N, N)
        if self.dynamic:
            q = self.graph_q(h.mean(1))                                      # [B,N,D]
            dyn = torch.softmax(q @ self.node_emb.t(), dim=-1)               # state-conditioned
            A = 0.7 * A + 0.3 * dyn
        return self.graph_scale * torch.log(A + 1e-4)

    def forward(self, x):
        mean, logb, _ = self.forecast(x)
        return mean, logb

    def forecast(self, x):                        # x [B,T,N,F]
        last = x[:, -1, :, 0]                     # last frame z-speed (zero when missing) [B,N]
        h = self.inp(x) + self.node_emb
        if self.adaptive_emb:
            ang = torch.atan2(x[:, :, 0, 2], x[:, :, 0, 3]) % (2 * math.pi)          # [B,T]
            slot = torch.round(ang / (2 * math.pi) * self.spd).long() % self.spd
            dow = torch.round(x[:, :, 0, 4] * 6).long().clamp(0, 6)
            h = h + (self.tod_emb(slot) + self.dow_emb(dow)).unsqueeze(2) + self.st_emb[None, :x.shape[1]]
        bias = self.graph_bias(h)
        for blk in self.blocks:
            h = blk(h, bias)
        features = self.norm(h[:, -1])
        logits = self.risk_head(features).transpose(1, 2) if self.risk_head is not None else None
        out = self.head(features)
        P = self.horizon
        mean = out[..., :P] + last.unsqueeze(-1)  # residual on persistence
        mean = mean.permute(0, 2, 1)
        if not self.probabilistic:
            return mean, None, logits
        logb = out[..., P:].clamp(-4, 3).permute(0, 2, 1)
        return mean, logb, logits


NewtonGraphMamba = STMamba  # backwards-compatible name used in the old README
