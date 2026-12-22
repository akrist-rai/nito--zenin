<script lang="ts">
  import {onMount} from 'svelte';
  import {chooseTheme, foldIsOpen, foldStart, foldToggled, revealRow, type DecisionRow} from '#lib/decisionlog.ts';

  type Chip = {id: string; label: string; count: number};
  let {rows, process, processSummary, chips, before, after}: {rows: DecisionRow[]; process: DecisionRow[]; processSummary: string; chips: Chip[]; before: string; after: string} = $props();

  // Without script both tables are complete and the buttons stay hidden; with it, a theme button filters the rows.
  let ready = $state(false);
  let fold = $state({...foldStart});
  const active = $derived(fold.active);
  const all = $derived([...rows, ...process]);
  const pick = (list: DecisionRow[]) => (active === 'all' ? list : list.filter((r) => r.themes.includes(active)));
  const shown = $derived(pick(rows));
  const shownProcess = $derived(pick(process));

  // A link to #D07 must land on a visible row: show every theme, and open the folded process entries when the target is one of them.
  function reveal() {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id) return;
    fold = revealRow(fold, process.some((r) => r.id === id));
    // the row may only just have been drawn; look again after the DOM updated
    queueMicrotask(() => document.getElementById(id)?.scrollIntoView());
  }
  onMount(() => {
    ready = true;
    reveal();
    addEventListener('hashchange', reveal);
    return () => removeEventListener('hashchange', reveal);
  });
</script>

{#snippet table(list: DecisionRow[])}
  <table class="dec-table">
    <thead><tr><th scope="col">ID and date (IST)</th><th scope="col">Decision</th><th scope="col">Cost if wrong</th></tr></thead>
    <tbody>
      {#each list as r (r.id)}
        <tr class="dec" id={r.id} data-themes={r.themes.join(' ')}>
          <td data-label="ID and date">{@html r.when}</td>
          <td data-label="Decision">{@html r.main}</td>
          <td data-label="Cost if wrong">{@html r.cost}</td>
        </tr>
      {/each}
    </tbody>
  </table>
{/snippet}

<!-- before/after and every cell are first-party HTML rendered at build time (src/lib/generated.ts). -->
{@html before}
<div class="declog">
  <fieldset class="dec-filter" hidden={!ready}>
    <legend>Filter by theme</legend>
    <button type="button" class="dec-chip" aria-pressed={active === 'all'} onclick={() => (fold = chooseTheme(fold, 'all'))}>All ({all.length})</button>
    {#each chips as chip (chip.id)}
      <button type="button" class="dec-chip" aria-pressed={active === chip.id} onclick={() => (fold = chooseTheme(fold, chip.id))}>{chip.label} ({chip.count})</button>
    {/each}
  </fieldset>
  <p class="dec-count" aria-live="polite" hidden={!ready}>Showing {shown.length + shownProcess.length} of {all.length} decisions</p>
  {@render table(shown)}
  {#if process.length}
    <!-- Process entries (how the work was run) stay in the journal but are folded by default; a filter or a link into them opens the fold. -->
    <details class="dec-process" open={foldIsOpen(fold, shownProcess.length)} ontoggle={(e) => (fold = foldToggled(fold, e.currentTarget.open, shownProcess.length))}>
      <summary>{@html processSummary}</summary>
      {@render table(shownProcess)}
    </details>
  {/if}
</div>
{@html after}
