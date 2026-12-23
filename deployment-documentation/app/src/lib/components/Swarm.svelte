<script>
  import { untrack } from 'svelte';

  let { one = false } = $props();

  const paint = (node) => {
    const g = node.getContext('2d');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0, H = 0, dots = [], words = {}, frame = 0, mx = -999, my = -999;

    // sample a word into points on a grid
    function sample(text, gap) {
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const k = c.getContext('2d');
      k.font = "700 100px 'NL Grot', sans-serif";
      const size = Math.min((W * 0.92 * 100) / k.measureText(text).width, H * 0.62);
      k.font = `700 ${size}px 'NL Grot', sans-serif`;
      k.textAlign = 'center'; k.textBaseline = 'middle';
      k.fillText(text, W / 2, H / 2);
      const data = k.getImageData(0, 0, W, H).data, points = [];
      for (let y = gap / 2; y < H; y += gap)
        for (let x = gap / 2; x < W; x += gap)
          if (data[(Math.floor(y) * W + Math.floor(x)) * 4 + 3] > 128) points.push([x, y]);
      // a stable shuffle, so trips cross over each other on the way
      let s = 7;
      for (let i = points.length - 1; i > 0; i--) {
        s = (s * 16807) % 2147483647;
        const j = s % (i + 1);
        [points[i], points[j]] = [points[j], points[i]];
      }
      return points;
    }

    function build() {
      const d = Math.min(2, devicePixelRatio || 1);
      W = node.clientWidth; H = node.clientHeight;
      if (!W || !H) return;
      node.width = W * d; node.height = H * d;
      g.setTransform(d, 0, 0, d, 0, 0);
      const gap = Math.max(6, Math.round(Math.min(W, H * 1.6) / 120));
      words = { jam: sample('JAM', gap), one: sample('ONE', gap), gap };
      const n = Math.max(words.jam.length, words.one.length);
      dots = Array.from({ length: n }, (_, i) => dots[i] ?? { x: Math.random() * W, y: Math.random() * H, vx: 0, vy: 0, phase: i * 2.39 });
      dots.length = n;
    }

    function loop(now) {
      frame = requestAnimationFrame(loop);
      if (!dots.length) return;
      const target = one ? words.one : words.jam, t = now / 1000, r = words.gap * 0.36;
      g.clearRect(0, 0, W, H);
      for (let i = 0; i < dots.length; i++) {
        const p = dots[i];
        let [tx, ty] = target[i % target.length];
        if (one) {
          // a slow swell passing through: everyone moving together
          ty += Math.sin(tx / 90 - t * 2.4) * words.gap * 0.55;
        } else {
          tx += Math.sin(t * 17 + p.phase) * words.gap * 0.3;
          ty += Math.cos(t * 13 + p.phase * 2) * words.gap * 0.3;
        }
        if (still) { p.x = tx; p.y = ty; } else {
          const k = one ? 0.012 + (i % 7) * 0.002 : 0.03 + (i % 5) * 0.004;
          p.vx = (p.vx + (tx - p.x) * k) * 0.83;
          p.vy = (p.vy + (ty - p.y) * k) * 0.83;
          const dx = p.x - mx, dy = p.y - my, near = dx * dx + dy * dy;
          if (near < 9000 && near > 1) { const f = (1 - near / 9000) * 4; const d = Math.sqrt(near); p.vx += (dx / d) * f; p.vy += (dy / d) * f; }
          p.x += p.vx; p.y += p.vy;
        }
        const speed = Math.abs(p.vx) + Math.abs(p.vy);
        g.fillStyle = one ? (speed > 2 ? '#DDEB3A' : '#FDFDFB') : i % 9 === 0 ? '#141414' : '#FDFDFB';
        const stretch = Math.min(4, speed * 0.6);
        g.fillRect(p.x - r - (Math.abs(p.vx) > Math.abs(p.vy) ? stretch : 0), p.y - r - (Math.abs(p.vx) > Math.abs(p.vy) ? 0 : stretch), r * 2 + (Math.abs(p.vx) > Math.abs(p.vy) ? stretch * 2 : 0), r * 2 + (Math.abs(p.vx) > Math.abs(p.vy) ? 0 : stretch * 2));
      }
    }

    const move = (e) => { const b = node.getBoundingClientRect(); mx = e.clientX - b.left; my = e.clientY - b.top; };
    const leave = () => (mx = my = -999);
    addEventListener('pointermove', move);
    addEventListener('pointerup', leave);
    const sized = new ResizeObserver(build);
    sized.observe(node);
    document.fonts.ready.then(build);
    build();
    frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); sized.disconnect(); removeEventListener('pointermove', move); removeEventListener('pointerup', leave); };
  };
</script>

<!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
<canvas {@attach (node) => untrack(() => paint(node))} role="img" aria-label="Thousands of small squares, each a trip, spelling {one ? 'ONE' : 'JAM'}"></canvas>

<style>
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
</style>
