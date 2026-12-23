<script>
  import { untrack } from 'svelte';
  import { stage, layer } from '#lib/stage.js';
  import { place, ground, busy, trips, labels, rain as pour, roadAt, BLUE, RED, INK, YELLOW } from '#lib/kolkata.js';

  let { town, side, alone, shut, match, rain, onroad } = $props();
  let view = null, streets = null, traffic = null, key = '', drawn = null;
  let over = $state(-1), spot = $state([0, 0]);
  const name = $derived(over < 0 ? '' : town.roads[over].name || 'a street without a name');

  let base = {};
  function paint(g, box, clock) {
    const tone = alone ? RED : BLUE, now = `${box.w} ${box.h}`;
    if (now !== key) { key = now; view = place(town.map, box); base = {}; drawn = null; }
    base[tone] ??= layer(box, (c) => ground(c, town, view, box, tone));
    if (drawn !== side) { drawn = side; streets = layer(box, (c) => busy(c, town, side, view, box)); traffic = trips(town, side, view, box, Math.min(900, box.w * 1.15)); }
    g.drawImage(base[tone], 0, 0, box.w, box.h);
    g.drawImage(streets, 0, 0, box.w, box.h);
    traffic(g, clock);
    if (over >= 0) {
      const l = town.roads[over].line;
      g.strokeStyle = INK; g.lineJoin = g.lineCap = 'round';
      for (const [wide, colour] of [[13, INK], [8, YELLOW]]) { g.beginPath(); for (let j = 0; j < l.length; j += 2) g.lineTo(view.x + l[j] * view.k, view.y + l[j + 1] * view.k); g.lineWidth = wide; g.strokeStyle = colour; g.stroke(); }
    }
    if (rain) pour(g, box, clock);
    labels(g, town, view, box, { shut, match, clock, tone });
  }

  const at = (e) => { const b = e.currentTarget.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const move = (e) => { if (e.pointerType !== 'mouse' || !view) return; spot = at(e); over = roadAt(town, view, ...spot); };
  const click = (e) => { const road = view ? roadAt(town, view, ...at(e), 22) : -1; if (road >= 0) onroad(road); };
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions, a11y_no_interactive_element_to_noninteractive_role -->
<canvas class={{ hit: over >= 0 }} {@attach (node) => untrack(() => stage(paint)(node))} role="img" aria-label="Street map of Kolkata with each trip as a moving square. The bridges can also be shut with the buttons in the list." onpointermove={move} onpointerleave={() => (over = -1)} onclick={click}></canvas>
{#if over >= 0}<p class="tip" style="left: {spot[0]}px; top: {spot[1]}px">{name}<br />{shut.has(over) ? 'shut. press to open' : `${Math.round(side.full[over] * 100)}% full. press to shut`}</p>{/if}

<style>
  .hit { cursor: pointer; }
  .tip { position: absolute; margin: 0; transform: translate(-50%, calc(-100% - 16px)); padding: 4px 9px 3px; background: #141414; color: #FDFDFB; font: 700 13px/1.35 var(--t); white-space: nowrap; pointer-events: none; }
</style>
