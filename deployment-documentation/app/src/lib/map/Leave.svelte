<script>
  // When to leave: one bar for each time, the time to take, a time to be there by, and a reminder for the calendar.
  import { untrack } from 'svelte';
  import { asker } from './ask.js';
  import { advice, arrival, heights, reminder } from './leave.js';
  import { clock } from './words.js';
  let { q, from, to, link } = $props();

  let day = $state.raw(null), by = $state(''), after = $state(''), goal = $state.raw(null), problem = $state(''), looked = $state.raw(null);
  const ask = asker(), askBy = asker();
  $effect(() => {
    const time = after; day = looked = null; problem = '';
    ask('when', { ...q, ...(time && { after: time }) }).then((a) => { if (a && !a.error) day = a; }); // no answer: the way is shown without it
  });
  $effect(() => {
    const time = by; q; goal = null; problem = '';
    if (!time) { askBy.drop(); return; }
    askBy('when', { ...untrack(() => q), by: time }).then((a) => { if (!a) return; if (a.error) problem = a.error; else goal = a; });
  });
  const tall = $derived(day ? heights(day.slots) : []), words = $derived(goal ? arrival(goal) : day ? advice(day) : null);
  const go = $derived(goal ? (goal.late ? null : goal) : looked ?? day?.best ?? null);
  const shown = $derived(looked && !goal ? [`at ${clock(looked.at)}`, looked === day.slots[0] ? `about ${looked.minutes} min on the road.` : `about ${looked.minutes} min on the road, ${gap(looked.minutes - day.slots[0].minutes)}.`] : words);
  const first = $derived(!day || day.now ? 'now' : `at ${clock(day.slots[0].at)}`);
  const gap = (d) => (d === 0 ? `the same as ${first}` : `${Math.abs(d)} ${d < 0 ? 'less' : 'more'} than ${first}`);
  function save() {
    const url = URL.createObjectURL(new Blob([reminder({ at: go.at, minutes: go.minutes, from: from.name, to: to.name, link: link() })], { type: 'text/calendar' }));
    Object.assign(document.createElement('a'), { href: url, download: 'leave.ics' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
</script>

{#if day}
  <section class="leave" aria-label="When to leave">
    <p aria-live="polite"><b>{shown[0]}</b> {problem || shown[1]}</p>
    {#if day.slots.length > 1}
      <div class="bars" role="group" aria-label="Minutes on the road for each time of leaving">
        {#each day.slots as s, i (s.at)}<button type="button" class={{ best: !goal && s.at === (looked ?? day.best)?.at }} aria-pressed={looked === s} aria-label="leave at {clock(s.at)}, about {s.minutes} minutes" title="{clock(s.at)}, about {s.minutes} min" onclick={() => { by = ''; looked = looked === s ? null : s; }}><i style:height="{tall[i]}%"></i></button>{/each}
      </div>
      <div class="ends"><span>{day.now ? 'now' : clock(day.slots[0].at)}, {day.slots[0].minutes} min</span><span>{clock(day.slots.at(-1).at)}, {day.slots.at(-1).minutes} min</span></div>
    {/if}
    <div class="by"><label>not before <input type="time" bind:value={after} oninput={() => (by = '')} /></label><label>be there by <input type="time" bind:value={by} oninput={() => (after = '')} /></label>{#if go && (go !== day.slots[0] || !day.now)}<button type="button" onclick={save}>remind me at {clock(go.at - 600)}</button>{/if}</div>
  </section>
{/if}

<style>
  .leave { max-width: 33.5vw; margin-top: 12px; padding-top: 9px; border-top: 3px solid; }
  p { margin: 0; font: 400 clamp(14px, min(1.08vw, 2.1svh), 19px)/1.3 var(--t); } p b { padding: 1px 5px; background: #DDEB3A; color: #141414; }
  .bars { display: flex; align-items: flex-end; gap: 2px; height: clamp(30px, 6svh, 64px); margin-top: 8px; }
  .bars button { flex: 1; display: flex; align-items: flex-end; height: 100%; padding: 0; background: none; border: 0; cursor: pointer; }
  .bars i { display: block; width: 100%; background: currentColor; opacity: .38; } .bars button:hover i { opacity: .7; } .bars .best i { background: #DDEB3A; opacity: 1; outline: 2px solid #141414; outline-offset: -2px; }
  .ends { display: flex; justify-content: space-between; margin-top: 3px; font: 700 12px/1.2 var(--t); }
  .by { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 14px; margin-top: 7px; font: 700 16px/1.3 var(--g); letter-spacing: -.02em; }
  .by input { padding: 1px 4px; background: #F0EDE3; color: #141414; border: 0; font: 700 14px/1.3 var(--t); }
  .by button { padding: 1px 6px; background: #DDEB3A; color: #141414; border: 0; font: inherit; letter-spacing: inherit; cursor: pointer; }
  @media (max-width: 1000px) and (orientation: portrait), (max-width: 700px) { .leave { max-width: none; margin-top: 8px; padding-top: 7px; border-top-width: 2px; } .bars { height: 30px; margin-top: 5px; } p { font-size: 13px; } .by { font-size: 14px; margin-top: 4px; } }
</style>
