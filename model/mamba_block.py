"""
Mamba (selective state-space) block.

Uses the CUDA kernel from `mamba_ssm` when it is installed and the tensor is on
GPU; otherwise falls back to a *real* pure-PyTorch selective scan (sequential
over time, fine for the short windows used here). The old CPU fallback in this
repo did no sequence mixing at all.
"""
import math

import torch
import torch.nn as nn
import torch.nn.functional as F

try:  # optional fast path
    from mamba_ssm import Mamba as _FastMamba
except Exception:  # pragma: no cover
    _FastMamba = None


class MambaBlock(nn.Module):
    def __init__(self, d_model, d_state=4, d_conv=3, expand=1):
        super().__init__()
        d_inner = expand * d_model
        self.d_inner, self.d_state = d_inner, d_state
        self.dt_rank = math.ceil(d_model / 16)

        self.in_proj = nn.Linear(d_model, 2 * d_inner, bias=False)
        self.conv = nn.Conv1d(d_inner, d_inner, d_conv, groups=d_inner, padding=d_conv - 1)
        self.x_proj = nn.Linear(d_inner, self.dt_rank + 2 * d_state, bias=False)
        self.dt_proj = nn.Linear(self.dt_rank, d_inner)
        self.A_log = nn.Parameter(torch.log(torch.arange(1, d_state + 1).float()).repeat(d_inner, 1))
        self.D = nn.Parameter(torch.ones(d_inner))
        self.out_proj = nn.Linear(d_inner, d_model, bias=False)

        dt = torch.exp(torch.rand(d_inner) * (math.log(0.1) - math.log(1e-3)) + math.log(1e-3))
        with torch.no_grad():
            self.dt_proj.bias.copy_(dt + torch.log(-torch.expm1(-dt)))   # inverse softplus

        self._fast = _FastMamba(d_model=d_model, d_state=16, d_conv=4, expand=expand) \
            if _FastMamba is not None else None

    def forward(self, x):                       # x: [B, L, D]
        if self._fast is not None and x.is_cuda:
            return self._fast(x)
        B, L, _ = x.shape
        x, z = self.in_proj(x).chunk(2, dim=-1)
        x = F.silu(self.conv(x.transpose(1, 2))[..., :L].transpose(1, 2))

        dt, Bm, Cm = self.x_proj(x).split([self.dt_rank, self.d_state, self.d_state], dim=-1)
        dt = F.softplus(self.dt_proj(dt))                                   # [B, L, Di]
        A = -torch.exp(self.A_log)                                          # [Di, S]
        dA = torch.exp(dt.unsqueeze(-1) * A)                                # [B, L, Di, S]
        dBx = dt.unsqueeze(-1) * Bm.unsqueeze(2) * x.unsqueeze(-1)          # [B, L, Di, S]

        h = x.new_zeros(B, self.d_inner, self.d_state)
        ys = []
        for t in range(L):                                                  # causal scan
            h = dA[:, t] * h + dBx[:, t]
            ys.append((h * Cm[:, t].unsqueeze(1)).sum(-1))
        y = torch.stack(ys, 1) + x * self.D
        return self.out_proj(y * F.silu(z))
