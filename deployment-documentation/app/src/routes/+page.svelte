<script>
  import { onMount, untrack } from 'svelte';
  import { asset, resolve } from '$app/paths';
  import hours from '../../../../green/spread.json';
  import leave from '../../../../green/leave.json';
  import signals from '../../../../green/results.json';
  import Lockup from '#lib/components/Lockup.svelte';
  import { dots } from '#lib/landing/dots.js';
  import { open as openRiver, plan, TRIPS } from '#lib/landing/river.js';
  import { hold } from '#lib/hold.js';

  let main;
  let scene = $state('hold');
  let progress = $state(0);
  // what the dots read on every frame
  const jam = (list, name) => Math.round([list.find((r) => r.name === name).jam].flat()[0]);
  const main_ = signals.rows.filter((r) => r.group === 'main'), old = jam(main_, 'Police plan'), full = jam(signals.steps, 'everything');
  const stage = { scene: 'hold', top: 0, plots: {}, jammed: [`${old}%`, `${full}%`] };

  // hold: the jam becomes one
  let held = $state(false), peek = $state(false), touched = false;
  const one = $derived(held || peek);
  const set = (v) => { touched = true; peek = false; held = v; };

  // spread: one hour of trips in a city, each for itself or spread out. Scrolling or holding changes the map
  const cities = [['bengaluru', '12°58′N 77°36′E'], ['delhi', '28°37′N 77°13′E'], ['hyderabad', '17°23′N 78°29′E'], ['chennai', '13°05′N 80°16′E'], ['mumbai', '19°04′N 72°53′E']].map(([name, at]) => {
    const [each, shared] = ['map', 'shared'].map((how) => hours[name].find((r) => r.trips === 20000 && r.how === how));
    return { name, at, before: Math.round(each.full), after: Math.round(shared.full), time: Math.round((1 - shared.hours / each.hours) * 100) };
  });
  let city = $state.raw(cities[0]), near = $state(false);
  let other = $state(false);
  const jammed = $derived(scene !== 'spread' || progress < 0.5 !== other);

  // river: first every trip for itself, then the allocator. Any bridge can be shut
  let town = $state.raw(null), shut = $state.raw([]), flip = $state(false);
  const alone = $derived(scene === 'river' && progress < 0.42 !== flip);
  const ways = $derived(town && plan(town, shut));
  const north = $derived(town ? town.bridges.map(([name], i) => ({ name, alone: ways.alone.full[i], one: ways.one.full[i] })).reverse() : []);
  const load = (b) => (alone ? b.alone : b.one);
  const worst = $derived(north.length ? north.reduce((a, b) => (load(b) > load(a) ? b : a)) : { name: 'one' });
  const usable = $derived(north.length - shut.length), idle = $derived(north.filter((b) => b.alone < 0.5 && !shut.includes(b.name)).length);
  const saved = $derived(ways ? (1 - ways.one.minutes / ways.alone.minutes) * 100 : 0);
  const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
  const toggle = (name) => { if (name) shut = shut.includes(name) ? shut.filter((n) => n !== name) : usable > 1 ? [...shut, name] : shut; };
  $effect.pre(() => { Object.assign(stage, { town, ways, alone }); });
  $effect(() => { if (near && !town) openRiver().then((v) => (town = v)); });

  // time and signal: the dots spell it, scrolling or holding changes it
  let later = $state(false), watch = $state(false);
  const shared = $derived(scene === 'time' && progress > 0.45 !== later);
  const watching = $derived(scene === 'signal' && progress > 0.45 !== watch);
  $effect.pre(() => { Object.assign(stage, { one, shared, watching }); });

  function look() {
    const h = innerHeight;
    let now;
    for (const el of main.querySelectorAll('section')) if (!now || el.getBoundingClientRect().top <= h / 2) now = el;
    const box = now.getBoundingClientRect(), frame = now.firstElementChild.getBoundingClientRect();
    stage.scene = scene = now.dataset.scene;
    stage.top = frame.top - main.querySelector('.stage').getBoundingClientRect().top;
    progress = Math.round(Math.max(0, Math.min(1, -box.top / Math.max(1, box.height - frame.height))) * 200) / 200;
    if (scene !== 'hold') { held = peek = false; touched = true; }
    near ||= scrollY > 0;
  }

  onMount(() => {
    look();
    // show the other side once, for anyone who has not tried holding yet
    const a = setTimeout(() => (peek = !touched), 3500);
    const b = setTimeout(() => (peek = false), 6500);
    return () => { clearTimeout(a); clearTimeout(b); };
  });
  // space works without having to focus anything first, while the word is on the screen
  const space = (v) => (e) => {
    if (e.key !== ' ' || e.target !== document.body || scene !== 'hold') return;
    e.preventDefault();
    set(v);
  };
