<script>
  import { untrack } from 'svelte';
  import { W, H } from '#lib/city.js';
  import { drawRoads, drawTrips, roadAt } from '#lib/citydraw.js';

  let { side, alone, closed, onroad } = $props();
  let hover = null;
  let view = { turn: false, scale: 1, x: 0, y: 0 };

  const paint = (node) => {
    const g = node.getContext('2d');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0, last = 0, clock = 0;
    function loop(now) {
      frame = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      if (!still) clock += dt * 14;
      const d = Math.min(2, devicePixelRatio || 1), cw = node.clientWidth, ch = node.clientHeight;
      if (!cw || !ch) return;
      if (node.width !== Math.round(cw * d) || node.height !== Math.round(ch * d)) { node.width = Math.round(cw * d); node.height = Math.round(ch * d); }
      // stand the city on end on a tall screen
      const turn = ch > cw * 1.15;
      const ww = turn ? H : W, wh = turn ? W : H;
      const scale = Math.min(cw / ww, ch / wh);
      view = { turn, scale, x: (cw - ww * scale) / 2, y: (ch - wh * scale) / 2 };
      g.setTransform(d, 0, 0, d, 0, 0);
      g.clearRect(0, 0, cw, ch);
      g.translate(view.x, view.y);
      g.scale(scale, scale);
      if (turn) { g.translate(H, 0); g.rotate(Math.PI / 2); }
      drawRoads(g, side, closed, alone ? '#141414' : '#FDFDFB', hover);
      drawTrips(g, side, clock, alone ? '#141414' : '#DDEB3A');
    }
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  };

  const world = (e) => {
    const b = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - b.left - view.x) / view.scale, y = (e.clientY - b.top - view.y) / view.scale;
    return view.turn ? [y, H - x] : [x, y];
  };
  const move = (e) => { hover = roadAt(...world(e)); e.currentTarget.style.cursor = hover ? 'crosshair' : 'default'; };
  const click = (e) => { const road = roadAt(...world(e), 26); if (road) onroad(road); };
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions, a11y_no_interactive_element_to_noninteractive_role -->
<canvas {@attach (node) => untrack(() => paint(node))} role="img" aria-label="Streets of an invented city with each trip as a moving square. The bridges can also be shut with the buttons below." onpointermove={move} onpointerleave={() => (hover = null)} onclick={click}></canvas>

<style>
  canvas { display: block; width: 100%; height: 100%; }
</style>
