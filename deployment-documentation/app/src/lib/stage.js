/** A picture painted once at the size of the box, to be copied on every frame. */
export function layer({ w, h }, paint) {
  const c = document.createElement('canvas'), d = Math.min(2, devicePixelRatio || 1), g = c.getContext('2d');
  c.width = Math.max(1, w * d); c.height = Math.max(1, h * d);
  g.setTransform(d, 0, 0, d, 0, 0);
  paint(g);
  return c;
}

/** A canvas redrawn on every frame, only while it is on the screen. draw(g, box, seconds): seconds stand still for people who prefer less motion. */
export const stage = (draw) => (node) => {
  const g = node.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame = 0, last = 0, clock = 0;
  const loop = (now) => {
    frame = requestAnimationFrame(loop);
    if (!still) clock += Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    const d = Math.min(2, devicePixelRatio || 1), w = node.clientWidth, h = node.clientHeight;
    if (!w || !h) return;
    if (node.width !== Math.round(w * d) || node.height !== Math.round(h * d)) { node.width = Math.round(w * d); node.height = Math.round(h * d); }
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, w, h); // the page shows through
    draw(g, { x: 0, y: 0, w, h }, clock);
  };
  const seen = new IntersectionObserver(([e]) => { cancelAnimationFrame(frame); if (e.isIntersecting) frame = requestAnimationFrame(loop); });
  seen.observe(node);
  return () => { seen.disconnect(); cancelAnimationFrame(frame); };
};