</script>

<svelte:window onscroll={look} onresize={look} onkeydown={space(true)} onkeyup={space(false)} onblur={() => (held = false)} />

<svelte:head><title>Nito Zenin: route as one</title><meta name="description" content="Nito Zenin reduces traffic jams by spreading a city's trips over more roads and more hours, and by keeping its choke points moving." /></svelte:head>

<main bind:this={main} class={['land', 'at-' + scene, { one, alone, jammed, watching }]}>
  <header>
    <a href={resolve('/')}>nito zenin</a>
    <nav aria-label="Main">
      {#if __MAP__}<a href={resolve('/map')}>map</a>{/if}
      <a href={resolve('/city')}>city</a>
      <a href={resolve('/proof')}>proof</a>
      <a href={resolve('/docs')}>docs</a>
    </nav>
  </header>
  <div class="stage">
    <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
    <canvas {@attach (node) => untrack(() => dots(node, stage))} role="img" aria-label="One set of small squares, each a trip. They spell {one ? 'ONE' : 'JAM'}, then cross the bridges of Ahmedabad, spell the times to leave and how often a junction is jammed."></canvas>
  </div>

  <div class="scenes">
    <section data-scene="hold">
      <div class="frame">
        <button type="button" class="pad" {@attach hold(set)} aria-pressed={held}><span>{one ? 'route as one' : 'hold'}</span></button>
        <div class="letterhead"><Lockup {one} short /></div>
        <h1>A city jams when everyone takes the same road at the same time. Nito Zenin spreads the trips over the whole city.</h1>
      </div>
    </section>

    <section data-scene="spread" class="map" style="--long: 260">
      <div class="frame">
        <h2><em>{jammed ? city.before : city.after} km</em>{jammed ? 'of road is over full.' : 'once it is spread.'}</h2>
        <p class="say">{#if jammed}20,000 trips cross {city.name[0].toUpperCase() + city.name.slice(1)} in one hour, each on the way that is quickest on an empty map. They all meet on the same roads.{:else if city.after < city.before * 0.9}The same 20,000 trips on more roads. Nobody goes more than 20% slower than the quickest way, and together they drive {city.time}% less time.{:else}Few roads are free here, so about as many stay over full. They are less full, though, and together the trips take {city.time}% less time.{/if}</p>
        <p class="key"><span><i class="red"></i>more trips than the road can take</span> <span><i class="blue"></i>room left</span></p>
        <ol class="marks towns">
          {#each cities as c, i}
            <li><button type="button" aria-pressed={city === c} onclick={() => (city = c)}><span>{i + 1}. {c.name}</span> {c.before} → {c.after} km</button></li>
          {/each}
        </ol>
        <button type="button" class="big slim" {@attach hold((v) => (other = v))} aria-pressed={other}>{progress < 0.5 ? 'hold to spread it' : 'hold to jam it'}</button>
        <div class="plot">
          {#each near ? cities : [city] as c (c.name)}
            <img src={asset(`/docs/${c.name}-alone.webp`)} class={{ off: c !== city }} alt={c === city ? `Main roads of ${c.name}, red where they are over full` : ''} width="1000" height="1000" />
            <img src={asset(`/docs/${c.name}-spread.webp`)} class={{ off: c !== city || jammed }} alt={c === city ? 'The same trips spread over more roads' : ''} width="1000" height="1000" />
          {/each}
          <p class="plate town"><strong>{city.name}</strong><span>india</span><small>{city.at}</small></p>
        </div>
        <p class="credit">A simulated hour on the real streets. We chose the trips and how many a road can take. Streets © OpenStreetMap contributors.</p>
      </div>
    </section>

    <section data-scene="river" class="map" style="--long: 380">
      <div class="frame">
        <h2>{#if alone}too many pick<br />{worst.name} bridge.{:else if load(worst) <= 1.0001}{COUNT[usable]} bridge{usable > 1 ? 's' : ''}.<br />none too full.{:else}{COUNT[usable]} bridge{usable > 1 ? 's' : ''}<br />cannot carry it.{/if}</h2>
        <p class="say">{#if alone}{TRIPS} trips cross the river in Ahmedabad, each on its own fastest way. {worst.name[0].toUpperCase() + worst.name.slice(1)} bridge gets {Math.round(load(worst) * 100)}% of what it can carry{#if idle}, while {COUNT[idle]} other{idle > 1 ? 's stay' : ' stays'} under half full{/if}.{:else}The same {TRIPS} trips. Each one now pays for the delay it adds to everyone, not only for its own, so some take another bridge. {saved >= 0 ? `${saved.toFixed(1)}% less` : `${(-saved).toFixed(1)}% more`} time in total.{/if}</p>
        <p class="key">load per bridge. press one to shut it{#if !alone}<br /><i class="yellow"></i>sent to another bridge{/if}</p>
        <ol class="marks room">
          {#each north as b, i}
            <li><button type="button" class={{ full: load(b) > 1.0001, shut: shut.includes(b.name) }} aria-pressed={shut.includes(b.name)} aria-label="Shut {b.name} bridge" onclick={() => toggle(b.name)}><span style="width: {Math.min(1.68, load(b)) * 52}%">{i + 1}. {b.name}</span> {shut.includes(b.name) ? 'shut' : `${Math.round(load(b) * 100)}%`}</button></li>
          {/each}
        </ol>
        <button type="button" class="big slim" {@attach hold((v) => (flip = v))} aria-pressed={flip}>{progress < 0.42 ? 'hold to route as one' : 'hold to be alone'}</button>
        <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
        <div class="plot" bind:this={stage.plots.river} onclick={(e) => { const b = e.currentTarget.getBoundingClientRect(); toggle(stage.bridge?.(e.clientX - b.left + e.currentTarget.offsetLeft, e.clientY - b.top + e.currentTarget.offsetTop)); }}><p class="plate town"><strong>ahmedabad</strong><span>india</span><small>23°02′N 72°35′E</small></p></div>
        <p class="credit">Simulated in this page, with room and speeds that we assumed. Subhash bridge is left out, it is under construction. Streets © OpenStreetMap contributors, © OpenMapTiles.</p>
      </div>
    </section>

    <section data-scene="time" class="words" style="--long: 230">
      <div class="frame">
        <h2>{#if shared}same road.<br />three good times.{:else}everyone leaves<br />at nine.{/if}</h2>
        <div class="foot">
          <p class="say">{#if shared}The map app says when to leave, and tells different people different times, so that the quiet hour does not become the next rush. Replayed on {leave.all.trips.toLocaleString('en')} trips with real bus speeds from five cities: when it promised to save five minutes or more, {leave.all.right}% of the trips did get quicker.{:else}When every road is full, there is one free space left: another time. Ten minutes earlier or later can be enough.{/if}</p>
          <button type="button" class="big slim" {@attach hold((v) => (later = v))} aria-pressed={later}>{progress > 0.45 ? 'hold for nine' : 'hold to share it'}</button>
        </div>
      </div>
    </section>

    <section data-scene="signal" class="words" style="--long: 230">
      <div class="frame">
        <h2>{#if watching}if the light watches,<br />only this much.{:else}a choke point is jammed<br />this much of the day.{/if}</h2>
        <div class="foot">
          <p class="say">{#if watching}The signal looks at the queues every two seconds and ends a green that nobody uses. Before it gets too full, it asks one driver in ten to leave later. In a second simulator, without asking anyone, {jam(signals.sumo.rows, 'Police plan')}% fell to {jam(signals.sumo.rows, 'Learned')}%, as good as a simple sensor signal.{:else}Most published signal plans in Bengaluru date from 2010. We simulated {signals.junctions} junctions with these plans. A junction is jammed when a queue reaches 250 metres.{/if}</p>
          <button type="button" class="big slim" {@attach hold((v) => (watch = v))} aria-pressed={watch}>{progress > 0.45 ? 'hold for the old plan' : 'hold to let it watch'}</button>
        </div>
      </div>
    </section>

    <section data-scene="end">
      <div class="frame">
        <h2>your turn.</h2>
        <nav class="doors" aria-label="Where to go next">
          {#if __MAP__}<a href={resolve('/map')}>find a way</a>{/if}
          <a href={resolve('/city')}>shut a bridge</a>
          <a href={resolve('/proof')}>run the proof</a>
          <a href={resolve('/docs')}>read how it works</a>
        </nav>
        <div class="plot" bind:this={stage.plots.end}></div>
        <p class="credit">No city has tried this with real drivers yet.</p>
      </div>
    </section>
  </div>
</main>

<style>
  .land { --bg: #E5362B; --fg: #000; position: relative; background: var(--bg); color: var(--fg); transition: background .35s, color .35s; }
  .at-hold.one { --bg: #0B4FD9; --fg: #FDFDFB; }
  .at-spread { --bg: #0B4FD9; --fg: #FDFDFB; }
  .at-spread.jammed { --bg: #E5362B; --fg: #000; }
  .at-river { --bg: #0B4FD9; --fg: #FDFDFB; }
  .at-river.alone { --bg: #E5362B; --fg: #000; }
  .at-time { --bg: #DDEB3A; --fg: #141414; }
  .at-signal { --bg: #F0EDE3; --fg: #141414; }
  .at-end { --bg: #0B4FD9; --fg: #FDFDFB; }

  .stage { position: sticky; top: 0; height: 100svh; overflow: hidden; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  header { position: sticky; top: 0; z-index: 3; height: 62px; margin-bottom: -62px; display: flex; justify-content: space-between; align-items: center; padding: 0 24px; background: var(--bg); transition: background .35s; }
  .at-hold header { background: none; pointer-events: none; } header a { pointer-events: auto; }
  header nav { display: flex; gap: 22px; }
  a { color: inherit; text-decoration: none; font: 700 18px var(--g); letter-spacing: -.02em; }
  a:hover, a:focus-visible { background: none; color: inherit; text-decoration: underline; text-underline-offset: 5px; }
  a:focus-visible, button:focus-visible { outline-color: currentColor; }

  .scenes { position: relative; z-index: 2; margin-top: -100svh; }
  section { height: calc(var(--long, 100) * 1svh); }
  .frame { position: sticky; top: 0; height: 100svh; display: flex; flex-direction: column; padding: 76px 24px 22px; overflow: hidden; }
  .pad { position: absolute; inset: 0; width: 100%; background: none; border: 0; color: inherit; cursor: pointer; touch-action: pan-y; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .pad span { position: absolute; left: 0; right: 0; bottom: calc(4.5vh + 88px); font: 700 clamp(30px, 5vw, 64px)/1 var(--g); letter-spacing: -.04em; }
  .pad:focus-visible { outline: 4px solid currentColor; outline-offset: -10px; }
  /* the letterhead stands in for the name in the corner while the first screen is up */
  .letterhead { position: absolute; top: 14px; left: 0; right: 0; display: flex; justify-content: center; font-size: min(28px, 3.15svh, 6vw); pointer-events: none; }
  .at-hold header > a { visibility: hidden; }
  h1 { position: absolute; left: 24px; right: 24px; bottom: 4.5vh; margin: 0 auto; max-width: 46ch; text-align: center; font: 500 clamp(17px, 1.6vw, 25px)/1.3 var(--g); letter-spacing: -.02em; pointer-events: none; text-wrap: balance; }

  h2 { margin: 0; font: 700 clamp(38px, min(8.2vw, 13svh), 150px)/.9 var(--g); letter-spacing: -.06em; font-variant-numeric: tabular-nums; }
  .say { margin: 18px 0 0; max-width: 62ch; font: 400 17px/1.45 var(--g); letter-spacing: -.005em; }
  .key { margin: 10px 0 0; font: 700 14px/1.5 var(--t); }
  .key i { display: inline-block; width: 11px; height: 11px; margin: 0 7px 0 0; }
  .red { background: #E5362B; } .blue { background: #0B4FD9; }
  .key span { white-space: nowrap; margin-right: 16px; }
  .plot { position: relative; flex: 1; min-height: 0; margin-top: 14px; }

  /* a street map fills the right side as a poster, the words stay on the left */
  .map h2 { font-size: clamp(34px, min(4.6vw, 8.6svh), 92px); max-width: 38vw; }
  .land .map h2 em { font-size: 2.1em; }
  .map .say, .map .key { max-width: 35vw; } .map .say { font-size: clamp(16px, 1.3vw, 22px); } .map .key { font-size: clamp(14px, 1vw, 18px); }
  .map .key span { display: table; }
  .map .plot { position: absolute; top: 62px; right: 0; bottom: 0; width: 59vw; margin: 0; }
  .credit { margin: auto 0 0; font: 400 12px var(--t); }
  .plate { position: absolute; left: 50%; top: 22px; transform: translateX(-50%); margin: 0; padding: 12px 22px 10px; text-align: center; background: var(--bg); color: var(--fg); border: 5px solid; box-shadow: 0 0 0 5px var(--bg); }
  .plate strong { display: block; font: 700 clamp(26px, 3.4vw, 52px)/.9 var(--g); letter-spacing: .01em; text-transform: uppercase; }
  .plot .plate span { position: static; display: block; margin: 7px -.7em 5px 0; font: 700 14px/1 var(--g); letter-spacing: .7em; text-transform: uppercase; }
  .plate small { font: 400 12px/1 var(--t); }

  /* a highlighted list: the marker runs as far as the data does */
  .marks { list-style: none; margin: 8px 0 0; padding: 0; width: min(35vw, 520px); border-right: 2px dashed; }
  .marks li { margin: 0 0 3px; }
  .marks button { display: flex; align-items: center; gap: 10px; width: 100%; padding: 0; background: none; border: 0; color: inherit; cursor: pointer; font: 700 clamp(15px, 1.35vw, 20px)/1.5 var(--t); text-align: left; }
  .marks span { background: #FDFDFB; color: #141414; padding: 1px 8px 0; white-space: nowrap; }
  .towns [aria-pressed=true] span, .marks button:hover span { background: #DDEB3A; }
  .towns { border: 0; margin-top: 14px; } .towns button { justify-content: space-between; }

  .big { background: none; color: inherit; cursor: pointer; border: 3px solid; padding: 10px 20px; font: 700 clamp(18px, 2.2vw, 30px) var(--g); letter-spacing: -.02em; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; white-space: nowrap; }

  .land h2 em { font-style: normal; display: block; font-size: 1.55em; line-height: .84; color: #E5362B; transition: color .2s; }
  /* the dots spell the middle, the words stand above and below */
  .foot { margin-top: auto; display: flex; align-items: end; justify-content: space-between; gap: 18px 40px; }
  .words .say { margin: 0; font-size: clamp(16px, 1.35vw, 22px); } .words h2 { font-size: clamp(36px, min(6vw, 11svh), 120px); }
  .foot .big { flex: none; margin: 0; }
  .doors { display: flex; flex-direction: column; align-items: flex-start; margin-top: 3svh; }
  .doors a { font: 700 clamp(38px, min(8vw, 13svh), 140px)/1.02 var(--g); letter-spacing: -.055em; }
  .doors a:hover, .doors a:focus-visible { background: #DDEB3A; color: #141414; text-decoration: none; }
  .at-end h2 { font-size: 24px; letter-spacing: -.03em; line-height: 1.2; } [data-scene=end] .plot { margin-inline: -24px; }

  @media (max-width: 700px) {
    .letterhead { top: 58px; }
    .foot { flex-direction: column; align-items: flex-start; } .words .say { font-size: 15px; } [data-scene=end] .plot { margin-inline: -16px; }
    header, .frame { padding-inline: 16px; }
    header a { font-size: 16px; } header nav { gap: 14px; }
    header { height: 54px; margin-bottom: -54px; } .frame { padding-top: 64px; }
    .pad span { bottom: calc(4.5vh + 92px); }
    .key { font-size: 13px; }
      .map h2, .map .say, .map .key { max-width: none; } .map .say { font-size: 15px; } .map .key { font-size: 13px; } .map h2 { font-size: 34px; } .land .map h2 em { font-size: 2em; }
    .map .key span { display: inline; } .map .plot { position: relative; top: 0; width: auto; margin: 12px -16px 0; } .credit { margin: 6px 0 0; font-size: 11px; }
    .plate { top: 12px; border-width: 4px; padding: 8px 14px 7px; }
    .marks { width: 100%; } .marks li { margin-bottom: 2px; } .marks button { font-size: 14px; line-height: 1.4; }
  }
  @media (max-width: 700px) and (max-height: 700px) { .map .say { font-size: 13.5px; line-height: 1.35; } .plate { padding: 5px 10px; } .plot .plate span, .plate small { display: none; } }
  @media (prefers-reduced-motion: reduce) { .land { transition: none; } }
  /* spread: the second map lies on the first and fades in */
  [data-scene=spread] img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transition: opacity .35s; } [data-scene=spread] .off { opacity: 0; }
  .land [data-scene=spread] h2 em { color: inherit; white-space: nowrap; } [data-scene=spread] .credit { max-width: 35vw; }
  [data-scene=spread] .red { box-shadow: 0 0 0 2px #FDFDFB; } [data-scene=spread] .blue { box-shadow: 0 0 0 2px #FDFDFB; }
  @media (max-width: 700px) { [data-scene=spread] .credit { max-width: none; } }
  @media (prefers-reduced-motion: reduce) { [data-scene=spread] img { transition: none; } }

  /* river */
  .yellow { background: #DDEB3A; }
  .room { border-right: 0; } .room button { justify-content: space-between; font-size: clamp(13px, min(1.35vw, 2.4svh), 20px); } .room li { position: relative; background: linear-gradient(#FDFDFB66, #FDFDFB66) no-repeat 0 0 / 52% 100%; } .room li::after { content: ''; position: absolute; left: 52%; top: 0; bottom: -3px; border-left: 2px dashed; pointer-events: none; }
  .room .full span { background: #141414; color: #FDFDFB; } .room .shut span { background: none; color: inherit; text-decoration: line-through; }
  .plate.town strong { font-size: clamp(18px, 2.4vw, 38px); }
  .big.slim { align-self: flex-start; margin-top: 16px; padding: 8px 16px; font-size: clamp(16px, 1.6vw, 24px); }
  .at-river .credit { max-width: 35vw; } .whole { white-space: nowrap; } .plate.town { left: 22px; transform: none; --bg: #F0EDE3; --fg: #141414; }
  /* a wide map under the words, on a phone and on a tablet held upright */
  @media (max-width: 1000px) and (orientation: portrait) {
    .at-river .credit { max-width: none; margin-top: 6px; }
    [data-scene=river] h2, [data-scene=river] .say, [data-scene=river] .key { max-width: none; } [data-scene=river] .plot { position: relative; top: 0; width: auto; margin: 12px -24px 0; }
    .room { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; width: 100%; } .room button { gap: 4px; font-size: 12px; line-height: 1.6; } .room span { padding-inline: 5px; }
    .big.slim { margin-top: 8px; padding: 4px 12px; border-width: 2px; font-size: 16px; }
    .plate.town { left: 12px; top: 12px; padding: 5px 10px; border-width: 3px; } .plot .town span, .town small { display: none; }
  }
  @media (max-width: 700px) { [data-scene=river] .plot { margin-inline: -16px; } }
</style>
