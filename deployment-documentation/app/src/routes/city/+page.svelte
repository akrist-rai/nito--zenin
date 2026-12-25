<script>
  import '#lib/posters.css';
  import CityStage from '#lib/components/CityStage.svelte';
  import { solve, clockOf, STEPS, BRIDGES } from '#lib/evening.js';
  import { open, OVER } from '#lib/kolkata.js';
  import { hold } from '#lib/hold.js';

  let town = $state.raw(null);
  let step = $state(9);
  let match = $state(false), rain = $state(false), alone = $state(false), playing = $state(false);
  let shut = $state.raw(new Set());
  let printing = $state('');

  $effect(() => { let here = true; open().then((t) => here && (town = t)); return () => (here = false); });
  $effect(() => {
    if (!playing) return;
    const id = setInterval(() => { if (step < STEPS - 1) step++; else playing = false; }, 1300);
    return () => clearInterval(id);
  });

  const now = $derived(town && solve(town, { step, match, rain, shut }));
  const side = $derived(now && (alone ? now.herd : now.one));
  const load = (id) => Math.max(...town.spans[id].on.map((i) => side.full[i]));
  const isShut = (id) => town.spans[id].on.every((i) => shut.has(i));
  const bridges = $derived(side ? BRIDGES.map((b) => ({ ...b, load: load(b.id), shut: isShut(b.id) })) : []);
  const others = $derived(town ? [...shut].filter((i) => !town.roads[i].bridge) : []);
  const full = $derived(side ? side.full.filter((v) => v > OVER).length : 0);
  const quicker = (rival) => (1 - now.one.average / rival.average) * 100;
  const than = (v) => (Math.abs(v) < 0.05 ? 'the same as' : `${Math.abs(v).toFixed(1)}% ${v > 0 ? 'quicker' : 'slower'} than`);

  function flip(roads) {
    const next = new Set(shut), all = roads.every((i) => next.has(i));
    for (const i of roads) if (all) next.delete(i); else next.add(i);
    shut = next;
  }
  const road = (i) => flip(town.roads[i].bridge ? town.spans[town.roads[i].bridge].on : [i]);
  function clear() { shut = new Set(); match = rain = playing = false; step = 9; }
  function play() { if (!playing && step === STEPS - 1) step = 0; playing = !playing; }

  async function print() {
    printing = '';
    try {
      const [{ poster }, { save }] = await Promise.all([import('#lib/poster.js'), import('#lib/save.js')]);
      const events = [match && 'match night', rain && 'rain', ...bridges.filter((b) => b.shut).map((b) => `${b.name} shut`), others.length && `${others.length} ${others.length === 1 ? 'street' : 'streets'} shut`].filter(Boolean).join(', ');
      await save(`kolkata-${clockOf(step).replace(':', '')}.png`, await poster({ town, side, alone, shut, match, rain, step, events }));
    } catch { printing = 'not saved, try again'; }
  }
</script>

<svelte:head><title>City · Nito Zenin</title><meta name="description" content="A simulated evening rush on the real streets of Kolkata. Shut a bridge or any street, bring rain or a match, and compare every trip on its own with trips routed as one." /></svelte:head>

