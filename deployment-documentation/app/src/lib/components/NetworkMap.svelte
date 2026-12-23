<script>
  import { city } from '#lib/streets.js';
  import { changes } from '#lib/flows.js';

  let { net, volumes } = $props();
  let streets = $state.raw(null);
  // Anaheim is drawn on its real streets, Sioux Falls has only its test network
  $effect(() => { if (net.name === 'Anaheim') city('anaheim').then((map) => (streets = map)); });

  const onStreets = (net, volumes, map) => (node) => {
    const draw = () => {
      const w = node.clientWidth, h = Math.round(Math.min(innerHeight * 0.92, Math.max(w * 0.6, 380))), d = Math.min(2, devicePixelRatio || 1);
      if (!w) return;
      node.width = w * d; node.height = h * d; node.style.height = h + 'px';
      const g = node.getContext('2d');
      g.setTransform(d, 0, 0, d, 0, 0);
      changes(map, net, volumes, { x: 0, y: 0, w, h }).show(g);
    };
    const seen = new ResizeObserver(draw);
    seen.observe(node.parentElement);
    return () => seen.disconnect();
  };

  const paint = (net, volumes) => (node) => {
    const draw = () => {
      const width = node.clientWidth;
      if (!width) return;
      const points = net.nodes.filter(Boolean);
      const k = Math.cos((points[0][1] * Math.PI) / 180);
      const xs = points.map((p) => p[0] * k), ys = points.map((p) => p[1]);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const pad = 8;
      const height = Math.round(Math.min(width * 1.1, Math.max(width * 0.55, 320)));
      const scale = Math.min((width - 2 * pad) / (maxX - minX), (height - 2 * pad) / (maxY - minY));
      const ox = (width - (maxX - minX) * scale) / 2, oy = (height - (maxY - minY) * scale) / 2;
      const at = (n) => [ox + (net.nodes[n][0] * k - minX) * scale, height - oy - (net.nodes[n][1] - minY) * scale];
      const d = Math.min(2, devicePixelRatio || 1);
      node.width = width * d; node.height = height * d;
      node.style.height = height + 'px';
      const g = node.getContext('2d');
      g.setTransform(d, 0, 0, d, 0, 0);
      g.lineCap = 'round';
      const size = Math.min(1.4, Math.max(0.6, width / 900));
      const items = net.links.map((l, i) => ({ l, diff: ((volumes ? volumes[i] : l.published) - l.published) / l.cap })).sort((a, b) => Math.abs(a.diff) - Math.abs(b.diff));
      for (const { l, diff } of items) {
        const [x1, y1] = at(l.a), [x2, y2] = at(l.b);
        const length = Math.hypot(x2 - x1, y2 - y1) || 1;
        const sx = (-(y2 - y1) / length) * 2 * size, sy = ((x2 - x1) / length) * 2 * size;
        const moved = Math.abs(diff) > 0.04;
        g.strokeStyle = !moved ? 'rgba(20,20,20,.3)' : diff > 0 ? '#0B4FD9' : '#E5362B';
        g.lineWidth = (moved ? 1.5 + Math.min(12, Math.abs(diff) * 36) : 1) * size;
        g.beginPath(); g.moveTo(x1 + sx, y1 + sy); g.lineTo(x2 + sx, y2 + sy); g.stroke();
      }
    };
    const seen = new ResizeObserver(draw);
    seen.observe(node.parentElement);
    draw();
    return () => seen.disconnect();
  };
</script>

<figure>
  <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
  <canvas {@attach net.name === 'Anaheim' ? (streets ? onStreets(net, volumes, streets) : () => {}) : paint(net, volumes)} role="img" aria-label="Road map of {net.name}. Blue roads carry more traffic than at equilibrium, red roads less."></canvas>
  <figcaption>{net.name}. blue roads take more traffic than at equilibrium, red roads less{#if net.name === 'Anaheim'}. streets © OpenStreetMap contributors, © OpenMapTiles{/if}</figcaption>
</figure>

<style>
  figure { margin: 0; }
  canvas { width: 100%; display: block; }
  figcaption { font: 400 13px var(--t); }
</style>
