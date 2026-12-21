<script lang="ts">
  import {label} from '#lib/signals.ts';
  import type {Row, Snapshot} from '#lib/planner-types.ts';

  let {data, modeLabels, filter = $bindable('all'), search = $bindable(''), risk, rows, oninspect}: {
    data: Snapshot; modeLabels: Record<string, string>; filter: string; search: string; risk: 'slow' | 'fast' | null; rows: Row[]; oninspect: (row: Row) => void;
  } = $props();

  const num = (x: number | null | undefined, n = 1) => (x == null ? '—' : x.toFixed(n));
  const median = (field: 'speed' | 'congestion') => {
    const vals = data.rows.map((r) => r[field]).filter((v): v is number => v != null).sort((a, b) => a - b);
    return vals[Math.floor(vals.length / 2)];
  };
  const reviewing = $derived(filter.endsWith('Review'));
  const next = $derived(data.next_hour || {});
  const checked = $derived(data.realised);
  let shown = $state(80);
  $effect(() => { void [filter, search, data]; shown = 80; });
  const found = $derived(rows.length
    ? `${rows.length} links · ${risk ? 'highest probability first' : reviewing ? 'unconfirmed survey candidates' : 'largest delay first'}`
    : reviewing ? 'No candidates passed the evidence checks.' : risk && !data.next_hour?.audit?.events?.active ? 'More hourly evidence is needed for probabilities.' : 'No matches in this snapshot.');
</script>

<h1>Traffic explorer</h1>
<div id="metrics" class="summary"><div><strong>{data.rows.length}</strong><small>Links</small></div><div><strong>{num(median('speed'))}</strong><small>Median km/h</small></div><div><strong>{num(median('congestion'))}%</strong><small>Median loss</small></div></div>
<input id="search" placeholder="Find a road or stop" type="search" aria-label="Search links" bind:value={search}>
<select id="filter" aria-label="Traffic category" bind:value={filter}>
  <option value="all">All links by delay</option><option>unusually slow</option><option>recurring slowdown</option>
  <option value="slowRisk">Next hour · slowdown probability</option>
  <option value="fastRisk">Next hour · speedup probability</option>
  <option value="signal">Near traffic signals</option><option value="bump">Near speed bumps</option>
  <option value="police">Historical hotspots</option><option value="signalReview">Signals for review</option><option value="bumpReview">Bumps for review</option>
</select>
<div id="outlook"><strong>Next hour · {modeLabels[next.policy ?? ''] || 'Unavailable'}</strong>
  <small>{next.coverage || 0} links with estimates · {next.audit?.events?.active ? 'probabilities available' : 'probabilities awaiting local validation'}</small>
  {#if checked?.matched}<small>Last comparison · {num(checked.mae_kmh)} km/h mean absolute error across {checked.matched} links</small>{/if}</div>
<div id="found">{found}</div>
<div id="links">
  {#each rows.slice(0, shown) as r (r.id)}
    <button onclick={() => oninspect(r)}><span>{r.origin} → {r.destination}<small>{r.buses} buses · {num(r.speed)} km/h · {r.pattern}</small></span><b>{risk ? num((r.event_probability?.[risk] ?? 0) * 100, 0) + '%' : num(r.delay_s, 0) + ' s'}</b></button>
  {/each}
  {#if shown < rows.length}<button onclick={() => (shown += 80)}>Show more links</button>{/if}
</div>