<main class={['sheet', { lost: alone }]}>
  <h1 aria-live="polite"><em>{side ? (side.trips ? side.average.toFixed(1) : '–') : '…'}</em>minutes home,<br />{alone ? 'each on their own.' : 'as one.'}</h1>
  <p class="say">
    {#if !side}opening the streets of kolkata.
    {:else if !side.trips}every way home is shut.
    {:else}
      {clockOf(step)}. {side.trips} trips on the real streets.
      {#if alone}each takes the fastest way it knows, and {full || 'no'} {full === 1 ? 'street gets' : 'streets get'} more than {full === 1 ? 'it' : 'they'} can carry.
      {:else}the allocator prices the delay each adds to everyone: {than(quicker(now.herd))} everyone on the same map, {than(quicker(now.spread))} drivers who spread out by themselves.{/if}
    {/if}
    {#if now?.stranded}{now.stranded} trips cannot get home.{/if}
    this is a simulation running in your browser: room, speeds and demand are assumed, and one-way streets are left out.
  </p>
  <p class="key"><i class="over"></i>fuller than it can carry. press any street to shut it</p>
  <ol class="marks">
    {#each bridges as b, i (b.id)}
      <li><button type="button" class={{ full: b.load > OVER, shut: b.shut }} aria-pressed={b.shut} aria-label="Shut {b.name}" onclick={() => flip(town.spans[b.id].on)}><span style="width: {Math.min(1.72, b.load) * 50}%">{i + 1}. {b.name}</span> {b.shut ? 'shut' : `${Math.round(b.load * 100)}%`}</button></li>
    {/each}
    {#each others as i (i)}
      <li class="street"><button type="button" onclick={() => flip([i])}><span>{town.roads[i].name || 'a street without a name'}</span> open it</button></li>
    {/each}
  </ol>
  <div class="time">
    <button type="button" onclick={play} aria-label={playing ? 'Pause the evening' : 'Play the evening'}>{playing ? 'pause' : 'play'}</button>
    <input type="range" min="0" max={STEPS - 1} bind:value={step} oninput={() => (playing = false)} aria-label="Time of the evening" aria-valuetext={clockOf(step)} />
  </div>
  <div class="switches">
    <button type="button" aria-pressed={match} onclick={() => { match = !match; if (match) step = 10; }}>match at eden gardens</button>
    <button type="button" aria-pressed={rain} onclick={() => (rain = !rain)}>rain</button>
    <button type="button" onclick={clear}>clear</button>
    <button type="button" onclick={print}>print it</button>
    <span aria-live="polite">{printing}</span>
  </div>
  <button type="button" class="big" {@attach hold((v) => (alone = v))} aria-pressed={alone}>hold to be alone</button>
  <div class="plot">
    {#if side}<CityStage {town} {side} {alone} {shut} {match} {rain} onroad={road} />{/if}
    <p class="plate"><strong>{clockOf(step)}</strong><span>kolkata</span><small>22°34′N 88°21′E</small></p>
  </div>
  <p class="credit">streets © OpenStreetMap contributors, © OpenMapTiles.</p>
</main>

<style>
  .say { min-height: 7.5em; } /* the button below stays put while it is held */
  .over { background: #DDEB3A; border: 2px solid #141414; }
  .marks li { background: linear-gradient(#FDFDFB55, #FDFDFB55) no-repeat 0 0 / 50% 100%; }
  .marks li::after { content: ''; position: absolute; left: 50%; top: 0; bottom: -3px; border-left: 2px dashed; pointer-events: none; }
  .marks .full span { background: #DDEB3A; }
  .marks .shut span, .marks .shut:hover span { background: none; color: inherit; text-decoration: line-through; }
  .marks .street { background: none; } .marks .street::after { display: none; } .marks .street span { overflow: hidden; text-overflow: ellipsis; text-decoration: line-through; }
  .time { display: flex; align-items: center; gap: 14px; margin-top: 14px; }
  .time button { min-width: 3.1em; padding: 0; background: none; border: 0; text-align: left; font: 700 clamp(15px, min(1.35vw, 2.4svh), 20px)/1.4 var(--g); letter-spacing: -.02em; }
  .time button:hover { text-decoration: underline; text-underline-offset: 4px; }
  input { flex: 1; min-width: 0; height: 24px; margin: 0; appearance: none; background: linear-gradient(currentColor, currentColor) no-repeat 0 50% / 100% 3px; color: inherit; cursor: pointer; }
  input::-webkit-slider-thumb { appearance: none; width: 22px; height: 22px; background: #DDEB3A; border: 3px solid #141414; border-radius: 0; }
  input::-moz-range-thumb { width: 16px; height: 16px; background: #DDEB3A; border: 3px solid #141414; border-radius: 0; }
  @media (max-width: 1000px) and (orientation: portrait), (max-width: 700px) { .say { min-height: 10.5em; } }
</style>
