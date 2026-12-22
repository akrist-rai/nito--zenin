<script lang="ts">
  import '../../styles/apps.css';
  import '../../styles/dark.css';
  import '../../styles/lab.css';
  import {onDestroy, onMount} from 'svelte';
  import {replaceState} from '$app/navigation';
  import LabChart from '#lib/components/LabChart.svelte';
  import LabControls from '#lib/components/LabControls.svelte';
  import {apiBase, docHref, homeHref, plannerHref} from '#lib/links.ts';
  import {ASSUMED_THETA_S, HEADLINE, signedPercent, TEMPERATURE_SWEEP} from '#lib/lab-numbers.ts';
  import {APPROX_MARKER, runLab, shareQuery} from '#lib/labrun.ts';
  import {replaySettings, type ReplayEvent, type ReplayResult} from '#lib/replay.ts';
  import {describe, saving} from '#lib/savings.ts';

  const percent = (v: number) => Math.round(v * 100) + '%';
  const minutes = (v: number) => Math.round(v).toLocaleString('en-IN');
  const signed = (v: number | null) => (v === null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%');
  const names: Record<string, string> = {fastest: 'Fastest (herd)', logit: 'Softmax riders', split: 'Split', periodic: 'Split + learned wait', coordinated: 'Coordinated'};

  let event = $state<ReplayEvent>('delay');
  let demand = $state(36);
  let seed = $state(7);
  let step = $state(13);
  let ready = $state(false);
  let running = $state(false);
  let status = $state('');
  let result = $state<ReplayResult | null>(null);
  let notice = $state<string | null>(null);
  let controller: AbortController | undefined;

  const w = $derived(result?.windows[step]);
  const base = $derived(result?.policies.fastest.history[step]);
  const soft = $derived(result?.policies.logit.history[step]);
  const plan = $derived(result?.policies.coordinated.history[step]);
  const maxPerRoute = $derived(Math.max(1, (result?.demand ?? 36) - Math.floor((result?.demand ?? 36) / 3)));
  const waits = $derived(result && w ? ([['Predicted wait', w.predicted_s], ['Simulated wait', w.wait_s], ['Typical wait model · mean error', result.model.typical_mae_s], ['Learned model · mean error', result.model.replay_mae_s]] as [string, number][]) : []);

  // Keep the chosen window in the address bar so a replay link restores it.
  $effect(() => {
    if (!result || !ready) return;
    // An in-browser (approximate) result is never written into the link: the service would draw something else.
    const query = shareQuery(result, step);
    if (query) replaceState(query, {});
  });

  async function run() {
    controller?.abort();
    const mine = (controller = new AbortController());
    running = true;
    status = 'Running five policies…';
    result = null;
    notice = null;
    try {
      const out = await runLab({event, seed, demand}, {apiBase: apiBase(), signal: mine.signal});
      if (mine.signal.aborted) return;
      result = out.result;
      notice = out.notice;
      status = '';
    } catch (e) {
      if (mine.signal.aborted) return;
      status = (e as Error).message || 'Replay unavailable. Check the local server and try again.';
    } finally {
      if (controller === mine) running = false;
    }
  }

  onMount(() => {
    const s = replaySettings(location.search);
    event = s.event; demand = s.demand; seed = s.seed; step = s.step;
    ready = true;
    run();
  });
  onDestroy(() => controller?.abort());
</script>

<svelte:head>
  <title>Route lab · Nito Zenin</title>
  <meta name="description" content="A synthetic replay: does coordinating routes beat riders choosing for themselves? Two baselines, five policies, simulated traffic only." />
</svelte:head>

<div class="lab" data-sveltekit-reload>
  <header class="site-header">
    <a class="home" href={homeHref()}>Nito Zenin</a>
    <nav aria-label="Route lab" class="site-links">
      <a href={plannerHref()}>planner</a>
      <a href={docHref('route-lab')}>guide</a>
    </nav>
  </header>
  <main>
    <h1>Does coordinating routes beat riders choosing for themselves?</h1>
    <small>Route lab · synthetic network · not real traffic</small>
    <p>Two groups share a junction. We replay the same departures under five ways of choosing routes and compare the total travel time against <strong>two</strong> baselines, because the answer depends on which one you pick.</p>
    <p class="scope" role="note"><strong>Simulated.</strong> One five-route network with invented capacities and a hand-written traffic generator. No real rider, signal or app is involved, and no ride-hailing company is connected. The softmax riders choose with an assumed 30 second temperature that has not been checked against real riders. <a href={docHref('evidence')}>What is and is not shown</a></p>

    <noscript><p class="needsjs" role="note"><strong>This page needs JavaScript to run a replay.</strong> The figures below are fixed results from 40 earlier runs and do not need it.</p></noscript>

    <section class="figures-section" aria-labelledby="two-baselines">
      <h2 id="two-baselines">Two baselines, two answers</h2>
      <div class="figures">
        <div class="figure hero">
          <b>{HEADLINE.vsFastest.saving}%</b>
          <span>less travel time than <strong>everyone taking the fastest route</strong></span>
          <small>Better in {HEADLINE.vsFastest.wins} of {HEADLINE.seeds} seeds. A herd by construction: each group goes down one route together.</small>
        </div>
        <div class="figure">
          <b>{HEADLINE.vsLogit.saving}%</b>
          <span>less travel time than <strong>riders who choose by softmax on travel time</strong> (assumed {ASSUMED_THETA_S} s)</span>
          <small>Better in only {HEADLINE.vsLogit.wins} of {HEADLINE.seeds} seeds: essentially tied.</small>
        </div>
      </div>
      <p>The {HEADLINE.vsFastest.saving}% is measured against the herd baseline only. Against riders who choose for themselves the same runs give {HEADLINE.vsLogit.saving}%, which is why both are shown.</p>
    </section>

    <section class="seeds" aria-labelledby="temperature-sweep">
      <h2 id="temperature-sweep">The softmax comparison depends on an assumed temperature</h2>
      <p>Saving of coordination over softmax riders, averaged over 40 delay runs (seeds 100 to 139, 36 trips per window). The temperature says how sharply riders react to travel time; it has never been measured on real riders.</p>
      <div class="tablewrap">
        <table class="sweep">
          <caption>Saving against softmax riders by assumed temperature, in each Route B scenario, with the number of delay seeds in which coordination was better. Simulated.</caption>
          <thead><tr><th scope="col">Temperature</th><th scope="col">Riders avoid a delay</th><th scope="col">Better in</th><th scope="col">Usual traffic</th><th scope="col">Clear-road shift</th></tr></thead>
          <tbody>
            {#each TEMPERATURE_SWEEP as row (row.theta)}
              <tr class:assumed={row.theta === ASSUMED_THETA_S}>
                <th scope="row">{row.theta} s{row.theta === ASSUMED_THETA_S ? ' (assumed)' : ''}</th>
                <td>{signedPercent(row.delay)}</td><td>{row.wins} of {HEADLINE.seeds}</td><td>{signedPercent(row.none)}</td><td>{signedPercent(row.shift)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <p class="sweep-note">The {HEADLINE.vsLogit.saving}% at the assumed 30 s is in a flat region where coordination and softmax riders are essentially tied (60 s: -0.05%, 15 of 40 seeds; 120 s: +0.06%; 300 s: +0.16%). It is large only if riders react very sharply to travel time (10 s: +2.76%; 5 s: +5.22%). The table does not support a trend. With no delay the saving against softmax riders was {HEADLINE.noDelayVsLogit}%, and with a clear-road shift {HEADLINE.shiftVsLogit}%. At heavy load (90 to 120 trips per window, junction overloaded) it was 7.0% and 8.6% in the same seeds. Reproduce with <code>python -m controllers.replay --start-seed 100 --seeds 40</code>, adding <code>--demand 90</code> or <code>--demand 120</code> for the heavy-load figures. The <a href={docHref('findings')}>guide</a> has the full table.</p>
    </section>

    <section aria-labelledby="run-heading">
      <h2 id="run-heading">Run one replay</h2>
      <p>One run is one draw. These averages are for the default demand and temperature; change either and they change.</p>
      <LabControls bind:event bind:demand bind:seed disabled={!ready || running} onrun={run} onchange={() => { if (!running) { result = null; notice = null; } }} />
      <p id="status" role="status">{status}</p>
      {#if notice}<p class="fallback" role="note"><strong>In-browser replay.</strong> {notice}</p>{/if}
    </section>

    {#if result && w && base && soft && plan}
      <div id="results">
        <section class="totals">
          <div class="headline">
            {#if result.approximate}<p class="approx" role="note" id="approxHeadline"><strong>Approximate, in-browser.</strong> Not the service run.</p>{/if}
            <small>Coordinated routing, 18 minutes of departures, this run only</small>
            <h2 id="vsFastest">{describe(saving(result.policies, 'fastest'))}</h2><p><b>against</b> everyone taking the fastest route (herd baseline)</p>
            <h2 id="vsLogit">{describe(saving(result.policies, 'logit'))}</h2><p><b>against</b> riders who choose by softmax on travel time (assumed {ASSUMED_THETA_S} s)</p>
          </div>
          <table>
            <caption>{#if result.approximate}<strong class="approx" id="approxTable">{APPROX_MARKER}</strong> {/if}Travel time in vehicle-minutes, peak load as a share of capacity, and the saving of each policy against both baselines. A negative saving means more travel time.</caption>
            <thead><tr><th scope="col">Policy</th><th scope="col">All trips</th><th scope="col">Other users</th><th scope="col">Peak</th><th scope="col">vs fastest</th><th scope="col">vs softmax</th></tr></thead>
            <tbody>
              {#each Object.entries(names) as [key, name] (key)}
                {@const p = result.policies[key]}
                <tr class:ours={key === 'coordinated'}>
                  <th scope="row">{name}</th><td>{minutes(p.minutes)}</td><td>{minutes(p.other_minutes)}</td><td>{percent(p.peak)}</td>
                  {#each ['fastest', 'logit'] as b (b)}
                    <td>{key === b ? 'baseline' : signed(saving(result.policies, b, key))}</td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </section>

        <LabChart {result} bind:step />

        <div class="grid">
          <section>
            <h2>Where trips go</h2>
            <p>Routes A and D use the same junction J. Each row counts new participating trips in this window.</p>
            <div class="legend"><span>Fastest</span><span>Softmax riders</span><span>Coordinated</span></div>
            <div id="routes">
              {#each ['A', 'B', 'C', 'D', 'E'] as k (k)}
                <div class="route"><b>{k}</b><div>
                  {#each [base.counts[k] || 0, soft.counts[k] || 0, plan.counts[k] || 0] as n, i (i)}
                    <div><i style:width={percent(n / maxPerRoute)}></i>{n}</div>
                  {/each}
                </div></div>
              {/each}
            </div>
            <p id="junction">Junction J load · {percent(base.usage.J)} with fastest routes, {percent(soft.usage.J)} with softmax riders, {percent(plan.usage.J)} with coordination. {plan.usage.J > 1 ? 'J remains overloaded.' : ''}</p>
          </section>
          <section>
            <h2>Wait model on B</h2>
            <p id="cycle">{result.model.period_s ? `The best recurring pattern repeats every ${result.model.period_s} seconds.` : 'No reliable cycle emerged. Using the typical wait.'}</p>
            <dl id="waits">{#each waits as [title, v] (title)}<dt>{title}</dt><dd>{v.toFixed(1)} s</dd>{/each}</dl>
            <p>This is a supervised fit on synthetic data. It sees arrival times and extra seconds, and the generator's true cycle lies inside the range it searches. It does <strong>not</strong> show that a real signal's timing can be learned from riders or buses. Errors exclude the separate 90 s disruption.</p>
          </section>
        </div>
      </div>
    {/if}

    <details><summary>How to interpret this replay</summary>
      <p>Each policy receives the same departure requests and 54 other trips per window. Each keeps its own congestion history. Peak load includes residual queues. Values above 100% indicate overload.</p>
      <p><b>Fastest:</b> every rider in a group sees the same travel times and takes the lowest, so the whole group moves together. This is a herd by construction. <b>Softmax riders:</b> each rider independently picks a route with probability proportional to exp(−time ÷ 30 s). There is no coordination, and the 30 s is assumed. <b>Split:</b> considers the delay each new trip adds for other users. <b>Split + learned wait:</b> adds a recurring delay estimate. <b>Coordinated:</b> also responds to sudden changes in independent route choices.</p>
      <p>Each assignment stays within 20% of the fastest current risk-adjusted estimate. Later trips can still change the final time. When the avoidance monitor raises a warning, the estimate for B gets a temporary 20 second penalty while delay reports (assumed to arrive four windows late) catch up. The monitor in this demo is the older threshold rule. A sequential detector beat it in a separate simulation but is not in this lab; <a href={docHref('detector')}>see the comparison and its limits</a>.</p>
      <p>This example uses invented trips and capacities. It has no live signals and no connection to a ride-hailing service.</p>
    </details>
  </main>
</div>
