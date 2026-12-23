<script>
  import CityStage from '#lib/components/CityStage.svelte';
  import { city, solve, clockOf, STEPS, BRIDGES } from '#lib/city.js';
  import { poster } from '#lib/poster.js';
  import { save } from '#lib/save.js';
  import { hold } from '#lib/hold.js';

  const bridges = BRIDGES.map((b) => ({ name: b.name.split(' ')[0].toLowerCase(), id: city.edges.find((e) => e.bridge === b.name).id }));
  let step = $state(9);
  let match = $state(false);
  let rain = $state(false);
  let against = $state('herd');
  let shut = $state([]);
  let alone = $state(false);
  let printing = $state('');

  const closed = $derived(new Set(shut));
  const now = $derived(solve({ step, match, rain, closed }));
  const side = $derived(alone ? now[against] : now.one);
  const rival = $derived(against === 'herd' ? 'everyone on the same map' : 'drivers spread out alone');
  const change = $derived(now[against].average ? (1 - now.one.average / now[against].average) * 100 : 0);
  const events = $derived([match && 'match night', rain && 'rain', shut.length && `${shut.length} ${shut.length === 1 ? 'street' : 'streets'} shut`].filter(Boolean).join(', '));
  const toggle = (id) => (shut = shut.includes(id) ? shut.filter((x) => x !== id) : [...shut, id]);
  function clear() { shut = []; match = rain = false; step = 9; }

  async function print() {
    printing = '';
    try {
      await save(`nito-zenin-${clockOf(step).replace(':', '')}.png`, await poster({ side: now.one, closed, step, events }));
    } catch { printing = 'not saved, try again'; }
  }
</script>

<svelte:head><title>City · Nito Zenin</title><meta name="description" content="A simulated evening in an invented city. Shut a street, bring rain or a match, and compare drivers on their own with trips routed as one." /></svelte:head>

<main class={['stage', { alone }]}>
  <div class="map"><CityStage {side} {alone} {closed} onroad={toggle} /></div>

  <div class="score" aria-live="polite">
    <b>{side.trips ? side.average.toFixed(1) : '–'}</b>
    <p>minutes a trip<br />{alone ? rival : 'routed as one'}</p>
    {#if now.stranded}<p class="note">{now.stranded} trips cannot cross</p>{/if}
  </div>

  <div class="dock">
    <div class="words">
      <button type="button" aria-pressed={match} onclick={() => { match = !match; if (match) step = 10; }}>match</button>
      <button type="button" aria-pressed={rain} onclick={() => (rain = !rain)}>rain</button>
      {#each bridges as b}
        <button type="button" aria-pressed={closed.has(b.id)} onclick={() => toggle(b.id)}>shut {b.name}</button>
      {/each}
      <button type="button" onclick={clear}>undo</button>
      <button type="button" onclick={print}>print</button>
      <span aria-live="polite">{printing}</span>
    </div>
    <div class="time">
      <output>{clockOf(step)}</output>
      <input type="range" min="0" max={STEPS - 1} bind:value={step} aria-label="Time of the evening" />
    </div>
    <div class="bottom">
      <button type="button" class="big" {@attach hold((v) => (alone = v))} aria-pressed={alone}>hold to be alone</button>
      <p>
        {#if !now.one.trips}every way across is shut.
        {:else}
          {#if Math.abs(change) < 0.5}these trips take the same time either way
          {:else}these trips are {Math.abs(change).toFixed(0)}% {change > 0 ? 'quicker' : 'slower'} as one{/if},
          against <button type="button" class="swap" onclick={() => (against = against === 'herd' ? 'spread' : 'herd')}>{rival}</button>.
        {/if}
        Invented city. Click any street to shut it.
      </p>
    </div>
  </div>
</main>

<style>
  .stage { min-height: 100svh; height: 100svh; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; background: #0B4FD9; color: #FDFDFB; overflow: hidden; transition: background .25s, color .25s; }
  .stage.alone { background: #E5362B; color: #141414; }
  .score { grid-row: 1; display: flex; align-items: flex-end; gap: 20px; flex-wrap: wrap; padding: 60px 24px 0; pointer-events: none; }
  .score b { font: 700 clamp(84px, 16vw, 230px)/.8 var(--g); letter-spacing: -.07em; font-variant-numeric: tabular-nums; }
  .score p { margin: 0; font: 700 clamp(17px, 2vw, 28px)/1.05 var(--g); letter-spacing: -.02em; }
  .score .note { background: #DDEB3A; color: #141414; padding: 2px 8px; }
  .map { grid-row: 2; min-height: 0; padding: 8px 12px; }
  .dock { grid-row: 3; padding: 0 24px 18px; }
  .words { display: flex; flex-wrap: wrap; gap: 6px 20px; }
  button { background: none; border: 0; padding: 0; color: inherit; cursor: pointer; font: 700 18px var(--g); letter-spacing: -.02em; }
  .words button:hover, .swap { text-decoration: underline; text-underline-offset: 5px; }
  .words button[aria-pressed='true'] { background: #DDEB3A; color: #141414; }
  .time { display: flex; align-items: center; gap: 16px; margin: 10px 0; }
  output { font: 700 26px/1 var(--g); font-variant-numeric: tabular-nums; min-width: 3.4em; }
  input { flex: 1; min-width: 0; accent-color: currentColor; }
  .bottom { display: flex; align-items: center; gap: 24px; flex-wrap: wrap; }
  .big { background: currentColor; padding: 0; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; border: 3px solid; }
  .big { background: none; font-size: clamp(20px, 2.6vw, 34px); padding: 10px 20px; }
  .bottom p { margin: 0; flex: 1; min-width: 220px; font: 400 13px/1.5 var(--t); }
  .swap { font: 700 13px var(--t); }
  @media (max-width: 560px) { .score { padding-inline: 16px; } .dock { padding-inline: 16px; } button { font-size: 16px; } .words { gap: 4px 14px; } }
</style>
