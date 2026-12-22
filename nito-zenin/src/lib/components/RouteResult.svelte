<script lang="ts">
  import {labHref} from '#lib/links.ts';
  import {label} from '#lib/signals.ts';
  import {speedAt} from '#lib/trip.ts';
  import type {Plan, Row, Snapshot} from '#lib/planner-types.ts';

  let {plan, rows, data, selected, period, hour, modeLabels, onchoose, onhour, onsegment, ondownload, ondriving, showSplitBlock = true}: {
    plan: Plan; rows: Map<string, Row>; data: Snapshot; selected: string; period: string; hour: number; modeLabels: Record<string, string>;
    onchoose: (key: string) => void; onhour: (h: number) => void; onsegment: (row: Row) => void; ondownload: () => void; ondriving: () => void; showSplitBlock?: boolean;
  } = $props();

  const options: Record<string, string> = {time: 'Fastest', distance: 'Shortest', fuel: 'Lowest fuel'};
  const num = (x: number | null | undefined, n = 1) => (x == null ? '—' : x.toFixed(n));
  const minutes = (s: number) => Math.max(1, Math.round(s / 60));
  const periodSpeed = (r: Row) => speedAt(r, period, hour) as number;

  const p = $derived(plan.paths[selected]);
  const segs = $derived(p.links.map((k) => rows.get(k)!));
  const day = $derived(p.profile.map((v) => (v == null ? null : v / 60)));
  const h = $derived(period === 'typical' ? hour : (Number(data.ist.slice(11, 13)) + Number(period === 'forecast')) % 24);
  const difference = $derived(p.forecast_seconds == null ? null : minutes(p.forecast_seconds) - minutes(p.observed_seconds));
  const timing = $derived(difference == null ? 'Partial coverage' : difference === 0 ? 'Similar time' : Math.abs(difference) + ' min ' + (difference > 0 ? 'slower' : 'faster'));
  const delays = $derived(segs.map((v) => Math.max(0, 3.6 * (v.length_m ?? 0) * (1 / periodSpeed(v) - 1 / (v.free ?? 1)))));
  const worst = $derived(delays.indexOf(Math.max(...delays)));
  const source = $derived([...new Set(segs.map((v) => modeLabels[v.expert || data.next_hour?.policy || 'profile']))].join(', '));
  const peak = $derived(Math.max(...day.map((v) => v ?? 0), 1));
  let hover = $state<number | null>(null);
  const shown = $derived(hover ?? h);
  const co = $derived(plan.coordination);
  const counts = $derived(Object.entries(co.counts));
</script>

<div id="trip">
  <div class="heading"><h2>Route options</h2><button id="showCar" class="outline" onclick={ondriving}>driving route</button></div>
  <small class="note">Bus corridors · estimated travel time</small>
  <div id="choices">
    {#each Object.entries(options) as [k, name] (k)}
      {@const o = plan.paths[k]}
      <button class="option {k}" class:active={k === selected} aria-pressed={k === selected} onclick={() => onchoose(k)}>
        <span><strong>{name}</strong><small>{num(o.metres / 1000, 2)} km · ₹{num(o.inr, 2)}</small></span><b>{minutes(o.seconds)} <small>min</small></b>
      </button>
    {/each}
  </div>
  {#if showSplitBlock}
    <details id="split">
      <summary>What if {co.trips} trips leave together?</summary>
      <p>Simulated split across distinct routes, allowing up to 20% extra time against the fastest option at each assignment.</p>
      {#each counts as [key, n] (key)}<div class="row"><span>{options[key]}</span><b>{n} trips</b></div>{/each}
      <p>{counts.length === 1 ? 'All three choices use the same path. ' : ''}Total trip minutes, rounded to the nearest minute</p>
      <div class="row">All on fastest <b>{Math.round(co.fastest_minutes)}</b></div>
      <div class="row">Coordinated <b>{Math.round(co.coordinated_minutes)}</b></div>
      <p>Assumed budget of {co.capacity} extra trips per link. {co.overflow_trips} trips exceed at least one budget. Actual capacity is unknown. This is a hypothetical stress test, and it is compared only with everyone taking the fastest path. Riders who choose for themselves would do better than that baseline, so the gap overstates the benefit.</p>
      <a href={labHref()}>Test two groups at a shared junction →</a>
    </details>
  {/if}
  <div id="details">
    <h2>Trip insights</h2>
    <div class="summary"><div><strong>{Math.round(p.delay / 60)} min</strong><small>Extra time</small></div><div><strong>{p.covered ? p.signal : '—'}</strong><small>Signal nodes</small></div><div><strong>{p.covered ? p.bump : '—'}</strong><small>Bumps</small></div></div>
    <div class="comparison"><div class="row"><b>Same path</b><strong>{timing}</strong></div>
      <small>Observed {minutes(p.observed_seconds)} min → Next hour {p.forecast_seconds ? minutes(p.forecast_seconds) + ' min' : 'unavailable'}</small></div>
    <div class="row"><h3>Typical travel time</h3><small id="barValue">{day[shown] ? `${Math.round(day[shown]!)} min at ${shown}:00` : 'Minutes'}</small></div>
    <div class="chart">
      {#each day as v, i (i)}
        <button aria-label="{i}:00 · {v ? Math.round(v) + ' min' : 'No data'}" title="{i}:00 · {v ? Math.round(v) + ' min' : 'No data'}" style:height="{v ? (100 * v) / peak : 3}%" disabled={!v} class:active={i === h}
          onmouseenter={() => { if (v) hover = i; }} onfocus={() => { if (v) hover = i; }} onmouseleave={() => (hover = null)} onblur={() => (hover = null)} onclick={() => onhour(i)}></button>
      {/each}
    </div>
    <div class="chartlabels"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
    <small>{data.ist.slice(0, 16).replace('T', ' ')} IST · {period === 'forecast' ? source : 'Bus speed estimates'}<br>{p.covered}/{segs.length} mapped links · {num(p.litres, 2)} L petrol scenario</small>
    {#if delays[worst] >= 1}
      <button class="bottleneck" onclick={() => onsegment(segs[worst])}><span><small>Largest delay · {num(delays[worst], 0)} s</small>{label(segs[worst])}</span></button>
    {/if}
    <details><summary>See {segs.length} route segments</summary>
      <div class="steps">{#each segs as v, i (i)}<button onclick={() => onsegment(v)}>{i + 1}. {v.origin} → {v.destination}<b>{num(periodSpeed(v))} km/h</b></button>{/each}</div>
    </details>
  </div>
  <div class="foot"><button id="download" onclick={ondownload}>GeoJSON</button><button id="road" onclick={ondriving}>Driving route ↗</button></div>
</div>
