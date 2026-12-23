// Anaheim as a block of pixels: the wider a road, the fuller it is. Black is one set of volumes, the outline another.

/** Which cells of a grid the roads cover when each is as wide as its load. */
function cover(map, net, volumes, box, q) {
  const w = Math.floor(box.w / q), h = Math.floor(box.h / q), c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  let x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0;
  for (const l of map.links) for (let j = 0; j < l.length; j += 2) { x0 = Math.min(x0, l[j]); x1 = Math.max(x1, l[j]); y0 = Math.min(y0, l[j + 1]); y1 = Math.max(y1, l[j + 1]); }
  const k = Math.min((w - 6) / (x1 - x0), (h - 6) / (y1 - y0));
  g.translate((w - (x1 - x0) * k) / 2, (h - (y1 - y0) * k) / 2); g.scale(k, k); g.translate(-x0, -y0);
  g.lineCap = 'square'; g.lineJoin = 'miter';
  map.links.forEach((l, i) => {
    const full = volumes[i] / net.links[i].cap;
    if (l.length < 4 || full < 0.5) return;
    g.lineWidth = Math.min(5.5, 0.8 + 3.4 * full * full) / k;
    g.beginPath(); g.moveTo(l[0], l[1]);
    for (let j = 2; j < l.length; j += 2) g.lineTo(l[j], l[j + 1]);
    g.stroke();
  });
  const data = g.getImageData(0, 0, w, h).data;
  return { w, h, on: (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 110 };
}

export function cells(map, net, volumes, box, q, c) {
  const m = cover(map, net, volumes, box, q), out = [];
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.on(x, y)) out.push({ x: box.x + (x + 0.5) * q, y: box.y + (y + 0.5) * q, c });
  return out;
}

export function outline(map, net, volumes, box, q) {
  const m = cover(map, net, volumes, box, q), p = new Path2D(), X = (x) => box.x + x * q, Y = (y) => box.y + y * q;
  for (let y = 0; y <= m.h; y++) for (let x = 0; x <= m.w; x++) {
    if (m.on(x, y) !== m.on(x, y - 1)) { p.moveTo(X(x), Y(y)); p.lineTo(X(x + 1), Y(y)); }
    if (m.on(x, y) !== m.on(x - 1, y)) { p.moveTo(X(x), Y(y)); p.lineTo(X(x), Y(y + 1)); }
  }
  return p;
}
