<script>
  // One published test network, solved live and drawn on the real streets of its city.
  import { city } from '#lib/streets.js';
  import { load, run } from '#lib/assign.js';
  import ProofStage from './ProofStage.svelte';

  let { data, map: name, state: where, at, look, first = false, children } = $props();
  const PASSES = 10, WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const net = $derived(load(data));
  let map = $state.raw(null), history = $state.raw([]), picked = $state(-1), job = 0;

  const signed = (total) => { const v = (total / net.equilibrium - 1) * 100; return `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`; };
  const pass = $derived(picked < 0 ? history.length - 1 : picked);
  const now = $derived(history[pass]);
  const lost = $derived(!now || now.total > net.equilibrium);
  const done = $derived(history.length === PASSES);

  function start() {
    const mine = ++job, steps = run(net, { passes: PASSES });
    history = []; picked = -1;
    const next = () => {
      if (mine !== job) return;
      const { value, done } = steps.next();
      if (done) return;
      history = [...history, value];
      setTimeout(next, history.length === 1 ? 2600 : 420); // linger on the first pass: it is the allocator as documented, losing
    };
    setTimeout(next, 60);
  }
  /** Start when the poster comes into view, so the reader sees it lose first. */
  const begin = (node) => {
    const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen.disconnect(); city(name).then((m) => { map = m; start(); }); } }, { threshold: 0.35 });
    seen.observe(node);
    return () => { seen.disconnect(); job++; };
  };
</script>

<section class={['sheet', 'paper', { lost }]} {@attach begin}>
  <svelte:element this={first ? 'h1' : 'h2'} class="title" aria-live="polite"><em>{#if now}{signed(now.total)}<small>%</small>{:else}…{/if}</em>{#if !now}placing every trip.{:else if pass === 0}one pass.<br />it loses.{:else}{WORDS[pass + 1]} passes.<br />{lost ? 'still losing.' : 'it wins.'}{/if}</svelte:element>
  <p class="say">{@render children()} this is simulated in your browser, now.</p>
  <p class="key">every pass lifts each trip off its route and places it again. press one to see it</p>
  <ol class="passes">
    {#each { length: PASSES } as _, i}
      <li><button type="button" disabled={i >= history.length} class={{ lost: history[i]?.total > net.equilibrium }} aria-current={i === pass ? 'true' : undefined} aria-label="Pass {i + 1}{history[i] ? `, ${signed(history[i].total)} percent` : ''}" onclick={() => (picked = done && i === PASSES - 1 ? -1 : i)}>{i + 1}</button></li>
    {/each}
  </ol>
  <p class="key">driving time against drivers who already know their best routes</p>
  <ol class="marks">
    <li><span>empty-road routes</span> {signed(net.free)}%</li>
    <li class={{ on: pass === 0 }}><span>one pass, as documented</span> {history[0] ? signed(history[0].total) + '%' : '…'}</li>
    <li class={{ on: pass === PASSES - 1 }}><span>ten passes</span> {done ? signed(history[PASSES - 1].total) + '%' : '…'}</li>
    <li><span>best possible</span> {signed(net.best)}%</li>
  </ol>
  <button type="button" class="big" onclick={start}>run it again</button>
  <div class="plot">
    {#if map}<ProofStage {net} {map} {look} volumes={now?.volumes} />{/if}
    <p class="plate"><strong>{net.name}</strong><span>{where}</span><small>{at}</small></p>
    <p class="legend"><span><i style="background: #0B4FD9"></i>more traffic than at equilibrium</span><span><i style="background: #E5362B"></i>less traffic</span></p>
  </div>
  <p class="credit">streets © OpenStreetMap contributors, © OpenMapTiles.</p>
</section>

<style>
  .passes { display: grid; grid-template-columns: repeat(10, 1fr); gap: 3px; margin: 8px 0 0; padding: 0; list-style: none; }
  .passes li { margin: 0; }
  .passes button { width: 100%; aspect-ratio: 1; padding: 0; border: 0; background: #FDFDFB; color: #141414; font: 700 clamp(13px, min(1.3vw, 2.3svh), 20px)/1 var(--t); }
  .passes .lost { background: #141414; color: #FDFDFB; }
  .passes button:disabled { background: #FDFDFB55; color: inherit; cursor: default; }
  .passes [aria-current], .passes button:not(:disabled):hover { background: #DDEB3A; color: #141414; }
  .marks li { display: flex; justify-content: space-between; border-bottom: 2px dashed; }
  .marks .on span { background: #DDEB3A; }
  .legend { position: absolute; left: 22px; bottom: 18px; margin: 0; background: #F0EDE3; color: #141414; padding: 2px 6px; font: 700 13px/1.5 var(--t); pointer-events: none; }
  .legend span { display: block; } .legend i { display: inline-block; width: 11px; height: 11px; margin-right: 7px; }
  @media (max-width: 1000px) and (orientation: portrait), (max-width: 700px) { .legend { left: 12px; bottom: 12px; font-size: 12px; } }
</style>
