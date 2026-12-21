<script lang="ts">
  import '../../styles/apps.css';
  import '../../styles/dark.css';
  import '../../styles/planner.css';
  import {onDestroy, onMount, tick} from 'svelte';
  import Explorer from '#lib/components/Explorer.svelte';
  import Inspect from '#lib/components/Inspect.svelte';
  import MapView from '#lib/components/Map.svelte';
  import RouteResult from '#lib/components/RouteResult.svelte';
  import SignalPanel from '#lib/components/SignalPanel.svelte';
  import TripForm from '#lib/components/TripForm.svelte';
  import {filterRows, riskDirection} from '#lib/explorer.ts';
  import {apiBase, docHref, GITHUB_URL, homeHref, labHref} from '#lib/links.ts';
  import {collectCity, getCities, getNetwork, getPlan} from '#lib/planner-api.ts';
  import type {FuelSettings, LatLon, Plan, Row, Snapshot} from '#lib/planner-types.ts';
  import {label, signalIndex, type SignalNode} from '#lib/signals.ts';
  import {exportTrip, stopIndex, type Stop} from '#lib/trip.ts';

  const api = {apiBase: apiBase()};
  const modeLabels: Record<string, string> = {profile: 'Hourly profile', residual: 'Residual trees', persistence: 'Last observation', mlp: 'Local MLP', graph_mlp: 'Graph + MLP', trees: 'Boosted trees', spatial_mamba: 'Spatial Mamba', router: 'Adaptive router'};
  const title = (s: string) => s[0].toUpperCase() + s.slice(1);

  // Large objects are replaced, never mutated: $state.raw keeps them out of deep proxies.
  let cities = $state.raw<string[]>([]);
  let city = $state('');
  let data = $state.raw<Snapshot | null>(null);
  let rows = $state.raw<Map<string, Row> | null>(null);
  let stops = $state.raw<Map<string, Stop> | null>(null);
  let signals = $state.raw<Map<number, SignalNode>>(new Map());
  let plan = $state.raw<Plan | null>(null);
  let selected = $state('time');
  let mode = $state<'plan' | 'explore' | 'signals'>('plan');
  let from = $state('');
  let to = $state('');
  let period = $state('observed');
  let hour = $state(18);
  let settings = $state<FuelSettings>({price: 100, stops: 1, idle: 0.5});
  let status = $state('');
  let statusAction = $state(false);
  let toastText = $state('');
  let reloadLabel = $state('Loading');
  let reloadTitle = $state('Reload local observations');
  let expanded = $state(false);
  let ready = $state(false);
  let now = $state(Date.now());
  let pick = $state<'origin' | 'destination' | null>(null);
  let pickedOrigin = $state.raw<LatLon | null>(null);
  let activeLink = $state.raw<Row | null>(null);
  let activeSignal = $state.raw<SignalNode | null>(null);
  let normalLayers = $state({traffic: true, signal: false, bump: false});
  let signalLayers = $state({traffic: false, signal: true, bump: false});
  let filter = $state('all');
  let search = $state('');
  let signalSearch = $state('');
  let tileOK = $state(false);
  let dialogKind = $state<null | 'fuel' | 'info' | 'driving' | 'refresh'>(null);
  let refreshBusy = $state(false);
  let refreshProgress = $state('');
  let dialogEl: HTMLDialogElement | undefined = $state();
  let mapView: MapView | undefined = $state();
  let aside: HTMLElement | undefined = $state();
  let geography: HTMLElement | undefined = $state();

  let requestId = 0, networkId = 0, toastTimer: ReturnType<typeof setTimeout> | undefined, interval: ReturnType<typeof setInterval> | undefined;
  let pendingPlan: AbortController | undefined, pendingCity: AbortController | undefined, pendingCities: AbortController | undefined;

  const exploring = $derived(mode !== 'plan');
  const signalView = $derived(mode === 'signals');
  const layers = $derived(signalView ? signalLayers : normalLayers);
  const risk = $derived(riskDirection(filter));
  const explorerRows = $derived(data ? filterRows(data.rows, filter, search) : []);
  const visibleRows = $derived(exploring && !signalView ? explorerRows : null);
  const historic = $derived(data ? now / 1000 - data.source_updated > 1800 : false);
  const asof = $derived(data ? `${historic ? 'Saved' : 'Updated'} ${data.ist.slice(11, 16)} IST` : reloadLabel);
  const snapshotDate = $derived(data ? `${historic ? 'Saved' : 'Updated'} ${data.ist.slice(0, 16).replace('T', ' ')} IST` : '');
  const canDirections = $derived(Boolean(stops && from && to && from !== to && stops.has(from) && stops.has(to)));

  function toast(text: string, ms = 4000) {
    clearTimeout(toastTimer);
    toastText = text;
    if (ms && text) toastTimer = setTimeout(() => (toastText = ''), ms);
  }
  const showMap = () => { if (innerWidth <= 800) geography?.scrollIntoView({behavior: 'smooth'}); };
  const clearInspect = () => { activeLink = null; activeSignal = null; };
  const closeDialog = () => dialogEl?.close();
  function cancelPick() { pick = null; pickedOrigin = null; toast(''); }

  $effect(() => {
    if (dialogKind && dialogEl && !dialogEl.open) dialogEl.showModal();
  });

  // ---------- data ----------
  async function loadCities() {
    pendingCities?.abort();
    const mine = (pendingCities = new AbortController());
    const out = await getCities({...api, signal: mine.signal}).catch(() => null);
    if (!out || mine.signal.aborted) return;
    if (!out.ok) {
      reloadLabel = 'Retry';
      status = out.message;
      return;
    }
    cities = out.cities;
    city = out.cities[0] ?? '';
    if (out.firstRun) {
      reloadLabel = 'Get data';
      status = 'Choose a city and use refresh to collect the first hour of bus observations.';
      openRefresh();
    } else await load();
  }

  async function load() {
    if (!city) return;
    const id = ++networkId;
    pendingCity?.abort(); pendingPlan?.abort();
    const mine = (pendingCity = new AbortController());
    signals = new Map(); signalSearch = '';
    requestId++; plan = null; data = null; stops = null; rows = null; from = ''; to = ''; selected = 'time';
    period = 'observed'; filter = 'all'; search = '';
    status = 'Loading observations…'; statusAction = false; clearInspect(); cancelPick();
    try {
      const out = await getNetwork(city, {...api, signal: mine.signal});
      if (id !== networkId) return;
      if (out.kind === 'missing') {
        reloadLabel = 'Get data';
        status = 'Use refresh to collect an hour of bus observations.';
        openRefresh();
        return;
      }
      const next = out.data;
      signals = signalIndex(next);
      rows = new Map(next.rows.map((r) => [r.id, r]));
      stops = stopIndex(next.rows);
      data = next;
      now = Date.now();
      reloadTitle = `Reload local observations · ${next.ist}${historic ? ' · over 30 minutes old' : ''}`;
      await calculate(true);
    } catch (e) {
      if (id === networkId && (e as Error).name !== 'AbortError') {
        reloadLabel = 'Get data';
        status = (e as Error).message;
        toast((e as Error).message);
      }
    }
  }

  async function calculate(auto = false) {
    if (!data) return;
    const id = ++requestId;
    pendingPlan?.abort();
    cancelPick(); clearInspect(); plan = null; statusAction = false;
    if (!auto && (!from || !to)) { status = 'Select two stops to compare routes.'; return; }
    const mine = (pendingPlan = new AbortController());
    status = 'Comparing corridors…';
    try {
      const result = await getPlan(data.city, {origin: from, destination: to, period: period as 'observed', hour, stamp: data.source_updated, ...settings}, {...api, signal: mine.signal});
      if (id !== requestId) return;
      plan = {...result, hour_ist: period === 'typical' ? hour : null};
      from = result.origin; to = result.destination;
      status = '';
      if (!exploring) { await tick(); mapView?.fit(); }
    } catch (e) {
      if (id === requestId && (e as Error).name !== 'AbortError') {
        status = (e as Error).message;
        statusAction = canDirections;
      }
    }
  }

  function choose(key: string) {
    if (!plan) return;
    selected = key; clearInspect();
  }

  function useEndpoint(which: 'origin' | 'destination', id: string) {
    if (which === 'origin') from = id; else to = id;
    if (exploring) setMode('plan');
    calculate();
  }

  function swap() { [from, to] = [to, from]; calculate(); }

  function togglePick() {
    if (!data) return;
    if (pick) { cancelPick(); if (!to) status = 'Choose a destination to continue.'; return; }
    requestId++; pendingPlan?.abort();
    if (!plan) status = 'Select two stops to compare routes.';
    pick = 'origin'; clearInspect();
    toast('Click near a starting stop', 0); showMap();
  }

  function picked(stop: Stop | null) {
    if (!stop) { toast('No covered stop within 900 m. Pick a closer point.', 0); return; }
    if (pick === 'origin') {
      from = stop.id; to = ''; plan = null; pickedOrigin = stop.pos;
      pick = 'destination';
      toast('Pick a destination near a covered stop', 0);
    } else useEndpoint('destination', stop.id);
  }

  function inspect(r: Row) { clearInspect(); activeLink = r; }
  function selectSignal(node: SignalNode) {
    clearInspect();
    activeSignal = node;
    if (!layers.signal) (signalView ? signalLayers : normalLayers).signal = true;
    showMap();
    tick().then(() => mapView?.focusPoint(node.pos));
  }
  function fromList(r: Row) { inspect(r); tick().then(() => { mapView?.fit(); showMap(); }); }
  function fromSegment(r: Row) { inspect(r); tick().then(() => { mapView?.focusLink(r); showMap(); }); }

  async function setMode(next: 'plan' | 'explore' | 'signals') {
    mode = next;
    expanded = false;
    if (aside) aside.scrollTop = 0;
    cancelPick(); clearInspect();
    await tick();
    mapView?.invalidate();
    mapView?.fit();
  }

  function toggleLayer(name: 'traffic' | 'signal' | 'bump') {
    const set = signalView ? signalLayers : normalLayers;
    set[name] = !set[name];
    if (set[name] && name !== 'traffic') toast(name === 'signal' ? 'Mapped traffic signals · phase unknown' : 'Raised traffic calming · mapped locations');
  }

  async function toggleExpanded() { expanded = !expanded; await tick(); mapView?.invalidate(); mapView?.fit(); }

  function download() {
    if (!plan || !data || !rows) return;
    const collection = exportTrip(data.city, rows, plan, selected);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(collection)], {type: 'application/geo+json'}));
    a.download = data.city + '-' + selected + '.geojson';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function chooseHour(h: number) { period = 'typical'; hour = h; calculate(); }

  // ---------- dialogs ----------
  function openRefresh() {
    if (!city) { loadCities(); return; }
    refreshProgress = ''; refreshBusy = false;
    dialogKind = 'refresh';
  }
  async function collect() {
    refreshBusy = true;
    refreshProgress = 'Checking the feed and analysing observations…';
    try {
      const result = await collectCity(city, api);
      if (dialogKind !== 'refresh') return;
      closeDialog();
      await load();
      toast(result.status === 'unchanged' ? 'The source has no newer observation.' : 'Updated the city snapshot.');
    } catch (e) {
      // Read-only copies answer 403 with their reason; it is shown here, the button stays, as in the old planner.
      refreshProgress = (e as Error).message;
      refreshBusy = false;
    }
  }
  function saveFuel(e: SubmitEvent) {
    e.preventDefault();
    const form = new FormData(e.currentTarget as HTMLFormElement);
    settings = {price: Number(form.get('price')), stops: Number(form.get('stops')), idle: Number(form.get('idle'))};
    closeDialog();
    calculate();
  }
  const osmDirections = $derived(stops && from && to && stops.has(from) && stops.has(to)
    ? 'https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=' + encodeURIComponent(stops.get(from)!.pos.join(',') + ';' + stops.get(to)!.pos.join(','))
    : null);
  const hasDirections = $derived(canDirections);
  const openDriving = () => { dialogKind = 'driving'; };

  onMount(() => {
    ready = true;
    interval = setInterval(() => (now = Date.now()), 30000);
    loadCities();
  });
  onDestroy(() => {
    clearInterval(interval); clearTimeout(toastTimer);
    pendingPlan?.abort(); pendingCity?.abort(); pendingCities?.abort();
  });
