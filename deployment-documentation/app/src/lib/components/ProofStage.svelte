<script>
  import { untrack } from 'svelte';
  import { fit, draw } from '#lib/streets.js';
  import { stage, layer } from '#lib/stage.js';
  import { LOOK, paint as roads, trips } from '#lib/flows.js';

  let { net, map, volumes, look = LOOK } = $props();
  let key = '', view, base, now, was, shown = null, since = 0, traffic;

  function paint(g, box, clock) {
    const size = `${box.w} ${box.h}`;
    if (size !== key) {
      key = size; shown = was = null;
      view = fit(map.size, box, look.at, look.zoom);
      base = layer(box, (c) => draw(c, map, view, box, look.paint));
    }
    if (shown !== volumes) {
      was = shown && now; shown = volumes; since = performance.now();
      now = layer(box, (c) => roads(c, map, net, volumes, view, box));
      traffic = trips(map, net, volumes, view, box);
    }
    const u = Math.min(1, (performance.now() - since) / 350), p = {};
    g.drawImage(base, 0, 0, box.w, box.h);
    if (was && u < 1) g.drawImage(was, 0, 0, box.w, box.h);
    g.globalAlpha = u; g.drawImage(now, 0, 0, box.w, box.h); g.globalAlpha = 1;
    const s = Math.min(4, 2.2 + box.w / 900);
    for (let i = 0; i < traffic.count; i++) {
      traffic.at(p, i, clock);
      if (!p.hide) { g.fillStyle = p.c; g.fillRect(p.x - s / 2, p.y - s / 2, s, s); }
    }
  }
</script>

<!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
<canvas {@attach (node) => untrack(() => stage(paint)(node))} role="img" aria-label="Street map of {net.name}. Blue roads carry more traffic than at equilibrium, red roads less."></canvas>
