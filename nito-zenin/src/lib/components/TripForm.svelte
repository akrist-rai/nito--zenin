<script lang="ts">
  import {matchingStops, type Stop} from '#lib/trip.ts';

  let {stops, from, to, period = $bindable('observed'), hour = $bindable(18), picking, disabled = false, status, onuse, onswap, onperiod, onpick, ondriving}: {
    stops: Map<string, Stop> | null; from: string; to: string; period: string; hour: number; picking: boolean; disabled?: boolean;
    status: string; onuse: (which: 'origin' | 'destination', id: string) => void; onswap: () => void; onperiod: () => void; onpick: () => void; ondriving?: (() => void) | null;
  } = $props();

  let origin = $state('');
  let destination = $state('');
  let side = $state<'origin' | 'destination' | null>(null);
  let query = $state('');
  let results = $state<Stop[] | null>(null);
  let box: HTMLDivElement | undefined = $state();

  // The text boxes show the chosen stop names; typing replaces them until a stop is chosen or Escape restores them.
  $effect(() => { origin = stops?.get(from)?.name || ''; });
  $effect(() => { destination = stops?.get(to)?.name || ''; });
  const restore = () => { origin = stops?.get(from)?.name || ''; destination = stops?.get(to)?.name || ''; results = null; };

  function find(which: 'origin' | 'destination', text: string) {
    if (!stops) return;
    side = which; query = text;
    results = matchingStops(stops, which, text);
  }
  const input = (which: 'origin' | 'destination') => ({
    onfocus: (e: FocusEvent) => { if (!stops) return; (e.currentTarget as HTMLInputElement).select(); find(which, (e.currentTarget as HTMLInputElement).value); },
    oninput: (e: Event) => find(which, (e.currentTarget as HTMLInputElement).value),
    onkeydown: (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); restore(); }
      if ((e.key === 'Enter' || e.key === 'ArrowDown') && results) {
        e.preventDefault();
        const b = box?.querySelector('button');
        if (e.key === 'Enter') b?.click(); else b?.focus();
      }
    },
  });
  function listKey(e: KeyboardEvent) {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      ((e.key === 'ArrowDown' ? b.nextElementSibling : b.previousElementSibling) as HTMLElement | null)?.focus();
    } else if (e.key === 'Escape') {
      document.getElementById(side ?? 'origin')?.focus();
      restore();
    }
  }
  function outside(e: MouseEvent) {
    if (results && !(e.target as HTMLElement).closest('.point,#results')) restore();
  }
  const choose = (s: Stop) => { results = null; onuse(side ?? 'origin', s.id); };
</script>

<svelte:document onclick={outside} />

<div class="locations">
  <label class="point"><span class="dot" aria-hidden="true">A</span><input type="search" id="origin" placeholder="Starting stop" autocomplete="off" aria-label="Starting stop" aria-controls="results" bind:value={origin} {disabled} {...input('origin')}></label>
  <label class="point"><span class="dot" aria-hidden="true">B</span><input type="search" id="destination" placeholder="Destination stop" autocomplete="off" aria-label="Destination stop" aria-controls="results" bind:value={destination} {disabled} {...input('destination')}></label>
  <button id="swap" class="icon" aria-label="Swap stops" title="Swap stops" {disabled} onclick={onswap}>⇅</button>
  {#if results}
    <div id="results" role="group" aria-label="Matching stops" bind:this={box} onkeydown={listKey}>
      {#each results as s, i (s.id)}
        <button data-index={i} onclick={() => choose(s)}><span>{s.name}<small>{s.id} · {s.pos.map((x) => x.toFixed(3)).join(', ')}</small></span></button>
      {:else}
        <p style="padding:14px">No matching covered stops</p>
      {/each}
    </div>
  {/if}
</div>
<div class="period">
  <label><select id="period" aria-label="Observation period" bind:value={period} {disabled} onchange={onperiod}><option value="observed">Observed hour</option><option value="forecast">Next hour forecast</option><option value="typical">Typical hour</option></select></label>
  {#if period === 'typical'}
    <select id="hour" aria-label="Typical hour" bind:value={hour} {disabled} onchange={onperiod}>
      {#each Array.from({length: 24}, (_, h) => h) as h (h)}<option value={h}>{String(h).padStart(2, '0')}:00</option>{/each}
    </select>
  {/if}
  <button id="pick" class:active={picking} aria-pressed={picking} title="Pick two endpoints on the map" {disabled} onclick={onpick}>pick on map</button>
</div>
<div id="status" role="status">{status}{#if ondriving}<br><button class="outline" onclick={ondriving}>check street directions ↗</button>{/if}</div>
