from lib.dia import dotci, hbar, vbar
from lib.ui import callout, chip, figure, metrics, sh, table

PAGE = dict(slug="benchmarks", title="Benchmarks", lede=(
    "Every number in this documentation, with the dataset it came from, the number of runs, and the interval where one exists. "
    "Two kinds of evidence appear and they are never mixed: <strong>measured</strong> on recorded data or real hardware, and "
    "<strong>simulated</strong> in a model the repository defines. A simulated saving is a property of the model, not a field result."),
    tags=[chip("measured", "METR-LA · hardware timings"), chip("simulated", "coordination · detector · herding"), chip("assumed", "rider behavior")])


def herd_chart():
    return vbar([("2 blind|providers", 1.44, "jam"), ("4 blind|providers", 45.01, "jam"), ("8 blind|providers", 201.78, "jam"), ("8 sharing|a ledger", 0.19, "acc")],
                unit="%", w=760, h=340, title="Excess network seconds of providers against one central allocator", ylabel="% worse than the central allocator", fmt=lambda v: f"{v:.2f}")


def saving_chart():
    return hbar([("vs every group on its fastest route", 9.09, ""), ("vs split by capacity", 0.73, "mute"), ("vs logit riders (30 s, assumed)", 0.18, "mute"), ("vs split + learned wait", 0.31, "mute")],
                unit="%", w=760, label_w=310, title="Coordinated saving in vehicle-minutes, delay scenario", maxv=10.5, fmt=lambda v: f"{v:.2f}")


def sens_chart():
    return dotci([("5 s", 5.22, 5.12, 5.33), ("10 s", 2.76, 2.70, 2.82), ("30 s (assumed)", 0.18, 0.13, 0.23, "acc"), ("60 s", -0.05, -0.10, 0.00),
                  ("120 s", 0.06, 0.00, 0.11), ("300 s", 0.16, 0.10, 0.22)], w=760, label_w=190, unit="%", lo=-0.5, hi=5.8, title="Saving against logit riders by temperature")


