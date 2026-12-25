<script>
  import { onMount, untrack } from 'svelte';
  import { asset, resolve } from '$app/paths';
  import hours from '../../../../green/spread.json';
  import Lockup from '#lib/components/Lockup.svelte';
  import { dots } from '#lib/landing/dots.js';
  import { cities, place, NEEDED } from '#lib/landing/cities.js';
  import { overall } from '#lib/landing/forecast.js';
  import { open, speeds, mean, clock, SLOW, FREE, SENSORS } from '#lib/landing/morning.js';
  import pages from '#lib/pages.json';
  import { open as openRiver, plan, TRIPS } from '#lib/landing/river.js';
  import { hold } from '#lib/hold.js';

  let main;
  let scene = $state('hold');
  let progress = $state(0);
  // what the dots read on every frame
  const stage = { scene: 'hold', top: 0, pass: -1, plots: {} };

  // hold: the jam becomes one
  let held = $state(false), peek = $state(false), touched = false;
  const one = $derived(held || peek);
  const set = (v) => { touched = true; peek = false; held = v; };

  // spread: one hour of trips in Bengaluru, each for itself or spread out. Scrolling or holding changes the map
  const [each, shared] = ['map', 'shared'].map((how) => hours.bengaluru.find((r) => r.trips === 20000 && r.how === how));
  let other = $state(false);
  const jammed = $derived(scene !== 'spread' || progress < 0.5 !== other);

  // morning: scrolling moves the clock. The model reads an hour, weighs its sensors, and forecasts the next hour
  const TOUR = [26, 91, 140, 9, 183, 70, 55, 118];
  let la = $state.raw(null), truth = $state(false), over = $state(-1), stop = $state(0);
  const step = $derived(scene !== 'morning' ? 0 : progress < 0.3 ? 0 : progress < 0.52 ? 1 : 2);
  const minute = $derived(step === 0 ? Math.min(0, -55 + (scene === 'morning' ? progress / 0.26 : 0) * 55) : step === 1 ? 0 : Math.max(5, Math.min(60, 5 + ((progress - 0.55) / 0.35) * 55)));
  const who = $derived(over >= 0 ? over : TOUR[stop % TOUR.length]);
  const now = $derived(la && speeds(la, minute, truth));
  const pace = $derived(la ? la.freeways.map((f) => mean(now, f.list)) : []);
  const slow = $derived(now ? now.filter((v) => v < SLOW).length : 0);
  $effect.pre(() => { Object.assign(stage, { la, minute, truth, who, look: step === 1 }); });
  $effect(() => {
    if (step !== 1 || over >= 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => stop++, 2400);
    return () => clearInterval(t);
  });
  $effect(() => { if (near && !la) open().then((v) => (la = v)); });

  // cities: scrolling turns the pages of five map posters
  const which = $derived(scene === 'cities' ? Math.min(cities.length - 1, Math.floor(progress * cities.length)) : 0);
  let city = $state.raw(null), near = $state(false);
  $effect(() => {
    if (!near) return;
    const want = cities[which];
    import('#lib/streets.js').then(async (streets) => {
      const map = await streets.city(want.name);
      if (cities[which] === want) city = { ...want, map };
      if (cities[which + 1]) streets.city(cities[which + 1].name);
    });
  });
  $effect.pre(() => { stage.city = city; });
  const turn = (i) => {
    const s = main.querySelector('[data-scene=cities]');
    scrollTo({ top: s.getBoundingClientRect().top + scrollY + ((i + 0.5) / cities.length) * (s.offsetHeight - innerHeight) });
  };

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

  // proof: the same rule on a real road network, solved here and replayed by scrolling
  const PASSES = 10;
  let net = $state.raw(null), history = $state.raw([]), streets = $state.raw(null);
  const pass = $derived(history.length ? Math.min(history.length - 1, scene === 'proof' ? Math.max(0, Math.floor((progress - 0.12) * PASSES * 1.35)) : 0) : -1);
  const gap = $derived(pass < 0 ? null : (history[pass].total / net.equilibrium - 1) * 100);
  const signed = (v) => `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}%`;
  let asked = false;
  async function solve() {
    if (asked) return;
    asked = true;
    import('#lib/streets.js').then(({ city }) => city('anaheim')).then((map) => (streets = map));
    const [{ load, run }, { default: data }] = await Promise.all([import('#lib/assign.js'), import('#lib/bench/anaheim.json')]);
    const ready = load(data), steps = run(ready, { passes: PASSES });
    const next = () => {
      const { value, done } = steps.next();
      if (done) return;
      net = ready; history = [...history, value];
      setTimeout(next, 90);
    };
    setTimeout(next, 30);
  }

  $effect.pre(() => { Object.assign(stage, { one, streets, net, pass, volumes: pass < 0 ? null : history[pass].volumes }); });
  // end: the routes after the last pass
  $effect.pre(() => { stage.last = history.length === PASSES ? history[PASSES - 1].volumes : null; });

  function look() {
    const h = innerHeight;
    let now;
    for (const el of main.querySelectorAll('section')) if (!now || el.getBoundingClientRect().top <= h / 2) now = el;
    const box = now.getBoundingClientRect(), frame = now.firstElementChild.getBoundingClientRect();
    stage.scene = scene = now.dataset.scene;
    stage.top = frame.top - main.querySelector('.stage').getBoundingClientRect().top;
    progress = Math.round(Math.max(0, Math.min(1, -box.top / Math.max(1, box.height - frame.height))) * 200) / 200;
    if (['river', 'proof', 'end'].includes(scene)) solve();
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
  const point = (e) => {
    const b = e.currentTarget.getBoundingClientRect();
    over = step === 1 ? (stage.nearest?.(e.clientX - b.left + e.currentTarget.offsetLeft, e.clientY - b.top + e.currentTarget.offsetTop) ?? -1) : -1;
  };
</script>

<svelte:window onscroll={look} onresize={look} onkeydown={space(true)} onkeyup={space(false)} onblur={() => (held = false)} />

<svelte:head><title>Nito Zenin: route as one</title><meta name="description" content="Nito Zenin reduces traffic jams by spreading a city's trips over more roads and more hours, and by keeping its choke points moving." /></svelte:head>

<main bind:this={main} class={['land', 'at-' + scene, { one, alone, jammed, wins: gap !== null && gap < 0 }]}>
  <header>
    <a href={resolve('/')}>nito zenin</a>
    <nav aria-label="Main">
      <a href={resolve('/city')}>city</a>
      <a href={resolve('/proof')}>proof</a>
      <a href={resolve('/docs')}>docs</a>
    </nav>
  </header>
  <div class="stage">
    <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
    <canvas {@attach (node) => untrack(() => dots(node, stage))} role="img" aria-label="One set of small squares, each a trip. They spell {one ? 'ONE' : 'JAM'}, then drive the freeways of Los Angeles, five Indian cities, the bridges of Ahmedabad and the streets of Anaheim."></canvas>
  </div>

  <div class="scenes">
    <section data-scene="hold">
      <div class="frame">
        <button type="button" class="pad" {@attach hold(set)} aria-pressed={held}><span>{one ? 'route as one' : 'hold'}</span></button>
        <div class="letterhead"><Lockup {one} /></div>
        <h1>a city jams when everyone takes the same road at the same time. this spreads the trips over the whole city. scroll to see it.</h1>
      </div>
    </section>

    <section data-scene="spread" class="map" style="--long: 260">
      <div class="frame">
        <h2>{#if jammed}<em>{Math.round(each.full)} km</em>of road is over full.{:else}<em>{Math.round(shared.full)} km</em>once it is spread.{/if}</h2>
        <p class="say"><b>simulated</b> {#if jammed}20,000 trips cross bengaluru in one hour, each on the way that is quickest on an empty map. they all meet on the same roads.{:else}the same 20,000 trips, spread over the city. nobody gets a way more than 20% slower than the quickest, and all together they drive {Math.round((1 - shared.hours / each.hours) * 100)}% less time.{/if} the streets are real. the trips, and how many a road takes, are assumed.</p>
        <p class="key"><span><i class="red"></i>more trips than the road can take</span> <span><i class="blue"></i>room left</span></p>
        <button type="button" class="big slim" {@attach hold((v) => (other = v))} aria-pressed={other}>{progress < 0.5 ? 'hold to spread it' : 'hold to jam it'}</button>
        <div class="plot" bind:this={stage.plots.spread}>
          <img src={asset('/docs/bengaluru-alone.webp')} alt="Main roads of Bengaluru, red where they are over full" width="1000" height="1000" />
          <img src={asset('/docs/bengaluru-spread.webp')} class={{ off: jammed }} alt="The same trips spread over more roads, with far less red" width="1000" height="1000" />
          <p class="plate town"><strong>bengaluru</strong><span>india</span><small>12°58′N 77°36′E</small></p>
        </div>
        <p class="credit">streets © OpenStreetMap contributors. <a href={resolve('/docs/[slug]', { slug: 'spreading' })}>four more cities</a></p>
      </div>
    </section>

    <section data-scene="morning" class="map" style="--long: 560">
      <div class="frame">
        <h2>{#if step === 0}it reads<br />the last hour.{:else if step === 1}it looks<br />across the city.{:else}it sees the jam<br />coming.{/if}</h2>
        {#if step === 0}
          <p class="say"><b>measured</b> {SENSORS} detectors on the freeways of los angeles, on a thursday morning in 2012. the trips drive at the speed each detector recorded. red is under {SLOW} mph: {slow} detectors now.</p>
        {:else if step === 1}
          <p class="say"><b>measured</b> graph attention: every sensor weighs all {SENSORS}. {#if la}only {Math.round(la.neighbours * 100)}% of the weight goes to its neighbours on the road and {Math.round(la.own * 100)}% to itself. the rest goes where training sent it: ten sensors collect {Math.round(la.hubs * 100)}% of all attention.{/if} mean of 12 readings, 4 heads, 2 layers.</p>
        {:else}
          <p class="say"><b>{truth ? 'measured' : 'forecast'}</b> {#if truth}what really happened: {slow} of {SENSORS} detectors under {SLOW} mph.{:else}made at 7:00, by attention and a selective state-space scan. it expects {slow} of {SENSORS} detectors under {SLOW} mph.{/if} off by {la?.error.toFixed(2)} mph in this hour, against {la?.unchanged.toFixed(2)} for saying nothing changes. over all validation days: {overall.model.toFixed(2)} against {overall.unchanged.toFixed(2)}.</p>
        {/if}
        <p class="key">{step === 1 ? 'the red one listens to these. pick another' : `mean speed per freeway, line = ${FREE} mph`}</p>
        <ol class={['marks still', { open: step === 1 }]}>
          {#if la && step === 1}
            {#each la.listens(who).slice(0, 6) as h, i}<li class="over" style="--share: {(h.share / 0.15) * 100}%">{i + 1}. {h.on}, {h.km.toFixed(0)} km away, {(h.share * 100).toFixed(1)}%</li>{/each}
          {:else if la}
            {#each la.freeways as f, i}<li class={{ slow: pace[i] < SLOW }}><span style="width: {(pace[i] / FREE) * 100}%">{i + 1}. {f.name}</span> {pace[i].toFixed(0)}</li>{/each}
          {/if}
        </ol>
        {#if step === 2}<button type="button" class="big small" {@attach hold((v) => (truth = v))} aria-pressed={truth}>hold for what happened</button>{/if}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="plot" bind:this={stage.plots.morning} onpointermove={point} onpointerdown={point} onpointerleave={(e) => { if (e.pointerType === 'mouse') over = -1; }}><p class="plate clock"><strong>{la ? clock(la.hour, minute) : '7:00'}</strong><span>los angeles</span><small>{step === 2 ? (truth ? 'what happened' : `forecast, ${Math.round(minute / 5) * 5} min ahead`) : 'thursday 24 may 2012'}</small></p></div>
        <p class="credit">speeds: METR-LA, CC BY 4.0. the hour was picked because a jam forms in it. streets © OpenStreetMap contributors, © OpenMapTiles.</p>
      </div>
    </section>

    <section data-scene="cities" class="map" style="--long: 480">
      <div class="frame">
        <h2>five cities.<br />one hour ahead.</h2>
        <p class="say"><b>provisional</b> buses give the speed of each road, and a model per city forecasts the next hour. off by 2.56 km/h, against 2.74 for the road’s usual speed at that hour, over 119 city-hours. the best models tie, so this waits for more data.</p>
        <p class="key">pairs of readings an hour apart, {NEEDED} needed</p>
        <ol class="marks">
          {#each cities as c, i}
            <li><button type="button" aria-current={which === i ? 'true' : undefined} onclick={() => turn(i)}><span style="width: {(c.pairs / NEEDED) * 100}%">{i + 1}. {c.name}</span> {c.pairs}</button></li>
          {/each}
        </ol>
        <div class="plot" bind:this={stage.plots.cities}>{#if city}<p class="plate low"><strong>{city.name}</strong><span>india</span><small>{place(city.map.at)}</small></p>{/if}</div>
        <p class="credit">streets © OpenStreetMap contributors, © OpenMapTiles. the moving trips are drawn, not measured.</p>
      </div>
    </section>

    <section data-scene="river" class="map" style="--long: 380">
      <div class="frame">
        <h2>{#if alone}too many pick<br />{worst.name} bridge.{:else if load(worst) <= 1.0001}{COUNT[usable]} bridge{usable > 1 ? 's' : ''}.<br />none too full.{:else}{COUNT[usable]} bridge{usable > 1 ? 's' : ''}<br />cannot carry it.{/if}</h2>
        <p class="say"><b>simulated, live</b> {#if alone}{TRIPS} trips cross the sabarmati in ahmedabad on the real streets, each on its own fastest way. {worst.name} bridge gets {Math.round(load(worst) * 100)}% of what it can carry{#if idle}, while {COUNT[idle]} other{idle > 1 ? 's stay' : ' stays'} under half full{/if}.{:else}the same {TRIPS} trips, placed by the allocator. it charges a trip for the delay it adds to everyone, <span class="whole">t₀ (1 + 1.05 x²)</span>, not only for its own, <span class="whole">t₀ (1 + 0.35 x²)</span>. {saved >= 0 ? `${saved.toFixed(1)}% less` : `${(-saved).toFixed(1)}% more`} time in total. room, speeds and demand are assumed.{/if}</p>
        <p class="key">load per bridge. press one to shut it{#if !alone}<br /><i class="yellow"></i>sent to another bridge{/if}</p>
        <ol class="marks room">
          {#each north as b, i}
            <li><button type="button" class={{ full: load(b) > 1.0001, shut: shut.includes(b.name) }} aria-pressed={shut.includes(b.name)} aria-label="Shut {b.name} bridge" onclick={() => toggle(b.name)}><span style="width: {Math.min(1.68, load(b)) * 52}%">{i + 1}. {b.name}</span> {shut.includes(b.name) ? 'shut' : `${Math.round(load(b) * 100)}%`}</button></li>
          {/each}
        </ol>
        <button type="button" class="big slim" {@attach hold((v) => (flip = v))} aria-pressed={flip}>{progress < 0.42 ? 'hold to route as one' : 'hold to be alone'}</button>
        <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
        <div class="plot" bind:this={stage.plots.river} onclick={(e) => { const b = e.currentTarget.getBoundingClientRect(); toggle(stage.bridge?.(e.clientX - b.left + e.currentTarget.offsetLeft, e.clientY - b.top + e.currentTarget.offsetTop)); }}><p class="plate town"><strong>ahmedabad</strong><span>india</span><small>23°02′N 72°35′E</small></p></div>
        <p class="credit">streets © OpenStreetMap contributors, © OpenMapTiles. subhash bridge is left out: openstreetmap has it under construction.</p>
      </div>
    </section>

    <section data-scene="proof" class="map" style="--long: 300">
      <div class="frame">
        <h2><em>{gap === null ? '…' : signed(gap)}</em>{#if gap === null}placing every trip.{:else if pass === 0}one pass. it loses.{:else if pass < PASSES - 1}pass {pass + 1}. it goes back.{:else}ten passes. it wins.{/if}</h2>
        <p class="say"><b>simulated, live</b> the published anaheim test network, 914 links, solved here and drawn on the real streets. driving time against drivers who already know their best routes. {net ? signed((net.best / net.equilibrium - 1) * 100) : ''} is the best possible. an idealised test: demand is known and every driver follows.</p>
        <p class="key"><span><i class="blue"></i>more traffic than at equilibrium</span> <span><i class="red"></i>less traffic</span></p>
        <div class="plot" bind:this={stage.plots.proof}><p class="plate"><strong>anaheim</strong><span>california</span><small>33°50′N 117°54′W</small></p></div>
        <p class="credit">streets © OpenStreetMap contributors, © OpenMapTiles</p>
      </div>
    </section>

    <section data-scene="end">
      <div class="frame">
        <h2 class="type">ROUTE AS ONE, DECEMBER, 2026</h2>
        <ol class="list">{#each pages.slice(1) as p, i}<li><a href={resolve('/docs/[slug]', { slug: p.slug })}>{i + 1}. {p.name}</a></li>{/each}</ol>
        <div class="plot" bind:this={stage.plots.end}>
          <ol class="list doors">
            <li><a href={resolve('/city')}>1. Shut a bridge</a></li>
            <li><a href={resolve('/proof')}>2. Run the proof</a></li>
            <li><a href={resolve('/docs')}>3. Read the model</a></li>
          </ol>
        </div>
        <p class="col" style="left: 80vw; top: 25svh">The forecaster mixes 207 sensors with graph attention, then reads the last hour with a selective state-space scan. It is off by {overall.model.toFixed(2)} mph on validation data.<br /><br />It gives a middle and a width, trained with a Laplace loss. The 80% band holds 84.0% of what happened.</p>
        <p class="col" style="left: 5vw; top: 66svh">Black is Anaheim when every driver picks the best route for themselves. The thicker the road, the fuller it is. Roads under half full are left out.<br /><br />The blue line is the same trips, routed as one. Simulated in this page, a moment ago.</p>
        <p class="col" style="left: 80vw; top: 62svh">The allocator charges a trip for the delay it adds to everyone, t₀ (1 + 1.05 x²), and not only for its own. The curve is assumed.<br /><br />One pass loses to drivers who already know the city. Going back over the trips wins.</p>
        <p class="col" style="left: 27vw; top: 89svh; width: 62em">What is not built yet: a partner app that sends these splits to real riders. Until then the forecasts are measured and the routing gains are simulated. Streets © OpenStreetMap contributors, © OpenMapTiles.</p>
      </div>
    </section>
  </div>
</main>

<style>
  .land { --bg: #E5362B; --fg: #000; position: relative; background: var(--bg); color: var(--fg); transition: background .35s, color .35s; }
  .at-hold.one { --bg: #0B4FD9; --fg: #FDFDFB; }
  .at-spread { --bg: #0B4FD9; --fg: #FDFDFB; }
  .at-spread.jammed { --bg: #E5362B; --fg: #000; }
  .at-morning { --bg: #DDEB3A; --fg: #141414; }
  .at-cities { --bg: #0B4FD9; --fg: #FDFDFB; }
  .at-river { --bg: #0B4FD9; --fg: #FDFDFB; }
  .at-river.alone { --bg: #E5362B; --fg: #000; }
  .at-proof { --bg: #F0EDE3; --fg: #141414; }
  .at-end { --bg: #FDFDFB; --fg: #141414; }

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
  .pad span { position: absolute; left: 0; right: 0; bottom: 10vh; font: 700 clamp(28px, 5vw, 64px)/1 var(--g); letter-spacing: -.04em; }
  .pad:focus-visible { outline: 4px solid currentColor; outline-offset: -10px; }
  /* the letterhead stands in for the name in the corner while the first screen is up */
  .letterhead { position: absolute; top: 14px; left: 0; right: 0; display: flex; justify-content: center; font-size: min(28px, 3.15svh, 6vw); pointer-events: none; }
  .at-hold header > a { visibility: hidden; }
  h1 { position: absolute; left: 24px; right: 24px; bottom: 3.4vh; margin: 0 auto; max-width: 100ch; text-align: center; font: 400 15px/1.45 var(--t); pointer-events: none; text-wrap: balance; }

  h2 { margin: 0; font: 700 clamp(38px, min(8.2vw, 13svh), 150px)/.9 var(--g); letter-spacing: -.06em; font-variant-numeric: tabular-nums; }
  .say { margin: 18px 0 0; max-width: 78ch; font: 400 14px/1.5 var(--t); }
  .say b { border: 1px solid currentColor; padding: 1px 6px; margin-right: 6px; white-space: nowrap; }
  .key { margin: 10px 0 0; font: 700 14px/1.5 var(--t); }
  .key i { display: inline-block; width: 11px; height: 11px; margin: 0 7px 0 0; }
  .red { background: #E5362B; } .blue { background: #0B4FD9; }
  .key span { white-space: nowrap; margin-right: 16px; }
  .plot { position: relative; flex: 1; min-height: 0; margin-top: 14px; }

  /* a street map fills the right side as a poster, the words stay on the left */
  .map h2 { font-size: clamp(34px, min(4.6vw, 8.6svh), 92px); max-width: 38vw; }
  .land .map h2 em { font-size: 2.1em; }
  .map .say, .map .key { max-width: 35vw; font-size: clamp(14px, 1vw, 20px); }
  .map .key span { display: table; }
  .map .plot { position: absolute; top: 62px; right: 0; bottom: 0; width: 59vw; margin: 0; }
  .credit { margin: auto 0 0; font: 400 12px var(--t); }
  .plate { position: absolute; left: 50%; top: 22px; transform: translateX(-50%); margin: 0; padding: 12px 22px 10px; text-align: center; background: var(--bg); color: var(--fg); border: 5px solid; box-shadow: 0 0 0 5px var(--bg); }
  .plate strong { display: block; font: 700 clamp(26px, 3.4vw, 52px)/.9 var(--g); letter-spacing: .01em; text-transform: uppercase; }
  .plot .plate span { position: static; display: block; margin: 7px -.7em 5px 0; font: 700 14px/1 var(--g); letter-spacing: .7em; text-transform: uppercase; }
  .plate small { font: 400 12px/1 var(--t); }

  .at-cities .credit { max-width: 35vw; }
  .plate.low { top: auto; bottom: 26px; --bg: #F0EDE3; --fg: #0B4FD9; }
  /* a highlighted list: the marker runs as far as the data does */
  .marks { list-style: none; margin: 8px 0 0; padding: 0; width: min(35vw, 520px); border-right: 2px dashed; }
  .marks li { margin: 0 0 3px; }
  .marks button { display: flex; align-items: center; gap: 10px; width: 100%; padding: 0; background: none; border: 0; color: inherit; cursor: pointer; font: 700 clamp(15px, 1.35vw, 20px)/1.5 var(--t); text-align: left; }
  .marks span { background: #FDFDFB; color: #141414; padding: 1px 8px 0; white-space: nowrap; }
  .marks [aria-current] span, .marks button:hover span { background: #DDEB3A; }

  .big { background: none; color: inherit; cursor: pointer; border: 3px solid; padding: 10px 20px; font: 700 clamp(18px, 2.2vw, 30px) var(--g); letter-spacing: -.02em; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; white-space: nowrap; }

  .land h2 em { font-style: normal; display: block; font-size: 1.55em; line-height: .84; color: #E5362B; transition: color .2s; }
  .land.wins h2 em { color: #0B4FD9; }
  /* the last page: typed scraps over a block of pixels */
  .type { --size: min(5.6vw, 11svh); position: absolute; left: 4.6vw; top: 68px; z-index: 1; font: 400 var(--size)/1 var(--t); letter-spacing: -.03em; white-space: nowrap; pointer-events: none; }
  .list { position: absolute; left: 4.8vw; top: calc(68px + min(5.6vw, 11svh) * .9); margin: 0; padding: 0; list-style: none; }
  .list, .list li { margin: 0; font-size: 0; }
  .list a { display: inline-block; padding: .13em .4em 0; background: #DDEB3A; font: 400 min(1.4vw, 2.6svh)/1.28 var(--t); letter-spacing: 0; }
  .list a:hover, .list a:focus-visible { background: #141414; color: #DDEB3A; text-decoration: none; }
  .doors { left: 14%; top: 58%; }
  .doors a { padding-inline: 0; background: none; color: #0B4FD9; font-size: 2.9cqw; }
  .doors a:hover, .doors a:focus-visible { background: #0B4FD9; color: #FDFDFB; }
  .at-end .plot { --wide: min(54vw, 62svh * 1.43); position: absolute; left: calc(52vw - var(--wide) / 2); top: 24svh; width: var(--wide); aspect-ratio: 1.43; margin: 0; container-type: inline-size; }
  .col { position: absolute; width: 17em; margin: 0; font: 400 min(1.02vw, 1.9svh)/1.32 var(--t); }

  @media (max-width: 700px) {
    .letterhead { top: 58px; }
    header, .frame { padding-inline: 16px; }
    header a { font-size: 16px; } header nav { gap: 14px; }
    header { height: 54px; margin-bottom: -54px; } .frame { padding-top: 64px; }
    .pad span { bottom: max(15vh, 132px); }
    .say, .key { font-size: 13px; }
      .map h2, .map .say, .map .key { max-width: none; } .map .say, .map .key { font-size: 13px; } .map h2 { font-size: 34px; } .land .map h2 em { font-size: 2em; }
    .map .key span { display: inline; } .map .plot { position: relative; top: 0; width: auto; margin: 12px -16px 0; } .credit { margin: 6px 0 0; font-size: 11px; }
    .plate { top: 12px; border-width: 4px; padding: 8px 14px 7px; }
    .at-cities .credit { max-width: none; } .marks { width: 100%; } .marks li { margin-bottom: 2px; } .marks button { font-size: 14px; line-height: 1.4; } .plate.low { bottom: 12px; }
  }
  @media (max-width: 700px) and (max-height: 700px) { .map .say { font-size: 12px; line-height: 1.4; } .plate { padding: 5px 10px; } .plot .plate span, .plate small { display: none; } }
  /* morning */
  .at-morning .credit { max-width: 35vw; }
  .still { border-right: 0; } .still li { display: flex; align-items: center; gap: 10px; border-right: 2px dashed; font: 700 clamp(13px, min(1.35vw, 2.4svh), 20px)/1.5 var(--t); } .still .slow span { background: #E5362B; }
  .open li { border-color: transparent; }
  .still .over { padding: 1px 8px 0; background: linear-gradient(#FDFDFB, #FDFDFB) no-repeat 0 0 / min(100%, var(--share)) 100%; }
  .big.small { align-self: flex-start; margin-top: 16px; padding: 8px 16px; font-size: clamp(16px, 1.6vw, 24px); }
  .plate.clock { top: auto; left: 22px; bottom: 26px; transform: none; } .clock strong { text-transform: none; font-variant-numeric: tabular-nums; } .plot .clock span { letter-spacing: .28em; margin-right: -.28em; }
  /* a wide map under the words, on a phone and on a tablet held upright */
  @media (max-width: 1000px) and (orientation: portrait) {
    .at-morning .credit { max-width: none; margin-top: 6px; }
    [data-scene=morning] h2, [data-scene=morning] .say, [data-scene=morning] .key { max-width: none; } [data-scene=morning] .plot { position: relative; top: 0; width: auto; margin: 12px -24px 0; }
    .still:not(.open) { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; } .still { width: 100%; } .still li { margin-bottom: 2px; font-size: 14px; line-height: 1.4; } .still li:nth-child(n + 5):is(.over) { display: none; }
    .big.small { margin-top: 8px; padding: 4px 12px; border-width: 2px; font-size: 16px; }
    .plate.clock { left: 12px; bottom: 12px; padding: 6px 10px; border-width: 3px; } .clock strong { font-size: 24px; } .plot .clock span { display: none; } .clock small { font-size: 11px; }
  }
  @media (max-width: 700px) { [data-scene=morning] .plot { margin-inline: -16px; } }

  @media (prefers-reduced-motion: reduce) { .land { transition: none; } }
  @media (max-width: 1000px) {
    [data-scene=end], [data-scene=end] .frame { height: auto; } [data-scene=end] .frame { display: block; position: relative; min-height: 100svh; }
    .type { position: static; font-size: 11.5vw; line-height: .95; white-space: normal; } .list { position: static; margin-top: 16px; } .doors { position: absolute; left: 0; top: calc(100% + 12px); margin: 0; } .list a { font-size: 16px; }
    .at-end .plot { position: relative; left: 0; top: 0; width: auto; margin: 18px 0 120px; } .col { position: static; width: auto !important; margin: 0 0 14px; font-size: 14px; } .col:nth-of-type(even) { margin-left: 22%; } .doors a { font-size: 21px; line-height: 1.35; }
  }

  /* spread: the second map lies on the first and fades in */
  [data-scene=spread] img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transition: opacity .35s; } [data-scene=spread] .off { opacity: 0; }
  .land [data-scene=spread] h2 em { color: inherit; white-space: nowrap; } [data-scene=spread] .credit { max-width: 35vw; } [data-scene=spread] .credit a { font: inherit; text-decoration: underline; text-underline-offset: 3px; }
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
