<script>
  import '#lib/posters.css';
  import { onMount, untrack } from 'svelte';
  import Search from './Search.svelte';
  import { asker, begin, help, question } from './ask.js';
  import Leave from './Leave.svelte';
  import Seat from './Seat.svelte';
  import { read, write } from './link.js';
  import { over, told as raced } from './race.js';
  import { announce, hush, say as speak, siren } from './voice.js';
  import { long, riding, say, stands, urgent } from './words.js';

  const CITIES = {
    bengaluru: { name: 'Bengaluru', at: [77.5946, 12.9716], where: '12°58′N 77°36′E' }, chennai: { name: 'Chennai', at: [80.2707, 13.0627], where: '13°05′N 80°16′E' }, delhi: { name: 'Delhi', at: [77.209, 28.6139], where: '28°37′N 77°13′E' },
    hyderabad: { name: 'Hyderabad', at: [78.4744, 17.4065], where: '17°24′N 78°28′E' }, mumbai: { name: 'Mumbai', at: [72.8777, 19.076], where: '19°05′N 72°53′E' }
  };
  const WHO = ['ambulance', 'fire', 'cab', 'everyone'], AGAIN = 120; // seconds between two looks for a better way

  let city = $state('bengaluru'), who = $state('everyone'), from = $state.raw(null), to = $state.raw(null), open = $state.raw(Object.keys(CITIES));
  let answer = $state.raw(null), problem = $state(''), waiting = $state(false), off = $state(false), slow = $state.raw(null);
  let trip = $state(null), gone = $state(0), step = $state(0), pace = $state(1), better = $state.raw(null), here = $state.raw(null);
  let stage = $state.raw(null), blind = $state(false), end = 'from', node;
  let now = $state(Date.now()), late = $state(null), wet = $state(false), view = $state('behind'), voice = $state(false), loud = $state(false), race = $state(null), sent = $state('');
  const VIEWS = { behind: 'behind', seat: 'driver', sky: 'above' };
  const night = $derived(late ?? isDark?.(now, CITIES[city].at) ?? false), last = $derived(answer ? over([answer, ...answer.others], !hot) : 0);
  let isDark = $state.raw(null); // comes with the map
  let crew; // the code of a crew, from an address that ends in #crew=...
  const ask = asker(), hot = $derived(urgent(who)), total = $derived(answer?.clock.at(-1) ?? 0), left = $derived(Math.max(0, total - gone)), there = $derived(trip !== null && !!answer && left <= 0);
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const basis = $derived(answer && stands(answer.readings)), steps = $derived(answer ? answer.steps.filter((s) => s.street) : []), ride = $derived(answer ? riding(answer, who) : []);
  const NONE = { type: 'FeatureCollection', features: [] };
  const spot = (p) => p && [p.lon, p.lat];

  const contest = $derived(answer ? raced(answer, hot, [answer, ...answer.others].map((w) => w.cars)) : []);
  const lanes = $derived(answer ? [answer, ...answer.others].map((w, n) => ({ n, km: w.km, minutes: w.minutes, cars: w.cars, kept: w.kept, done: w.minutes + (hot || !w.cars ? 0 : Math.ceil((5 * (w.cars - 1)) / w.cars)) })) : []);

  onMount(() => {
    let gone = false, made;
    try {
      const code = new URLSearchParams(location.hash.slice(1)).get('crew');
      if (code) { localStorage.setItem('crew', code); history.replaceState(history.state, '', location.pathname); }
      crew = localStorage.getItem('crew') ?? undefined;
      if (CITIES[localStorage.getItem('city')]) city = localStorage.getItem('city');
    } catch { /* no storage: no code, and the first city */ }
    follow();
    (async () => {
      const cities = await question('status');
      if (gone) return;
      off = !!cities.off; if (cities.error) return;
      open = Object.keys(CITIES).filter((k) => cities[k]);
      if (open.length && !open.includes(city)) move(open[0]);
    })();
    let shown;
    import('./stage.js').then(async (m) => { const { dark } = await import('./sky.js'); isDark = dark; shown = city; return m.stage(node, { onpick: tap, reduced, city, centre: CITIES[city].at, night }); }).then((s) => {
      made = s; if (gone) return s.remove();
      if (city !== shown) go(s); // another city was chosen while the map was loading
      stage = s;
    }).catch((e) => { console.error(e); blind = true; });
    const leave = () => trip && navigator.sendBeacon('/api/stop', JSON.stringify({ trip }));
    addEventListener('pagehide', leave); addEventListener('hashchange', follow);
    const minute = setInterval(() => (now = Date.now()), 60_000);
    return () => { gone = true; leave(); clearInterval(minute); removeEventListener('hashchange', follow); removeEventListener('pagehide', leave); made?.remove(); };
  });

  // the slow roads of the city, again every five minutes
  $effect(() => {
    const now = city; let on = true; slow = null;
    const read = async () => { const s = await question(`slow?city=${now}`); if (on && s.features) slow = s; };
    read(); const id = setInterval(read, 300_000);
    return () => { on = false; clearInterval(id); };
  });
  // a new start, end, driver or city asks again. An answer to an older question is dropped.
  $effect(() => {
    const q = { city, who, from: spot(from), to: spot(to), crew };
    answer = null; problem = '';
    if (!q.from || !q.to) { ask.drop(); waiting = false; return; }
    waiting = true;
    ask('route', q).then((a) => { if (!a) return; waiting = false; if (a.error) { problem = a.error; off = !!a.off; } else { answer = a; off = false; } });
  });
  $effect(() => { stage?.show({ city, who, from, to, answer, driving: trip !== null && !!answer, slow: slow ?? NONE, night, wet, view }); });

  /** Opens the trip of a link. The address is clean again afterwards. */
  function follow() {
    const t = trip === null && read(location.hash, CITIES, WHO); if (!t) return;
    history.replaceState(history.state, '', location.pathname);
    move(t.city); who = t.who; from = t.from; to = t.to;
  }
  const link = () => `${location.origin}${location.pathname}${write({ city, who, from, to })}`;
  const asked = $derived(from && to ? { city, from: spot(from), to: spot(to) } : null);
  async function share() {
    const url = link();
    try { await navigator.clipboard.writeText(url); sent = 'link copied'; } catch { sent = ''; prompt_ = url; }
    setTimeout(() => (sent = ''), 2500);
  }
  let prompt_ = $state('');
  const racing = $derived(race !== null);
  // the race: a minute takes a second
  $effect(() => { answer; who; race = null; prompt_ = ''; });
  $effect(() => {
    if (!racing || !stage) return;
    const s = stage, end = last, crowd = !hot, from_ = performance.now(); let id;
    const tick = (t) => { const at = Math.min(end, ((t - from_) / 1000) * 60); s.race(at, crowd); if (Math.floor(at / 60) !== untrack(() => race)) race = Math.floor(at / 60); if (at < end) id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(id); s.race(null); };
  });
  // the siren of the trip
  $effect(() => { if (loud && hot && trip !== null && !there) return siren(); });
  $effect(() => { if (!voice || trip === null) hush(); });
  function keys(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(input|textarea|select)$/i.test(e.target.tagName)) return;
    const k = e.key.toLowerCase(), names = Object.keys(VIEWS);
    if (k === 'n') late = !night; else if (trip === null) return;
    else if (k === 'c') view = names[(names.indexOf(view) + 1) % names.length]; else if (k === 'r') wet = !wet; else if (k === 'v') voice = !voice; else if (k === 's' && hot) loud = !loud;
  }

  /** The map is told of the city before it goes there, so that it asks for the right buildings. */
  const go = (s) => { s?.show({ city, from: null, to: null, answer: null }); s?.look(CITIES[city].at); };
  function move(name) {
    if (name === city) return;
    city = name; from = to = null; go(stage);
    try { localStorage.setItem('city', name); } catch { /* no storage: asked again next time */ }
  }
  async function tap(at) {
    const now = city, found = await question(`search?${new URLSearchParams({ city, at: at.join() })}`), p = found[0];
    if (now !== city || trip !== null) return;
    if (!p) { problem = found.error ?? 'that place is more than 500 m from any street in this city.'; return; }
    const place = { name: p[0], kind: p[1], lon: p[2], lat: p[3] }, which = !from ? 'from' : !to ? 'to' : end;
    if (which === 'from') from = place; else to = place;
    end = 'to';
  }

  // --- the trip ---
  let starting = $state(false);
  async function start(next = answer, place = from) {
    if (starting) return;
    const shown = answer; starting = true;
    const s = await begin(next, { city, who, from: spot(place), to: spot(to), crew }, trip);
    starting = false;
    if (answer !== shown) { if (s.trip) question('stop', { trip: s.trip }); return; } // another way was asked for meanwhile
    if (s.error) { problem = s.error; return; }
    answer = s.answer; problem = ''; better = race = null; gone = 0; step = 0; trip = s.trip;
  }
  function stop() { if (trip) question('stop', { trip }); trip = better = null; gone = 0; pace = 1; again(); }
  /** A way can be started once, and it ages: work it out anew. */
  function again() { if (from) from = { ...from }; }
  $effect(() => {
    if (trip === null || !stage || !answer) return;
    const mine = trip; let id, last = performance.now(), told = 0, t = 0, asked = 0, first = true; const said = new Set();
    const tick = (now) => {
      const dt = Math.min(0.5, (now - last) / 1000);
      if (first || now - last >= (reduced ? 5000 : 30)) { // 30 pictures a second are enough, and keep a laptop cool
        last = now; t = first ? 0 : Math.min(total, t + (reduced ? 5 : dt) * pace); first = false;
        const at = stage.ride(t);
        if (now - told > 250 || t >= total) { told = now; gone = t; step = at.step; here = at.at; if (voice) { const words = t >= total ? 'you are there' : announce(at.next, said, pace); if (words) speak(words); } }
        // at a steady speed nobody can tell what is quicker from here
        if (t - asked > AGAIN && total - t > 90 && !answer.steady) { asked = t; look(mine, total - t); }
        if (t >= total) { question('stop', { trip: mine }); return; }
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  });
  /** Looks for a better way from here and offers it for a while. It never switches by itself. */
  async function look(mine, late) {
    const a = await question('route', { city, who, from: here, to: spot(to), trip: mine });
    if (trip !== mine || a.error) return;
    const saved = late - a.clock.at(-1);
    better = saved > 45 ? { minutes: Math.max(1, Math.round(saved / 60)), without: a.avoided[0] ?? '', until: gone + 60 } : null;
  }
  $effect(() => { if (better && gone > better.until) better = null; });
  /** The car has moved on since the offer, so the way is worked out again from where it is. */
  async function take() {
    const mine = trip, at = { lon: here[0], lat: here[1] }, a = await question('route', { city, who, from: here, to: spot(to), trip: mine });
    if (trip !== mine) return;
    better = null;
    if (a.error) problem = a.error; else start(a, at);
  }
</script>

<svelte:window onkeydown={keys} />
<main class={['sheet', 'map', { lost: hot, driving: trip, night }]}>
  <div class="trip">
    {#if trip}<span>to</span><b>{to.name.toLowerCase()}</b>
    {:else}
      {#if open.length > 1}<span class="in">in</span>
      <div class="cities" role="group" aria-label="City">
        {#each open as c (c)}<button type="button" aria-pressed={city === c} onclick={() => move(c)}>{CITIES[c].name.toLowerCase()}</button>{/each}
      </div>{/if}
      <Search label="from" {city} {who} value={from} onpick={(p) => { from = p; end = 'to'; }} onfocus={() => (end = 'from')} />
      <Search label="to" {city} {who} near={spot(from)} value={to} onpick={(p) => (to = p)} onfocus={() => (end = 'to')} />
    {/if}
  </div>
  <h1 aria-live="polite">
    {#if there}you are <br />there.
    {:else if trip}<em>{Math.max(1, Math.round(left / 60))}</em>{Math.round(left / 60) > 1 ? 'minutes' : 'minute'} left.
    {:else if race !== null}<em>{race}</em>{race === 1 ? 'minute' : 'minutes'} {race * 60 >= last ? 'and all are there.' : 'on the road.'}
    {:else if answer}<em>{answer.minutes}</em>{answer.minutes > 1 ? 'minutes' : 'minute'}, {hot ? 'the quickest.' : 'shared fairly.'}
    {:else if waiting}<em>…</em>weighing every way.
    {:else}where <br />to?{/if}
  </h1>
  {#if problem}<p class="say" role="alert"><b>sorry:</b> {problem}</p>
  {:else if there}<p class="say"><b>arrived:</b> {answer.km} km, drawn at {answer.steady ? 'one steady' : 'the forecast'} speed.</p>
  {:else if trip}<p class="say"><b>{ride[0]}:</b> {ride[1]}</p>
  {:else if race !== null}<p class="say"><b>{contest[0]}</b> {contest[1]}</p>
  {:else if answer}<p class="say"><b>{basis[0]}</b> {basis[1]} {say(answer, who)}</p>
  {:else}<p class="say">{#if off}<b>routing is off:</b> the map still works. {help()}{:else}pick a start and an end, or tap them on the map. {hot ? 'every way is weighed by the forecast, and the quickest wins.' : 'trips are spread so that no road takes them all.'}{/if}</p>{/if}
  {#if better && !there}<button type="button" class="better" onclick={take}>{better.minutes} min quicker{better.without ? `, without ${better.without.toLowerCase()}` : ''}. take it</button>{/if}
  {#if race !== null}
    <ol class="marks">
      {#each lanes as l (l.n)}<li class={{ now: race >= l.done }}><span>{l.n ? `another way, ${l.km} km` : `this way, ${l.km} km`}{hot ? '' : l.kept ? ': kept clear' : `: ${l.cars} drivers`}</span><i>{race >= l.done ? 'there' : `${l.minutes} min`}</i></li>{/each}
    </ol>
  {:else if answer && !there && (trip || hot)}
    <ol class="marks">
      {#each steps.slice(trip ? Math.max(0, steps.findLastIndex((s) => s.at <= (answer.steps[step]?.at ?? 0))) : 0).slice(0, 5) as s, i (s.at)}<li class={{ now: !i }}><span>{i + 1}. {s.turn === 'back' ? 'turn round, ' : ''}{s.street.toLowerCase()}</span><i>{long(s.metres)}</i></li>{/each}
    </ol>
  {/if}
  {#if answer && !trip && !hot && race === null && asked}<Leave q={asked} {from} {to} {link} />{/if}
  {#if !trip}
    <div class="switches" role="group" aria-label="Who is driving">
      {#each WHO as w (w)}<button type="button" aria-pressed={who === w} onclick={() => (who = w)}>{w}</button>{/each}
    </div>
  {/if}
  {#if prompt_}<p class="say">copy this link: <input class="link" readonly value={prompt_} aria-label="Link to this trip" onfocus={(e) => e.target.select()} /></p>{/if}
  {#if hot}<p class="warn">not for real dispatch</p>{/if}
  <div class="foot">
    {#if trip}
      <button type="button" class="big full" onclick={stop}>{there ? 'done' : 'stop'}</button>
      {#if !there}<button type="button" class="pace" aria-pressed={pace > 1} onclick={() => (pace = pace > 1 ? 1 : 8)}>8 times as fast</button>{/if}
    {:else if answer && !blind}<button type="button" class="big full" disabled={starting} onclick={() => start()}>{starting ? 'starting' : answer.keeps ? 'start, clear the road' : 'start'}</button>
      {#if answer.others.length && stage}<button type="button" class="pace" aria-pressed={race !== null} onclick={() => (race = race === null ? 0 : null)}>{hot ? 'race every way' : 'send 100 drivers'}</button>{/if}
      <button type="button" class="pace" onclick={share}>{sent || 'copy link'}</button>{/if}
  </div>
  <div class={['plot', { seated: trip && view === 'seat' }]}>
    <div class="view" bind:this={node} role="application" aria-label="Map of {CITIES[city].name}"></div>
    {#if blind}<p class="blind">this browser cannot draw the map. the way is in the list.</p>{:else if !stage}<p class="blind">drawing {CITIES[city].name.toLowerCase()} …</p>{/if}
    {#if trip && view === 'seat' && !there}<Seat {wet} still={reduced} />{/if}
    {#if stage && !blind}<div class="tools" role="group" aria-label="Picture and sound">
      <button type="button" aria-pressed={night} title="key n" onclick={() => (late = !night)}>night</button>
      {#if trip}<button type="button" aria-pressed={wet} title="key r" onclick={() => (wet = !wet)}>rain</button>
        <i></i>{#each Object.entries(VIEWS) as [k, name] (k)}<button type="button" aria-pressed={view === k} title="key c" onclick={() => (view = k)}>{name}</button>{/each}
        <i></i><button type="button" aria-pressed={voice} title="key v" onclick={() => (voice = !voice)}>voice</button>{#if hot}<button type="button" aria-pressed={loud} title="key s" onclick={() => (loud = !loud)}>siren</button>{/if}{/if}
    </div>{/if}
    <div class="plate">
      <strong>{CITIES[city].name}</strong>
      <span>India</span><small>{CITIES[city].where}</small>
    </div>
    {#if !trip && !blind}<p class="legend">{#if slow?.features.length}<span><i class="slow"></i>under 60% of free speed</span>{/if}<span><i class="green"></i>green</span></p>{/if}
  </div>
  <p class="credit">© OpenStreetMap contributors, © OpenMapTiles, Overture Maps, Google Open Buildings. {trip ? 'paint, windows, road marks, signals, traffic, trees and rain are drawn. rain does not change the minutes.' : 'speeds of streets without a bus are estimated.'} follow the signs on the road.</p>
</main>

<style>
  .map { height: max(100svh, 640px); min-height: 0; padding-top: 58px; --tone: #0B4FD9; --other: #E5362B; --ground: #C2D1F3; }
  .map.lost { --tone: #E5362B; --other: #0B4FD9; --ground: #F4C6BC; }
  .map.night { --bg: #0A1B57; --other: #FF6B57; --tone: #6F9BFF; --ground: #0F1838; } .map.lost.night { --bg: #5C0F0A; --fg: #FDFDFB; --other: #6F9BFF; --tone: #FF6B57; --ground: #2A0D12; }
  .map > * { max-width: 33.5vw; }
  .map .plot { top: 0; width: 62vw; max-width: none; overflow: hidden; background: var(--ground); }
  .view { position: absolute; inset: 0; }
  .map :global(.plot canvas) { inset: auto; }
  .trip { z-index: 4; display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 12px; align-items: baseline; font: 700 clamp(24px, min(2.5vw, 4.6svh), 46px)/1.1 var(--g); letter-spacing: -.05em; }
  .trip > span { opacity: .62; } .trip > b { border-bottom: 3px solid; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cities { display: flex; flex-wrap: wrap; gap: 2px .3em; margin-left: -4px; font-size: clamp(14px, min(1.27vw, 2.5svh), 26px); }
  .cities button { padding: 0 4px; background: none; border: 0; color: inherit; font: inherit; letter-spacing: -.045em; line-height: 1.32; cursor: pointer; } .cities button:hover { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 4px; } .cities [aria-pressed=true] { background: #DDEB3A; color: #141414; }
  h1 { margin-top: .3em !important; } em { margin-top: .1em; }
  .marks li { display: flex; justify-content: space-between; gap: 10px; } .marks i { font-style: normal; white-space: nowrap; } .marks span { overflow: hidden; text-overflow: ellipsis; } .marks .now span { background: #DDEB3A; }
  .marks { margin-top: 12px; }
  .warn { align-self: flex-start; margin: 12px 0 0; padding: 7px 10px; background: #000; color: #fff; font: 700 14px/1 var(--t); }
  .better { align-self: flex-start; margin-top: 12px; padding: 9px 12px; background: #DDEB3A; color: #141414 !important; border: 4px solid #141414; text-align: left; font: 700 17px/1.2 var(--g); letter-spacing: -.02em; }
  .foot { display: flex; flex-wrap: wrap; align-items: center; gap: 0 18px; } .foot .full { background: var(--fg); color: var(--bg); border-color: var(--fg); }
  .pace { margin-top: 14px; padding: 0 4px; background: none; border: 0; font: 700 17px/1.4 var(--g); letter-spacing: -.02em; } .pace:hover { text-decoration: underline; text-underline-offset: 4px; } .pace[aria-pressed=true] { background: #DDEB3A; color: #141414; }
  .plate { z-index: 3; } .seated .plate { display: none; }
  .legend { position: absolute; z-index: 3; right: 0; bottom: 0; display: flex; gap: 18px; margin: 0; padding: 9px 14px 8px; background: #F0EDE3; color: #141414; font: 700 13px/1 var(--t); }
  .legend i { display: inline-block; width: 26px; height: 6px; margin-right: 7px; vertical-align: 2px; background: var(--other); } .legend .green { height: 12px; vertical-align: -1px; background: repeating-linear-gradient(135deg, var(--tone) 0 1.5px, var(--ground) 1.5px 5px); }
  .tools { position: absolute; z-index: 4; left: 0; bottom: 0; display: flex; flex-wrap: wrap; gap: 2px 12px; padding: 7px 14px 6px; background: #F0EDE3; color: #141414; } .tools i { width: 2px; margin: 2px 0; background: #141414; opacity: .25; }
  .tools button { padding: 1px 4px; margin: 0 -4px; background: none; border: 0; font: 700 14px/1.3 var(--g); letter-spacing: -.02em; } .tools button:hover { text-decoration: underline; text-underline-offset: 3px; } .tools [aria-pressed=true] { background: #DDEB3A; }
  .link { width: 100%; margin-top: 4px; padding: 4px 6px; background: #F0EDE3; color: #141414; border: 0; font: 400 14px/1.3 var(--t); }
  .blind { position: absolute; inset: 40% 12% auto; margin: 0; font: 700 18px/1.4 var(--t); color: #141414; }
  /* signs stand on a post. The board slides along it to stay inside the picture */
  .map :global(.sign) { pointer-events: none; color: #141414; }
  .map :global(.sign .board) { background: #F0EDE3; border: 4px solid #141414; padding: 5px 8px 6px; white-space: nowrap; font: 700 15px/1 var(--g); letter-spacing: -.02em; }
  .map :global(.sign.name::after), .map :global(.sign.turn::after) { content: ''; display: block; width: 4px; height: 40px; margin: 0 auto; background: #141414; }
  .map :global(.sign.foot i) { display: block; width: 14px; height: 9px; box-sizing: content-box; border: 5px solid #141414; box-shadow: 0 0 0 3px #FDFDFB; }
  .map :global(.sign.way .board) { border-width: 2px; padding: 4px 6px 3px; font: 700 13px/1 var(--t); letter-spacing: 0; }
  .map :global(.sign.turn .board) { display: flex; align-items: center; gap: 9px; padding: 6px 11px 7px 7px; background: #DDEB3A; font-size: 18px; } .map :global(.sign.turn::after) { height: 68px; }
  .map :global(.sign.turn svg) { width: 26px; height: 26px; } .map :global(.sign.turn small) { font: 700 13px/1 var(--t); letter-spacing: 0; }
  /* the letterhead stands at the end of the panel, circles only */
  :global(.top.dark:has(+ .map) .home .lines) { display: none; }
  :global(.top.dark:has(+ .map.night)) { color: #FDFDFB !important; }
  @media (min-width: 701px) and (orientation: landscape), (min-width: 1001px) { :global(.top.dark:has(+ .map) .home) { position: absolute; right: calc(64vw + 12px); top: 14px; } }
  @media (max-width: 1000px) and (orientation: portrait), (max-width: 700px) {
    .map { height: 100svh; min-height: 620px; padding: 48px 16px 14px; overflow: hidden; } .map > * { max-width: none; }
    .map .trip { order: -3; font-size: 26px; } .trip > .in { display: none; } .cities { grid-column: 1 / -1; justify-content: space-between; font-size: 16.5px; } .map .plot { order: -2; flex: 1 1 0; width: auto; height: auto; min-height: 0; margin: 12px -16px 10px; }
    .map h1 { order: -1; display: flex; align-items: flex-end; gap: 10px; margin: 0 !important; padding-top: 4px; font-size: 25px; line-height: .95; } .map h1 :global(br) { display: none; } .map em { margin: 0 0 0 -.04em; font-size: 80px; }
    .map .say { margin-top: 8px; } .driving .say { display: none; } .marks { margin-top: 8px; } .marks li + li { display: none; } .switches { justify-content: space-between; margin-top: 8px !important; } .warn { margin-top: 8px; }
    .foot { justify-content: space-between; } .foot .full { flex: 1 0 100%; margin-top: 10px; padding: 9px; font-size: 22px; } .foot .pace { margin-top: 6px; font-size: 16px; }
    .tools { gap: 0 9px; padding: 5px 11px 4px; } .tools button { font-size: 13px; } .map .credit { padding-top: 8px; font-size: 10.5px; }
    .map .plate { left: auto; right: 12px; padding: 5px 9px 4px; } .plate strong { font-size: 17px !important; } .plate span, .plate small { display: none !important; } .driving .plate { display: none; }
    .legend { gap: 10px; padding: 6px 9px 5px; font-size: 11px; } .legend i { width: 18px; } .map :global(.sign .board) { border-width: 3px; font-size: 13px; } .map :global(.sign.turn .board) { font-size: 14px; }
  }
</style>
