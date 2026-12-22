import json
from pathlib import Path

from lib.dia import Dia, hbar, lines
from lib.ui import callout, chip, figure, metrics, snippet, snip, table

DATA = json.loads((Path(__file__).resolve().parents[1] / "data" / "forecast_val.json").read_text())

PAGE = dict(slug="forecasting", title="Forecasting", lede=(
    "Two forecasters share one input contract and one output contract: twelve 5-minute frames in, twelve 5-minute horizons out, "
    "each with a mean speed and a Laplace scale. <strong>ST-Mamba</strong> is the accurate one (graph attention over roads, a "
    "state-space scan over time). <strong>DirectedMLP</strong> is the cheap one. Both ship as ONNX and are served without PyTorch."),
    tags=[chip("measured", "METR-LA validation"), chip("built", "ONNX export"), chip("built", "CPU serving")])


def anatomy():
    d = Dia(1000, 330, "ST-Mamba anatomy", "Input tensor, projection and node embedding, two blocks of graph attention then Mamba, head, residual on last speed.")
    d.chain([("layers", "INPUT", ["[B, 12, N, 5]", "z-speed · mask · time"], "soft"), ("graph", "EMBED", ["Linear(5→32)", "+ node embedding"], "plain"),
             ("route", "GRAPH ATTENTION", ["over roads, every frame", "0.7 static + 0.3 learned"], "acc"), ("clock", "MAMBA SCAN", ["over time, every node", "d_state 4, d_conv 3"], "acc"),
             ("chart", "HEAD", ["last frame → 12 x (μ, b)", "μ += last speed"], "dk")], 70, 100, 900, r=34, room=180)
    d.zone(410, 6, 380, 216, "")
    d.text(500, 22, "x 2 blocks, residual + LayerNorm each", "t-cap", "middle")
    d.text(500, 300, "d_model 32 · 4 heads · 24,793 parameters at N = 207 sensors", "t-sub", "middle")
    return d.svg()


def horizon_chart():
    xs = [5 * (i + 1) for i in range(12)]
    return lines([str(x) for x in xs], [("ST-Mamba", DATA["stmamba"]["mae"], "ln-a"), ("DirectedMLP", DATA["mlp"]["mae"], "ln-b"),
                                        ("persistence", DATA["persistence"]["mae"], "ln-c"), ("hist. average", DATA["historical_average"]["mae"], "ln-d")],
                 ymin=2, ymax=5, xlabel="minutes ahead", ylabel="MAE (mph)", title="Validation MAE by horizon", markers=False, w=760, h=360)


def params_chart():
    return hbar([("two ST blocks", 16064, "acc"), ("node embedding", 6624, ""), ("graph query", 1056, ""), ("head", 792, ""), ("input projection", 192, "mute"), ("final norm + scale", 65, "mute")],
                maxv=19000, label_w=200, w=760, title="Parameters by component", fmt=lambda v: f"{int(v):,}")


