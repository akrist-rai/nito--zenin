<script lang="ts">
  import type {SignalNode} from '#lib/signals.ts';
  import type {Snapshot} from '#lib/planner-types.ts';

  let {data, signals, search = $bindable(''), onselect}: {data: Snapshot; signals: Map<number, SignalNode>; search: string; onselect: (node: SignalNode) => void} = $props();

  const nodes = $derived([...signals.values()].filter((n) => n.search.includes(search.trim().toLowerCase())).sort((a, b) => b.links.length - a.links.length || a.id - b.id));
  let shown = $state(60);
  $effect(() => { void [search, signals]; shown = 60; });
</script>

<h1>Signal map</h1>
<p id="signalNote">{signals.size ? `OpenStreetMap · ${data.map_info?.timestamp?.slice(0, 10) || 'saved layer'}. Each dot is a mapped node. Several can share one junction. Signal timing is unknown.` : 'No matching signal layer is available for this snapshot.'}</p>
<input id="signalSearch" placeholder="Search nearby stops or node ID" type="search" aria-label="Search signals" bind:value={search}>
<div id="signalCount" role="status">{nodes.length} signal{nodes.length === 1 ? '' : 's'} · {nodes.filter((n) => n.links.length).length} near bus links</div>
<div id="signalList" class="steps">
  {#each nodes.slice(0, shown) as n (n.id)}
    <button onclick={() => onselect(n)}><span class="light" aria-hidden="true"></span><span>{n.name}<small>Node {n.id} · {n.links.length} nearby links</small></span></button>
  {/each}
  {#if shown < nodes.length}<button onclick={() => (shown += 60)}>Show more signals</button>{/if}
</div>