def body():
    return f"""
{metrics([("9.09", "%", "fewer vehicle-minutes than a herd; better in 40 of 40 paired seeds", "simulated"),
          ("2.816", "mph", "ST-Mamba MAE on METR-LA validation (persistence 3.850)", "measured"),
          ("0", "%", "missed route-avoidance drops for the CUSUM detector at 20 choices per window (the older rule: 34.5%)", "simulated"),
          ("0.84", "ms", "allocator time for 36 trips over 4 links", "measured")], dark_first=True)}
{callout("How to read this page", "<p>Each section states: <strong>what was run</strong> (dataset or scenario), <strong>how many times</strong> (seeds), <strong>what it is compared with</strong>, and a chip. If a result depends on a constant nobody has measured (for example how sharply riders prefer the faster route) the chip is <em>assumed</em> and the sensitivity is shown beside it.</p>")}

<h2>1 · Forecast accuracy</h2>
{table(["Model", "MAE (mph)", "vs persistence"],
 [["<strong>ST-Mamba</strong>", "2.816", "−26.9%"], ["DirectedMLP", "2.952", "−23.3%"], ["DirectedMLP + risk head", "2.937", "−23.7%"], ["Persistence", "3.850", "—"], ["Historical average", "4.316", "+12.1%"]],
 num_cols=(1, 2), caption="METR-LA, 207 loop detectors, validation split, 12 horizons (5–60 min) averaged. ST-Mamba leads the MLP by 0.135 mph, paired interval 0.063–0.202. Per-horizon curves on the Forecasting page.", hi=(0,))}
<p><span class="chip measured">measured</span> Los Angeles highway loop detectors. Not evidence about Indian arterials; there the models need their own archive (21–25 of 72 pairs today).</p>

<h2>2 · Serving cost</h2>
{table(["Quantity", "Value", "Conditions"],
 [["ST-Mamba <code>session.run</code>", "16.3–22.8 ms p50", "CPU, batch 1, one intra-op thread, 207 sensors"], ["DirectedMLP <code>session.run</code>", "0.26–0.28 ms p50", "same"],
  ["MLP HTTP request, total", "≈ 3.8 ms", "validate 0.14 + model 0.79 + JSON render 2.84"], ["Resident memory", "103 MB", "whole forecast app"],
  ["ONNX size", "586,971 B · 881,800 B", "ST-Mamba · DirectedMLP"], ["Allocator, 36 trips", "0.84 ms", "4 links, 4 routes"], ["Allocator, 1,000 trips", "0.4–0.6 s", "the API ceiling"]],
 caption="Hardware timings; your machine will differ. Reproduce with the commands below.")}
<p><span class="chip measured">measured</span> Serialization dominates a small-model request, not the network.</p>

<h2>3 · Does coordination help?</h2>
<p><strong>What was run.</strong> A paired simulation: for each of 40 seeds (100–139, chosen after development on seeds 0–19) the same 36 departure windows and the same incident are replayed under five policies. A seed is the unit; intervals are over seeds.</p>
{figure(saving_chart(), "Saving of the coordinated allocator over each baseline, mean of 40 paired seeds. The 9.09% is against a baseline that herds by construction: every rider in a group is sent to the same fastest route.", "FIG 9.1")}
{table(["Policy", "Ordinary", "Delay", "Clear road"],
 [["Fastest (herd)", "6,477.65", "6,881.24", "6,322.69"], ["Logit riders", "5,985.91", "6,266.73", "6,030.83"], ["Split by capacity", "5,958.45", "6,301.57", "5,964.56"],
  ["Split + learned wait", "5,935.86", "6,274.91", "5,944.13"], ["<strong>Coordinated</strong>", "<strong>5,935.86</strong>", "<strong>6,255.51</strong>", "5,947.48"]],
 num_cols=(1, 2, 3), caption="Vehicle-minutes per scenario, mean of 40 seeds. Lower is better. On a clear road coordination does no harm, but it also gains nothing over splitting.", hi=(4,))}
<h3>The honest part: the gap to rational riders is small and depends on one assumption</h3>
<p>Against riders who already spread out by a logit rule, coordination saves 0.18% at the default 30-second temperature (better in 35 of 40 seeds). That temperature is <em>assumed</em>. Sweeping it:</p>
{figure(sens_chart(), "Saving over logit riders as the assumed temperature changes, 95% interval over 40 seeds. Riders who react sharply to a 5-second gap look nearly herding, and coordination helps a lot; riders who ignore small gaps leave it nothing to fix.", "FIG 9.2")}
<p><span class="chip assumed">assumed</span> No data pins this constant down. Before quoting a saving, say which rider model it is against.</p>

<h2>4 · Herding among providers</h2>
<p><strong>What was run.</strong> A toy network (one fast but small route, one slow but roomy route) and a batch of 100 trips, split evenly among K providers who each optimize for their own riders without seeing the others, against one central allocator and against providers that see each other's sampled trips (a shared ledger with damping and a floor). 40 seeds (0–39); the number is the paired per-seed difference in network seconds.</p>
{figure(herd_chart(), "Excess network seconds against the central allocator, mean of 40 paired seeds. Blind providers get worse as they multiply; sharing a ledger removes almost all of it. This is the argument for a shared allocation layer, in one chart.", "FIG 9.3")}
<p><span class="chip simulated">simulated</span> A two-route toy. It shows the mechanism and its direction; it does not predict a city. The size depends on the network: with both routes at capacity 55 the blind penalty is +3.04% for two providers and +47.28% for four or eight, while the ledger stays within +0.9%.</p>

<h2>5 · Detector and wait learner</h2>
{table(["Result", "New", "Old rule", "Scenario"],
 [["Missed drops at 20 choices per window", "<strong>0%</strong>", "34.5%", "200 change trials per cell, share falls from 0.40 to 0.24 after 40 warm windows"], ["Median detection delay", "<strong>7 windows</strong>", "8", "same"],
  ["False alarms per 40,000 windows", "10.6", "13.9", "stationary runs, no change"], ["Wait-profile MAE", "<strong>1.60 s</strong>", "9.13 s (constant median)", "simulated periodic delay; learner must beat 85% of the constant baseline"]],
 caption="Binomial CUSUM (ShareCusum) against the windowed ShareMonitor; wait learner against a constant median.")}
<p><span class="chip simulated">simulated</span> Both detectors saw identical counts per trial. The detector's advantage is largest at small sample sizes, which is where a real cohort will be.</p>

<h2>6 · Data coverage</h2>
{table(["City", "Pairs collected", "Needed for adaptive models", "Consequence"],
 [["Each Indian city archive", "21–25", "72 (gate tier 3 needs 48 over all day-parts)", "serves the historical profile; no adaptive claims"]], num_cols=(1,))}
<p><span class="chip measured">measured</span> Counted from the saved archive. The gap closes with continued collection, not with code.</p>

<h2>Reproduce</h2>
{sh('''python -m pytest tests                                   # unit and integration tests
python -m experiments.benchmark_onnx                      # §2 latency, batch 1, one thread
python -m experiments.evaluate_run --run runs/<run> --data data/metr_la.npz --split val   # §1
python -m experiments.detector_compare                    # §5 CUSUM vs windowed monitor
python -m experiments.herding_providers                   # §4 provider herding toy
python -m experiments.logit_sensitivity                   # §3 temperature sweep
python -m experiments.stack_ladder                        # forecaster combiner ladder
curl 'http://127.0.0.1:8000/api/coordination/replay?demand=36&event=delay&seed=100'   # one paired seed
cd nito-zenin && bun test                                 # web tier''', "commands")}
<p>The repository pins its public numbers in <code>content/data/numbers.json</code> and checks them against their sources in <code>tests/test_site_numbers.py</code>, so published figures do not drift silently.</p>
"""
