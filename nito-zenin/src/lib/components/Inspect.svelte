<script lang="ts">
  import {ends} from '#lib/trip.ts';
  import {label, type SignalNode} from '#lib/signals.ts';
  import type {Row, Snapshot} from '#lib/planner-types.ts';

  let {row = null, signal = null, data, modeLabels, onclose, onuse, onlink}: {
    row?: Row | null; signal?: SignalNode | null; data: Snapshot; modeLabels: Record<string, string>; onclose: () => void;
    onuse: (which: 'origin' | 'destination', id: string) => void; onlink: (row: Row) => void;
  } = $props();
  const num = (x: number | null | undefined, n = 1) => (x == null ? '—' : x.toFixed(n));
  const [a, b] = $derived(row ? ends(row) : ['', '']);
  const p = $derived(row?.event_probability);
</script>

{#if row}
  <button class="close icon" aria-label="Close link details" onclick={onclose}>×</button>
  <h2>{row.origin} → {row.destination}</h2>
  <small>{row.buses} buses · {row.pattern} · {row.length_m} m</small>
  <p><b>{num(row.speed)} km/h observed</b> · {num(row.typical)} typical<br>{num(row.congestion, 0)}% loss · {num(row.delay_s, 0)} s over reference</p>
  <p>Next hour <b>{num(row.next_hour_kmh)} km/h</b> · {row.next_hour_kmh ? modeLabels[row.expert || data.next_hour?.policy || 'profile'] : 'Unavailable'}</p>
  {#if !p}
    <small>Unusual-speed probabilities unavailable</small>
  {:else}
    <div class="probabilities">{#each [['slow', 'Slower'], ['ordinary', 'Usual'], ['fast', 'Faster']] as [key, name] (key)}<span>{name}<strong>{num(((p as Record<string, number>)[key] ?? 0) * 100, 0)}%</strong></span>{/each}</div><small>Next hour · unusual change versus typical speed</small>
  {/if}
  <p>{row.signal == null ? 'Outside map coverage' : row.signal.length + ' signal nodes · ' + (row.bump?.length ?? 0) + ' raised features within 25 m'}</p>
  {#if row.hotspot}<p>{row.hotspot.name} · {row.hotspot.jam_share_pct}% historical jam checks</p>{/if}
  {#if Object.keys(row.review || {}).length}<p>Unconfirmed review candidate. Field verification needed.</p>{/if}
  <div class="foot"><button id="startHere" onclick={() => onuse('origin', a)}>Start here</button><button id="finishHere" onclick={() => onuse('destination', b)}>End here</button></div>
{:else if signal}
  <button class="close icon" aria-label="Close signal details" onclick={onclose}>×</button>
  <small class="eyebrow">MAPPED SIGNAL · {signal.id}</small>
  <h2>{signal.name}</h2>
  <p>Timing unknown · <a href="https://www.openstreetmap.org/node/{Number(signal.id)}" target="_blank" rel="noopener noreferrer">View on OpenStreetMap ↗</a></p>
  <p>{signal.links.length ? 'Bus links within 25 metres' : 'No covered bus links within 25 metres.'}</p>
  <div class="steps">{#each signal.links as l, i (i)}<button onclick={() => onlink(l.row)}><span>{label(l.row)}<small>{num(l.distance)} m from node · {l.row.buses} buses</small></span><b>{num(l.row.speed)} km/h</b></button>{/each}</div>
{/if}