def body():
    mae = DATA["stmamba"]["mae"]
    return f"""
{metrics([("2.816", "mph", "ST-Mamba validation MAE over all 12 horizons on METR-LA (persistence 3.850, historical average 4.316)", "measured"),
          ("24,793", "", "parameters at 207 sensors, 2 layers, d_model 32", "built"),
          ("16–23", "ms", "ST-Mamba <code>session.run</code> p50 on CPU; the MLP is 0.26–0.28 ms", "measured"),
          ("587", "KB", "ST-Mamba ONNX file (MLP: 882 KB)", "measured")], dark_first=True)}

<h2>Two models, one contract</h2>
<p>Everything downstream (the API, the allocator inputs, the planner) depends on the contract, not the architecture. Any model that takes the feature tensor below and returns the two output tensors can be dropped into an artifact directory.</p>
{table(["", "Shape", "Contents"],
 [["<strong>Input</strong>", "<code>[1, 12, N, 5]</code>", "channel 0: z-scored speed, zero where missing · 1: observed mask · 2–3: sin and cos of time of day · 4: weekday / 6"],
  ["<strong>Output 1</strong>", "<code>[1, 12, N]</code>", "mean speed for the next 12 five-minute steps, in z-score space (the runtime unscales)"],
  ["<strong>Output 2</strong>", "<code>[1, 12, N]</code>", "Laplace scale b ≥ 0; interval half-width = −ln(1 − level) · b"],
  ["<strong>Output 3</strong> (optional)", "<code>[1, 12, N]</code>", "P(speed &lt; 35 mph) from a risk head, present when the manifest declares <code>slow_threshold_mph</code>"]])}

<h2>ST-Mamba anatomy</h2>
{figure(anatomy(), "One block factorizes the problem: attention decides which roads matter right now, the scan decides what the recent past of each road implies. The head reads only the last frame.", "FIG 5.1")}
<p>Space and time are handled by separate, cheap operators instead of one joint attention over N × 12 tokens. Attention is over N roads (per frame); the scan is linear in the 12 frames (per road).</p>

<h3>1 · The graph prior: static plus learned</h3>
{snippet("model/st_mamba.py", "    def graph_bias(self, h):", "        return self.graph_scale * torch.log(A + 1e-4)",
 "<p>Builds an additive bias for the attention logits. <code>A_static</code> is the row-normalized road adjacency (with self-loops). The learned part is a softmax over similarity between each node's current state (mean over the 12 frames, projected) and a learned node embedding. They are mixed 0.7 / 0.3, turned into a log-prior, and scaled by a learned scalar.</p>",
 "<ul><li>Attention can ignore the map when evidence disagrees, because the prior is a <em>bias</em>, not a mask. A sensor whose neighbors are unrelated this hour can still attend elsewhere.</li><li>The learned half depends on the batch, so the graph is different at 08:00 on a jam than at 03:00.</li><li>The <code>1e-4</code> floor keeps <code>log</code> finite, so a zero-adjacency pair becomes a very negative bias rather than −∞, and gradients stay defined.</li></ul>",
 title="model/st_mamba.py · graph_bias")}

<h3>2 · Attention over roads, every frame at once</h3>
{snippet("model/st_mamba.py", "    def forward(self, x, bias):                  # x [B,T,N,D]  bias [B,N,N] (log-prior)", "        return self.out((a @ v).transpose(2, 3).reshape(B, T, N, D))",
 "<p>Standard multi-head scaled dot-product attention, with the graph bias added to the logits. The frame axis T is folded into the batch dimension of the matmul, so all 12 frames share one kernel launch and the same bias.</p>",
 "<ul><li>The score tensor is <code>[B, 12, 4, N, N]</code> float32: about 8.2 MB per sample at N = 207, and it grows with N². This is why the artifact schema caps nodes at 512 and why networks beyond a few hundred sensors need a sparse variant.</li><li>Because the bias is shared across frames, per-frame graph changes are not modelled; the time axis is the scan's job.</li></ul>",
 title="model/st_mamba.py · GraphAttention.forward")}

<h3>3 · The selective scan, in plain PyTorch</h3>
{snippet("model/mamba_block.py", "        dt, Bm, Cm = self.x_proj(x).split(", "        return self.out_proj(y * F.silu(z))",
 "<p>The state-space recurrence <code>h<sub>t</sub> = exp(Δ<sub>t</sub>·A)·h<sub>t−1</sub> + Δ<sub>t</sub>·B<sub>t</sub>·x<sub>t</sub></code>, read out with <code>C<sub>t</sub></code>. What makes it <em>selective</em>: Δ, B and C are computed from the input at each step, so the block decides per step how much of the past to keep. The loop runs over L = 12 frames, per node, with a state of only 4 values per channel.</p>",
 "<ul><li><strong>Same weights on CPU and GPU.</strong> The file says so in its docstring: there is no optional CUDA kernel path, because a kernel swap would serve different weights from the ones trained.</li><li>The Python loop is 12 iterations, so there is no need for the parallel-scan kernels that make Mamba fast on long sequences, and a fixed-shape export simply unrolls it.</li><li>The dt bias is initialized with the inverse of softplus over a log-uniform range, which gives each channel its own memory length at the start of training.</li></ul>",
 title="model/mamba_block.py · MambaBlock.forward")}

<h3>4 · The head: a residual on the last speed</h3>
{snippet("model/st_mamba.py", "        features = self.norm(h[:, -1])", "        return mean, logb, logits",
 "<p>Only the last frame's state feeds the head. The head emits 24 numbers per node: 12 deltas and 12 log-scales. The mean is <code>delta + last speed</code>, so the network learns a correction to persistence. Log-scales are clamped to [−4, 3] before they become Laplace scales.</p>",
 "<ul><li><strong>The floor is persistence.</strong> The network learns where &quot;same as now&quot; is wrong instead of re-learning the current speed, which is why even the +5 min error (2.119) is well below persistence's (2.628).</li><li>The clamp bounds the interval width, so one bad batch cannot produce a degenerate interval of 0 or infinity. The runtime also rejects negative or non-finite scales.</li><li><code>logits</code> is the optional risk head: P(speed &lt; 35 mph) per horizon, exported as the third ONNX output.</li></ul>",
 title="model/st_mamba.py · STMamba.forecast")}

<h2>Accuracy by horizon</h2>
{figure(horizon_chart(), "Validation MAE on METR-LA, 12 horizons. ST-Mamba is below persistence at every horizon and the gap widens with lead time: +5 min " + f"{mae[0]:.3f} vs 2.628, +60 min {mae[-1]:.3f} vs 4.803. The historical average is flat because it ignores the current state.", "FIG 5.2")}
{table(["Model", "MAE all", "+15 min", "+30 min", "+60 min", "80% interval coverage"],
 [["<strong>ST-Mamba</strong>", f"{DATA['stmamba']['all']:.3f}", f"{DATA['stmamba']['mae'][2]:.3f}", f"{DATA['stmamba']['mae'][5]:.3f}", f"{DATA['stmamba']['mae'][11]:.3f}", f"{sum(DATA['stmamba']['cov80'])/12:.1%}"],
  ["DirectedMLP", f"{DATA['mlp']['all']:.3f}", f"{DATA['mlp']['mae'][2]:.3f}", f"{DATA['mlp']['mae'][5]:.3f}", f"{DATA['mlp']['mae'][11]:.3f}", f"{sum(DATA['mlp']['cov80'])/12:.1%}"],
  ["DirectedMLP + risk head", f"{DATA['risk']['all']:.3f}", f"{DATA['risk']['mae'][2]:.3f}", f"{DATA['risk']['mae'][5]:.3f}", f"{DATA['risk']['mae'][11]:.3f}", f"{sum(DATA['risk']['cov80'])/12:.1%}"],
  ["Persistence", f"{DATA['persistence']['all']:.3f}", f"{DATA['persistence']['mae'][2]:.3f}", f"{DATA['persistence']['mae'][5]:.3f}", f"{DATA['persistence']['mae'][11]:.3f}", "—"],
  ["Historical average", f"{DATA['historical_average']['all']:.3f}", f"{DATA['historical_average']['mae'][2]:.3f}", f"{DATA['historical_average']['mae'][5]:.3f}", f"{DATA['historical_average']['mae'][11]:.3f}", "—"]],
 num_cols=(1, 2, 3, 4, 5), hi=(0,))}
<p>ST-Mamba beats the MLP by 0.135 mph overall (paired interval 0.063–0.202), a real but modest edge, bought with roughly 60–80× the inference latency. Both are over-covering: the nominal 80% interval contains the truth about 84–86% of the time, so intervals are slightly conservative rather than optimistic.</p>
{callout("How to choose", "<p>Use <strong>ST-Mamba</strong> when forecast quality is the product and a 16–23 ms call is fine. Use <strong>DirectedMLP</strong> when a request must stay near 4 ms end to end, when the network is large (no N × N attention) or when you need the risk head. The runtime does not care: it reads the manifest.</p>", "note")}

<h2>DirectedMLP: the cheap forecaster</h2>
<p>One graph aggregation over the full 12-frame history, then two residual MLP blocks, all per node and in one pass. Two supports (the adjacency and its transpose) each carry learned per-edge corrections, so upstream and downstream neighbors contribute differently.</p>
{snippet("model/directed_mlp.py", "def neighbor_history(weights, speed, mask):", "    return torch.cat([pooled, mass], dim=-1)",
 "<p>Each node reads a weighted average of its neighbors' speeds, but only over frames where the neighbor was actually observed. It also returns the <em>mass</em> (how much neighbor evidence there was), so the network can tell a quiet neighborhood from a missing one.</p>",
 "<ul><li>Missing readings contribute neither value nor weight, so a dead sensor next door does not drag a forecast toward zero.</li><li>No batch-sized N × N score matrix exists, which is why this model is flat in memory and fast as N grows.</li></ul>",
 title="model/directed_mlp.py · neighbor_history")}

<h2>Size and cost</h2>
{figure(params_chart(), "Parameter budget of ST-Mamba at N = 207. Two thirds of the weights are the two ST blocks; the node embedding scales with N, everything else does not.", "FIG 5.3")}
{table(["", "ST-Mamba", "DirectedMLP"],
 [["Parameters (N = 207)", "24,793", "131,814"], ["ONNX file", "586,971 B", "881,800 B"], ["<code>session.run</code>, p50", "16.3–22.8 ms", "0.26–0.28 ms"],
  ["Whole HTTP request", "—", "≈ 3.8 ms (validate 0.14, model 0.79, JSON render 2.84)"], ["Memory, full forecast app", "—", "103 MB resident"]],
 caption="Measured on CPU, batch 1, one intra-op thread. Request breakdown is the MLP path.")}
<p>The largest slice of an MLP request is not the model: rendering the response JSON costs more than three times the forward pass. Serialization is the first thing to optimize if latency ever matters.</p>

<h2>From weights to artifact</h2>
<p>Training happens in PyTorch; serving never imports it. <code>python -m service.export</code> traces the model to a fixed-shape, batch-1 ONNX graph, runs a parity check against the PyTorch outputs, and writes a manifest next to it:</p>
{snip('''{
  "schema_version": 2,
  "model_id": "…",
  "network_id": "metr-la",
  "architecture": "stmamba",
  "history": 12, "horizon": 12, "cadence_seconds": 300,
  "nodes": 207,
  "sensor_ids": ["…", "…"],
  "scaler": [mean, std],
  "model_sha256": "…",
  "has_uncertainty": true,
  "interval_method": "laplace",
  "slow_threshold_mph": null,
  "timezone": "IANA zone name",
  "limitations": ["…"]
}''', "json", "manifest.json (abridged)")}
<p>The runtime refuses to start if the file hash, the sensor catalog, the scaler or the tensor shapes disagree with this file (see <a href="serving-api.html">Serving API</a>). An <code>architecture</code> of <code>xgboost_router</code> or <code>onset_router</code> loads a router that chooses between expert artifacts per request; the choice and its reason are returned in the <code>routing</code> field.</p>
{callout("What the numbers do not say", "<p>METR-LA is Los Angeles loop-detector data, 207 sensors. These are validation numbers on that dataset, not a promise for another city. The Indian-city models need their own data and a coverage gate before they are trained (see <a href='data-pipeline.html'>Data pipeline</a>).</p>", "warn")}
"""
