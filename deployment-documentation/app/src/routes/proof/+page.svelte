<script>
  import { onMount } from 'svelte';
  import { asset } from '$app/paths';
  import NetworkMap from '#lib/components/NetworkMap.svelte';
  import { load, run } from '#lib/assign.js';
  import { save } from '#lib/save.js';
  import anaheim from '#lib/bench/anaheim.json';
  import siouxfalls from '#lib/bench/siouxfalls.json';

  const nets = { anaheim: load(anaheim), siouxfalls: load(siouxfalls) };
  const PASSES = 10;
  let which = $state('anaheim');
  let history = $state.raw([]);
  let failed = $state(false);
  let job = 0;

  const net = $derived(nets[which]);
  const gap = (total) => (total / net.equilibrium - 1) * 100;
  const signed = (v) => `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
  const current = $derived(history.at(-1));
  const losing = $derived(!current || gap(current.total) > 0);

  function start(name = which) {
    which = name;
    const mine = ++job;
    const steps = run(nets[name], { passes: PASSES });
    history = [];
    const next = () => {
      if (mine !== job) return;
      const { value, done } = steps.next();
      if (done) return;
      history = [...history, value];
      // linger on the first pass: it is the allocator as documented, losing
      setTimeout(next, history.length === 1 ? 2400 : 260);
    };
    setTimeout(next, 60);
  }
  onMount(() => { start(); return () => job++; });

  async function download() {
    try {
      const text = await (await fetch(asset('/rebalance.py'))).text();
      await save(window.claude ? 'rebalance.py.txt' : 'rebalance.py', new Blob([text], { type: 'text/plain' }));
    } catch { failed = true; }
  }
</script>

<svelte:head><title>Proof · Nito Zenin</title><meta name="description" content="The Nito Zenin allocator run live on two published test networks, Anaheim and Sioux Falls, and compared with equilibrium." /></svelte:head>

<main class={['proof', { losing }]}>
  <div class="head">
    <p class="number" aria-live="polite">{current ? signed(gap(current.total)) : '…'}<small>%</small></p>
    <h1>
      {#if !current}placing every trip
      {:else if history.length === 1}our allocator, as documented.<br />it loses.
      {:else if history.length < PASSES}now it goes back. pass {history.length}.
      {:else}it goes back, and wins.{/if}
    </h1>
    <p class="vs">driving time against drivers who already know their best routes</p>
  </div>

  <NetworkMap {net} volumes={current?.volumes} />

  <div class="words">
    <button type="button" aria-pressed={which === 'anaheim'} onclick={() => start('anaheim')}>anaheim</button>
    <button type="button" aria-pressed={which === 'siouxfalls'} onclick={() => start('siouxfalls')}>sioux falls</button>
    <button type="button" onclick={() => start()}>again</button>
    <button type="button" onclick={download}>take the python</button>
    <span aria-live="polite">{failed ? 'not saved here: it is in static/rebalance.py' : ''}</span>
  </div>

  <dl>
    <div><dt>empty-road routes</dt><dd>{signed(gap(net.free))}%</dd></div>
    <div><dt>one pass</dt><dd>{history[0] ? signed(gap(history[0].total)) + '%' : '…'}</dd></div>
    <div><dt>with revisits</dt><dd>{history.length === PASSES ? signed(gap(current.total)) + '%' : '…'}</dd></div>
    <div><dt>best possible</dt><dd>{signed(gap(net.best))}%</dd></div>
  </dl>

  <details>
    <summary>an idealised test. read this before quoting it</summary>
    <ul>
      <li>The revisits rank routes by added delay. Keeping the documented ranking gains less.</li>
      <li>Only trips that have not left can be revisited, so requests must be held as a batch.</li>
      <li>Demand is known in advance, every driver follows the route given, and this test builds the candidate routes.</li>
      <li>The delay curve is the dataset's own. Sioux Falls is a debugging network. Anaheim is from 1992.</li>
      <li>Data: <a href="https://github.com/bstabler/TransportationNetworks" target="_blank" rel="noreferrer">Transportation Networks for Research</a>, for academic research only. Anaheim provided by Jeff Ban and Ray Jayakrishnan.</li>
    </ul>
  </details>
</main>

<style>
  .proof { padding: 0 24px 60px; }
  .number { margin: 2vh 0 0; font: 700 clamp(96px, 25vw, 380px)/.8 var(--g); letter-spacing: -.075em; font-variant-numeric: tabular-nums; color: #0B4FD9; white-space: nowrap; transition: color .2s; }
  .losing .number { color: #E5362B; }
  .number small { font-size: .32em; letter-spacing: 0; }
  h1 { margin: 24px 0 0; font: 700 clamp(30px, 5vw, 76px)/.98 var(--g); letter-spacing: -.05em; min-height: 1em; }
  @media (max-width: 700px) { h1 { min-height: 2em; } }
  .vs { font: 400 14px var(--t); margin: 10px 0 24px; }
  .words { display: flex; flex-wrap: wrap; gap: 8px 22px; margin: 18px 0 44px; }
  button { background: none; border: 0; padding: 0; color: var(--ink); cursor: pointer; font: 700 20px var(--g); letter-spacing: -.02em; }
  button:hover { text-decoration: underline; text-underline-offset: 5px; }
  button[aria-pressed='true'] { background: #DDEB3A; }
  dl { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 20px; margin: 0 0 44px; }
  dd { margin: 0; font: 700 clamp(28px, 4.6vw, 70px)/1 var(--g); letter-spacing: -.05em; }
  dt { font: 400 13px var(--t); margin-bottom: 6px; }
  summary { cursor: pointer; font: 700 15px var(--t); }
  details ul { max-width: 70ch; font: 400 14px/1.6 var(--t); padding-left: 18px; }
  @media (max-width: 700px) { .proof { padding-inline: 16px; } dl { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