</script>

<svelte:head>
  <title>Trip planner · Nito Zenin</title>
  <meta name="description" content="Compare bus-corridor routes by observed bus speed for covered stops in Indian cities. Fastest, shortest and lowest-fuel options, a traffic explorer and a signal map." />
</svelte:head>

<div class="planner" data-sveltekit-reload class:ready>
  <header>
    <a class="wordmark" href={homeHref()}>Nito Zenin</a>
    <nav aria-label="Planner">
      <button class:active={mode === 'plan'} id="planTab" aria-pressed={mode === 'plan'} onclick={() => setMode('plan')}>planner</button>
      <button class:active={mode === 'explore'} id="trafficTab" aria-pressed={mode === 'explore'} disabled={!data} onclick={() => setMode('explore')}>explorer</button>
      <button class:active={mode === 'signals'} id="signalTab" aria-pressed={mode === 'signals'} disabled={!data} onclick={() => setMode('signals')}>signals</button>
      <a href={labHref()} class="labLink">route lab</a>
      <a href={docHref('trip-planner')}>guide</a>
      <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" aria-label="Nito Zenin on GitHub">github</a>
    </nav>
    <div class="tools">
      <button id="reload" aria-label="Refresh observations" title={reloadTitle} disabled={!ready} onclick={openRefresh}><span id="asof">{asof}</span></button>
      <label class="city"><select id="city" aria-label="City" bind:value={city} disabled={!ready || !cities.length} onchange={load}>{#each cities as c (c)}<option value={c}>{title(c)}</option>{/each}</select></label>
      <button class="icon" id="info" aria-label="Data and model information" title="About this map" disabled={!ready} onclick={() => { if (!data) openRefresh(); else dialogKind = 'info'; }}>?</button>
    </div>
  </header>

  <main class:expanded>
    <aside bind:this={aside}>
      <noscript>
        <div class="needsjs" role="note"><strong>The planner needs JavaScript.</strong> It draws a map and asks the local service for route times, so nothing here works with scripts turned off.</div>
      </noscript>
      <small id="snapshotDate">{snapshotDate}</small>
      {#if mode === 'plan'}
        <section id="planner">
          <div class="heading"><h1>Plan a trip</h1><button id="settings" class="icon" aria-label="Fuel settings" title="Fuel settings" disabled={!data || !ready} onclick={() => (dialogKind = 'fuel')}>fuel</button></div>
          <TripForm {stops} {from} {to} bind:period bind:hour picking={pick !== null} disabled={!data} {status} onuse={useEndpoint} onswap={swap} onperiod={async () => { await tick(); calculate(); }} onpick={togglePick} ondriving={statusAction ? openDriving : null} />
          {#if !ready}
            <p class="static-note">The planner compares three routes (fastest, shortest and lowest fuel) between two covered bus stops, using the speeds buses were observed doing in the last hour. It needs JavaScript and the local planner service. <a href={docHref('trip-planner')}>How the planner works</a>.</p>
          {/if}
          {#if plan && data && rows}
            <RouteResult {plan} {rows} {data} {selected} {period} {hour} {modeLabels} onchoose={choose} onhour={chooseHour} onsegment={fromSegment} ondownload={download} ondriving={openDriving} />
          {/if}
        </section>
      {:else if mode === 'signals' && data}
        <section id="junctions"><SignalPanel {data} {signals} bind:search={signalSearch} onselect={selectSignal} /></section>
      {:else if data}
        <section id="explorer"><Explorer {data} {modeLabels} bind:filter bind:search {risk} rows={explorerRows} oninspect={fromList} /></section>
      {/if}
    </aside>

    <section class="geography" aria-label="Route map" bind:this={geography}>
      <MapView bind:this={mapView} {data} {rows} apiBase={api.apiBase} {plan} {selected} {exploring} {signalView} {visibleRows} {layers} {period} {hour} {risk} pickMode={pick} {pickedOrigin} {activeLink} {activeSignal} {signals} endpointStops={stops} oninspect={inspect} onchoose={choose} onselectsignal={selectSignal} onpick={picked} bind:tileOK />
      <div class="overlays" id="layers">
        {#each ['traffic', 'signal', 'bump'] as const as name (name)}
          <button class:active={layers[name]} aria-pressed={layers[name]} onclick={() => toggleLayer(name)}>{title(name === 'signal' ? 'signals' : name === 'bump' ? 'bumps' : name)}</button>
        {/each}
      </div>
      <button id="full" aria-label={expanded ? 'Collapse map' : 'Expand map'} aria-pressed={expanded} onclick={toggleExpanded}>{expanded ? 'collapse' : 'expand'}</button>
      {#if toastText}<div id="toast" role="status">{toastText}</div>{/if}
      <div class="zoom">
        <button id="fit" title="Fit route" aria-label="Fit route" onclick={() => mapView?.fit()}>fit</button>
        <button id="plus" aria-label="Zoom in" onclick={() => mapView?.zoomIn()}>+</button><button id="minus" aria-label="Zoom out" onclick={() => mapView?.zoomOut()}>−</button>
      </div>
      {#if layers.traffic}
        <div class="legend"><b>{risk === 'slow' ? 'Slower %' : risk === 'fast' ? 'Faster %' : 'Speed loss'}</b><em></em>Under 30%<em></em>30–49%<em></em>50%+</div>
      {/if}
      {#if (activeLink || activeSignal) && data}
        <div id="inspect"><Inspect row={activeLink} signal={activeSignal} {data} {modeLabels} onclose={() => { clearInspect(); }} onuse={useEndpoint} onlink={(r) => inspect(r)} /></div>
      {/if}
    </section>
  </main>

  <dialog id="dialog" bind:this={dialogEl} onclose={() => (dialogKind = null)}>
    <form method="dialog"><button class="icon close" aria-label="Close">×</button></form>
    <div id="modal">
      {#if dialogKind === 'fuel'}
        <h2>Petrol assumptions</h2><p>Model a 1,200 kg petrol car moving at bus corridor speeds. Actual fuel use varies with the vehicle and road.</p>
        <form id="fuelForm" onsubmit={saveFuel}><label>Petrol price in ₹ per litre<input type="number" step=".01" min="1" max="500" required name="price" value={settings.price}></label>
          <label>Restarts per kilometre<input type="number" min="0" max="10" step=".1" required name="stops" value={settings.stops}></label>
          <label>Fraction of extra time idling<input type="number" min="0" max="1" step=".01" name="idle" required value={settings.idle}></label><button>Recalculate</button></form>
      {:else if dialogKind === 'info' && data}
        {@const model = data.next_hour}
        <h2>About this map</h2><p>{title(data.city)} · {data.ist.slice(0, 16).replace('T', ' ')} IST<br>{historic ? 'Historical snapshot · over 30 minutes old' : 'Recent snapshot'} · {data.rows.length} links{data.possibly_capped ? ' · coverage capped' : ''}</p>
        <p><a target="_blank" rel="noopener" href="https://api.reclaim.city/docs/#traffic-speeds">Reclaim</a> reports median speeds of buses moving between stops during the preceding hour, including dwell. Typical values come from seven days. Speed loss compares each link with its reference speed.</p>
        <p>Forecast source · <b>{modeLabels[model?.policy || 'profile'] || 'Unavailable'}</b>. {model?.pairs || 0} independent hourly pairs. Adaptive routing requires at least 72 and later validation. A speed at least 25% and 3 km/h above or below typical is unusual. Probabilities appear only after checks on later observations.</p>
        <p>Route times combine bus observations. Paths may include turns or streets unavailable to cars. Fuel cost is a scenario. More than one objective may choose the same path.</p>
        <p>OSM control nodes within 25 m can belong to nearby streets. Several nodes can describe one junction. Bumps include raised tables and humps. A review rank is unconfirmed.</p>
        <p>Use refresh to reload saved data or collect the latest hour of bus observations.</p>
        <a href={homeHref()} target="_blank" rel="noopener">Read the product guide ↗</a>
      {:else if dialogKind === 'driving'}
        <h2>Driving directions</h2>
        <p>Street routes come from OpenStreetMap, not from the bus data, and their times do not use the bus forecasts. This page does not call a routing service itself; the link below opens the two selected stops in OpenStreetMap's own directions page in a new tab, which sends those two coordinates to OpenStreetMap.</p>
        {#if osmDirections && hasDirections}
          <a id="osmLink" href={osmDirections} target="_blank" rel="noopener noreferrer">Open in OpenStreetMap ↗</a>
        {:else}
          <p id="roadError" role="status">Select two stops first.</p>
        {/if}
      {:else if dialogKind === 'refresh'}
        <h2>Update {title(city)}</h2><p>Reload a snapshot saved by your watcher, or request the latest hour of bus observations from Reclaim. Updating the map resets your route.</p>
        {#if data}<button id="saved" onclick={() => { closeDialog(); load(); }}>Reload saved data</button>{/if}
        <p><button id="fresh" disabled={refreshBusy} onclick={collect}>Collect latest hour</button></p><p id="progress" role="status">{refreshProgress}</p>
      {/if}
    </div>
  </dialog>
</div>
