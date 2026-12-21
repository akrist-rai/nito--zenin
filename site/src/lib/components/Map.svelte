<script lang="ts">
  // The Leaflet map. Leaflet touches `window` when it is imported, so it is imported inside onMount (never during
  // prerender), the map is created there and destroyed in onDestroy. Everything drawn is a function of the props.
  import 'leaflet/dist/leaflet.css';
  import type * as Leaflet from 'leaflet';
  import {onDestroy, onMount, untrack} from 'svelte';
  import type {LatLon, Plan, Row, Snapshot} from '#lib/planner-types.ts';
  import {latLng as ll} from '#lib/trip.ts';
  import {speedAt, type Stop} from '#lib/trip.ts';
  import type {SignalNode} from '#lib/signals.ts';

  type Layers = {traffic: boolean; signal: boolean; bump: boolean};
  let {
    data, rows, apiBase, plan, selected, exploring, signalView, visibleRows, layers, period, hour, risk, pickMode, pickedOrigin,
    activeLink, activeSignal, signals, endpointStops, oninspect, onchoose, onselectsignal, onpick, tileOK = $bindable(false),
  }: {
    data: Snapshot | null; rows: Map<string, Row> | null; apiBase: string; plan: Plan | null; selected: string;
    exploring: boolean; signalView: boolean; visibleRows: Row[] | null; layers: Layers; period: string; hour: number;
    risk: 'slow' | 'fast' | null; pickMode: 'origin' | 'destination' | null; pickedOrigin: LatLon | null;
    activeLink: Row | null; activeSignal: SignalNode | null; signals: Map<number, SignalNode>; endpointStops: Map<string, Stop> | null;
    oninspect: (row: Row) => void; onchoose: (key: string) => void; onselectsignal: (node: SignalNode) => void;
    onpick: (stop: Stop | null) => void; tileOK?: boolean;
  } = $props();

  const safe = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]!);
  const minutes = (s: number) => Math.max(1, Math.round(s / 60));

  let L: typeof Leaflet;
  let map: Leaflet.Map | undefined;
  let el: HTMLDivElement;
  let destroyed = false;
  let ready = $state(false);
  let moved = $state(0);
  let base: Leaflet.LayerGroup, traffic: Leaflet.LayerGroup, paths: Leaflet.LayerGroup, pins: Leaflet.LayerGroup, highlight: Leaflet.LayerGroup, tiles: Leaflet.TileLayer;
  let tileFrame = 0;

  let failed = $state(false);

  onMount(async () => {
    let mod: typeof Leaflet;
    try {
      mod = await import('leaflet');
    } catch {
      failed = true; // the chunk did not load (offline, blocked): say so instead of leaving a blank grey box
      return;
    }
    if (destroyed) return;
    L = (mod as unknown as {default?: typeof Leaflet}).default ?? mod;
    map = L.map(el, {zoomControl: false, zoomAnimation: false, attributionControl: true, preferCanvas: true, minZoom: 10, maxZoom: 18, zoomSnap: 0.25}).setView([12.97, 77.59], 13);
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · <a href="https://api.reclaim.city/docs/#traffic">Reclaim</a>');
    base = L.layerGroup().addTo(map); traffic = L.layerGroup().addTo(map); paths = L.layerGroup().addTo(map);
    pins = L.layerGroup().addTo(map); highlight = L.layerGroup().addTo(map);
    tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 18, updateWhenIdle: true, keepBuffer: 1});
    const coverage = () => {
      const ok = Boolean(map!.getContainer().querySelector('.leaflet-tile-loaded[src^="https:"]'));
      tileOK = ok;
      map!.getContainer().classList.toggle('tilesReady', ok);
    };
    tiles.on('tileload', () => { tileOK = true; map!.getContainer().classList.add('tilesReady'); });
    tiles.on('tileerror tileunload', () => { cancelAnimationFrame(tileFrame); tileFrame = requestAnimationFrame(coverage); });
    map.on('moveend', () => { moved++; });
    map.on('click', (e: Leaflet.LeafletMouseEvent) => {
      if (!pickMode || !endpointStops) return;
      let nearest: Stop | null = null, d = 900;
      for (const p of endpointStops.values()) {
        if (!p[pickMode]) continue;
        const m = map!.distance(e.latlng, p.pos);
        if (m <= d) { nearest = p; d = m; }
      }
      onpick(nearest);
    });
    ready = true;
  });

  onDestroy(() => {
    destroyed = true; // onDestroy also runs during prerender, where there is no map and no window
    if (!map) return;
    cancelAnimationFrame(tileFrame);
    map.remove();
    map = undefined;
  });

  // ---------- imperative API for the page ----------
  const detailPadding = () => {
    const mobile = innerWidth <= 800;
    const size = map!.getSize();
    return {paddingTopLeft: (mobile ? [22, 58] : [Math.min(412, size.x * 0.42), 90]) as [number, number], paddingBottomRight: (mobile ? [48, Math.round(size.y * 0.5)] : [80, 90]) as [number, number], animate: false};
  };
  export function focusLink(row: Row) { map?.fitBounds(row.line.map(ll), {...detailPadding(), maxZoom: 15}); }
  export function focusPoint(pos: LatLon) { map?.fitBounds([pos, pos], {...detailPadding(), maxZoom: tileOK ? 17 : 14.5}); }
  export function fit() {
    if (!map || !data) return;
    if (activeSignal) focusPoint(activeSignal.pos);
    else if (exploring && activeLink) focusLink(activeLink);
    else if (!exploring && plan && rows) {
      const points = plan.paths[selected].links.flatMap((k) => rows.get(k)!.line.map(ll));
      map.fitBounds(points, {paddingTopLeft: [52, 88], paddingBottomRight: [56, 65], maxZoom: 15, animate: false});
    } else map.setView(ll(data.center), 12, {animate: false});
  }
  export function zoomIn() { map?.zoomIn(); }
  export function zoomOut() { map?.zoomOut(); }
  export function invalidate() { map?.invalidateSize(); }
  export function resetView() { if (map && data) map.setView(ll(data.center), 12, {animate: false}); }

  // ---------- drawing ----------
  $effect(() => {
    if (!ready || !map) return;
    const d = data;
    untrack(() => {
      base.clearLayers();
      if (!d) return;
      const [lon, lat, k] = d.center as [number, number, number];
      const angle = Math.PI / 180;
      const position = ([x, y]: number[]): LatLon => [Math.atan(Math.sinh(Math.asinh(Math.tan(lat * angle)) - ((y - 283) / k) * angle)) / angle, lon + (x - 500) / k];
      // The repository's local OSM raster remains usable when remote tiles are unavailable.
      L.imageOverlay(`${apiBase}/api/${d.city}/base`, [position([-360, -245]), position([1360, 811])], {pane: 'tilePane', zIndex: 0}).addTo(base);
      for (const point of d.places) {
        L.marker(position(point.slice(1) as number[]), {interactive: false, keyboard: false, icon: L.divIcon({className: 'landmark', iconSize: [135, 25], html: safe(point[0])})}).addTo(base);
      }
      if (!map!.hasLayer(tiles)) tiles.setZIndex(1).addTo(map!);
      map!.setView(ll(d.center), 12, {animate: false});
    });
  });

  $effect(() => {
    if (!ready || !map) return;
    // dependencies of the traffic and control layers
    void [moved, data, layers.traffic, layers.signal, layers.bump, exploring, signalView, visibleRows, period, hour, risk, pickMode];
    untrack(() => {
      traffic.clearLayers(); pins.clearLayers();
      if (!data) return;
      const bounds = map!.getBounds().pad(0.2), z = map!.getZoom();
      const riskKey = exploring && !signalView ? risk : null;
      if (layers.traffic) {
        for (const r of (exploring && !signalView && visibleRows) || data.rows) {
          const v = speedAt(r, exploring ? 'observed' : period, hour);
          if (!v || !r.free || !r.line.some((p) => bounds.contains(ll(p)))) continue;
          const loss = riskKey ? r.event_probability?.[riskKey] ?? 0 : 1 - v / r.free;
          const color = loss >= 0.5 ? '#e9483f' : loss >= 0.3 ? '#ee9c16' : '#14a77c';
          const line = L.polyline(r.line.map(ll), {color, weight: z > 14 ? 4 : z > 12 ? 2.8 : 2, opacity: exploring ? 0.85 : loss >= 0.3 ? 0.72 : 0.49, bubblingMouseEvents: false, interactive: !pickMode}).addTo(traffic);
          line.on('click', () => oninspect(r));
          line.bringToBack();
        }
      }
      for (const [x, y, type, id] of data.controls) {
        if (!layers[type as 'signal' | 'bump'] || !bounds.contains([y, x])) continue;
        const node = type === 'signal' ? signals.get(id) : undefined;
        if (z >= 14 && type === 'signal' && !pickMode) {
          const m = L.marker([y, x], {title: 'Signal ' + id, icon: L.divIcon({className: 'light node', iconSize: [16, 34]})}).addTo(pins);
          m.on('click', () => node && onselectsignal(node));
          continue;
        }
        const marker = L.circleMarker([y, x], {radius: z > 14 ? 7 : 4.5, weight: 1.7, color: '#fff', fillColor: type === 'signal' ? '#232333' : '#dc671a', fillOpacity: 1, interactive: !pickMode}).addTo(pins);
        if (type === 'signal') marker.on('click', () => node && onselectsignal(node));
        else marker.bindPopup(`<b>Mapped traffic calming</b><br><a target="_blank" rel="noopener" href="https://www.openstreetmap.org/node/${Number(id)}">OSM node ${Number(id)}</a>`);
      }
    });
  });

  $effect(() => {
    if (!ready || !map) return;
    void [plan, selected, exploring, pickMode, pickedOrigin, rows];
    untrack(() => {
      paths.clearLayers();
      if (exploring) return;
      if (!plan || !rows) {
        if (pickedOrigin) L.circleMarker(pickedOrigin, {radius: 8, color: '#0000ff', fillOpacity: 1, interactive: false}).addTo(paths);
        return;
      }
      const p = plan.paths[selected], lines = p.links.map((k) => rows.get(k)!.line.map(ll));
      for (const [key, path] of Object.entries(plan.paths)) {
        if (key === selected) continue;
        const other = path.links.map((k) => rows.get(k)!.line.map(ll));
        L.polyline(other, {weight: 8, color: '#fff', opacity: 0.9, interactive: false}).addTo(paths);
        L.polyline(other, {weight: 5, color: '#a9a9c0', interactive: !pickMode, bubblingMouseEvents: false}).on('click', () => onchoose(key)).addTo(paths);
      }
      L.polyline(lines, {weight: 11, color: '#fff', opacity: 0.96, interactive: false}).addTo(paths);
      L.polyline(lines, {weight: 7, color: '#0000ff', interactive: false}).addTo(paths);
      lines.forEach((line, i) => L.polyline(line, {weight: 12, opacity: 0, interactive: !pickMode, bubblingMouseEvents: false}).on('click', () => oninspect(rows.get(p.links[i])!)).addTo(paths));
      for (const [pos, label] of [[lines[0][0], 'A'], [lines.at(-1)!.at(-1)!, 'B']] as const) {
        L.marker(pos, {interactive: false, keyboard: false, icon: L.divIcon({className: 'end ' + (label === 'B' ? 'finish' : ''), iconSize: [32, 32], iconAnchor: [16, 16], html: `<b><span>${label}</span></b>`})}).addTo(paths);
      }
      const middle = lines[Math.floor(lines.length * 0.5)];
      L.marker(middle[Math.floor(middle.length / 2)], {interactive: false, keyboard: false, icon: L.divIcon({className: 'mapLabel active', iconSize: [67, 32], iconAnchor: [32, 44], html: `<span>${minutes(p.seconds)} min</span>`})}).addTo(paths);
    });
  });

  $effect(() => {
    if (!ready || !map) return;
    void [activeLink, activeSignal];
    untrack(() => {
      highlight.clearLayers();
      if (activeLink) L.polyline(activeLink.line.map(ll), {color: '#232333', weight: 8, interactive: false}).addTo(highlight);
      if (activeSignal) {
        for (const {row} of activeSignal.links) L.polyline(row.line.map(ll), {color: '#0000ff', weight: 4, opacity: 0.55, interactive: false}).addTo(highlight);
        L.circleMarker(activeSignal.pos, {radius: 23, color: '#0000ff', weight: 3, fillOpacity: 0.12, interactive: false}).addTo(highlight);
      }
    });
  });

  $effect(() => {
    if (!ready || !map) return;
    map.getContainer().style.cursor = pickMode ? 'crosshair' : '';
  });
</script>

{#if failed}<div class="mapfail" role="alert"><strong>The map could not be loaded.</strong> Routes and stops still work from the lists on the left. Reload the page to try again.</div>{/if}
<div bind:this={el} id="map" role="application" aria-label="Map of bus corridors. The same choices are available from the stop search boxes."></div>
