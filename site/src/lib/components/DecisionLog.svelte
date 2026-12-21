<script lang="ts">
  import {onMount} from 'svelte';
  import type {DecisionRow} from '#lib/decisionlog.ts';

  type Chip = {id: string; label: string; count: number};
  let {rows, chips, before, after}: {rows: DecisionRow[]; chips: Chip[]; before: string; after: string} = $props();

  // Without script the table is complete and the buttons stay hidden; with it, a theme button filters the rows.
  let ready = $state(false);
  let active = $state('all');
  onMount(() => {
    ready = true;
    // A link to #D07 must land on a visible row.
    if (location.hash) active = 'all';
  });
  const shown = $derived(active === 'all' ? rows : rows.filter((r) => r.themes.includes(active)));
</script>

<!-- before/after and every cell are first-party HTML rendered at build time (src/lib/generated.ts). -->
{@html before}
<div class="declog">
  <fieldset class="dec-filter" hidden={!ready}>
    <legend>Filter by theme</legend>
    <button type="button" class="dec-chip" aria-pressed={active === 'all'} onclick={() => (active = 'all')}>All ({rows.length})</button>
    {#each chips as chip (chip.id)}
      <button type="button" class="dec-chip" aria-pressed={active === chip.id} onclick={() => (active = chip.id)}>{chip.label} ({chip.count})</button>
    {/each}
  </fieldset>
  <p class="dec-count" aria-live="polite" hidden={!ready}>Showing {shown.length} of {rows.length} decisions</p>
  <table class="dec-table">
    <thead><tr><th scope="col">ID and date (IST)</th><th scope="col">Decision</th><th scope="col">Cost if wrong</th></tr></thead>
    <tbody>
      {#each shown as r (r.id)}
        <tr class="dec" id={r.id} data-themes={r.themes.join(' ')}>
          <td data-label="ID and date">{@html r.when}</td>
          <td data-label="Decision">{@html r.main}</td>
          <td data-label="Cost if wrong">{@html r.cost}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>
{@html after}
