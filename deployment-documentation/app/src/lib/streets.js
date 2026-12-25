// Street maps drawn as flat posters: land, water and four widths of road.
// The files in ./maps are built from OpenStreetMap by scripts/streets.py.
const files = import.meta.glob('./maps/*.json', { import: 'default' });
const ready = {};

export const CREDIT = '© OpenStreetMap contributors, © OpenMapTiles';

/** Fast at first, then settling. */
export const ease = (u) => 1 - (1 - Math.min(1, u)) ** 3;

/** Lines as flat arrays [x, y, x, y, …], in the units of the map. */
export function unpack(text) {
  const bytes = atob(text), lines = [];
  let i = 0, x = 0, y = 0;
  const next = () => {
    let v = 0, s = 0, c;
    do { c = bytes.charCodeAt(i++); v |= (c & 127) << s; s += 7; } while (c > 127);
    return v;
  };
  const step = () => { const v = next(); return v & 1 ? -(v + 1) / 2 : v / 2; };
  while (i < bytes.length) {
    const line = new Float32Array(next() * 2);
    for (let j = 0; j < line.length; j += 2) { line[j] = x += step(); line[j + 1] = y += step(); }
    lines.push(line);
  }
  return lines;
}

function trace(lines, closed) {
  const p = new Path2D();
  for (const l of lines) {
    p.moveTo(l[0], l[1]);
    for (let j = 2; j < l.length; j += 2) p.lineTo(l[j], l[j + 1]);
    if (closed) p.closePath();
  }
  return p;
}

/** Measure lines once, so a trip can be placed at any distance along them. */
export function measure(lines) {
  let total = 0;
  const all = lines.filter((l) => l.length > 2).map((l) => {
    const far = new Float32Array(l.length / 2);
    for (let j = 1; j < far.length; j++) far[j] = far[j - 1] + Math.hypot(l[2 * j] - l[2 * j - 2], l[2 * j + 1] - l[2 * j - 1]);
    const long = far[far.length - 1];
    return { l, far, long, from: total, to: (total += long) };
  });
  return { all, total };
}

/** The point `d` along a measured line, written into p. side moves it off the middle of the road. */
export function along({ l, far }, d, p, side = 0) {
  let a = 0, b = far.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (far[m] <= d) a = m; else b = m; }
  const long = far[b] - far[a] || 1, u = (d - far[a]) / long, dx = l[2 * b] - l[2 * a], dy = l[2 * b + 1] - l[2 * a + 1];
  p.x = l[2 * a] + dx * u - (dy / long) * side;
  p.y = l[2 * a + 1] + dy * u + (dx / long) * side;
}

/** Load a map once and keep it. */
export function city(name) {
  return (ready[name] ??= files[`./maps/${name}.json`]().then((data) => {
    const roads = data.roads.map(unpack);
    const links = data.links && unpack(data.links);
    return { ...data, roads: roads.map((r) => trace(r)), water: trace(unpack(data.water), true), main: measure([...roads[0], ...roads[1]]), links };
  }));
}

/** Where the map goes: as large as the box needs, with the point `at` (0 to 1 of the map) as near the middle as the edges allow. */
export function fit([w, h], box, at = [0.5, 0.5], zoom = 1) {
  const k = Math.max(box.w / w, box.h / h) * zoom;
  const place = (size, room, u) => Math.min(0, Math.max(room - size * k, room / 2 - size * k * u));
  return { k, x: box.x + place(w, box.w, at[0]), y: box.y + place(h, box.h, at[1]) };
}

/** Draw water and roads inside the box, on the page itself or on a ground of their own. paint: { land?, water, road, widths in px from motorway to lane } */
export function draw(g, map, view, box, { land, water, road, widths }) {
  g.save();
  g.beginPath(); g.rect(box.x, box.y, box.w, box.h); g.clip();
  if (land) { g.fillStyle = land; g.fillRect(box.x, box.y, box.w, box.h); }
  g.translate(view.x, view.y); g.scale(view.k, view.k);
  g.fillStyle = water; g.fill(map.water);
  g.strokeStyle = road; g.lineJoin = 'round'; g.lineCap = 'round';
  for (let t = 3; t >= 0; t--) { g.lineWidth = widths[t] / view.k; g.stroke(map.roads[t]); }
  g.restore();
}

/** The streets run out towards the words: at the left, or at the top when the map stands under them. */
export function runOut(g, box, wide = box.w > box.h * 0.9) {
  g.save(); g.globalCompositeOperation = 'destination-out';
  for (const [x, y, w, h] of [[0, 0, wide ? 0.2 : 0, 0], [0, 0, 0, wide ? 0.07 : 0.14], [0, 1, 0, -0.05]]) if (w || h) {
    const x0 = box.x + x * box.w, y0 = box.y + y * box.h, f = g.createLinearGradient(x0, y0, x0 + w * box.w, y0 + h * box.h);
    f.addColorStop(0, '#000'); f.addColorStop(1, '#0000'); g.fillStyle = f; g.fillRect(box.x, box.y, box.w, box.h);
  }
  g.restore();
}

/** A map painted once at the size of its box, then copied under the dots on every frame. `over` paints extra roads on it. */
export function poster(map, box, { at, zoom, paint, over }) {
  const c = document.createElement('canvas'), d = Math.min(2, devicePixelRatio || 1);
  c.width = Math.max(1, box.w * d); c.height = Math.max(1, box.h * d);
  const g = c.getContext('2d'), view = fit(map.size, box, at, zoom);
  g.setTransform(d, 0, 0, d, -box.x * d, -box.y * d);
  draw(g, map, view, box, paint);
  over?.(g, view);
  runOut(g, box);
  // shown runs from 0 to 1 while the map rolls down
  return { view, box, show(to, shown = 1) {
    if (shown > 0) to.drawImage(c, 0, 0, c.width, Math.max(1, c.height * shown), box.x, box.y, box.w, box.h * shown);
  } };
}

/** Trips that drive along measured roads. Returns at(p, i, t) for the dots; a trip outside the box is hidden. */
export function traffic({ all }, view, box, { count, speed, side = 0, weight = (r) => r.long, colour }) {
  let total = 0;
  const near = all.filter((r) => { for (let j = 0; j < r.l.length; j += 2) { const x = view.x + r.l[j] * view.k, y = view.y + r.l[j + 1] * view.k; if (x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h) return true; } return false; });
  const ends = near.map((r) => (total += weight(r)));
  const trips = Array.from({ length: near.length ? count : 0 }, (_, i) => {
    const spot = ((i + 0.5) * 0.6180339887 % 1) * total;
    let a = 0, b = ends.length - 1;
    while (a < b) { const m = (a + b) >> 1; if (ends[m] < spot) a = m + 1; else b = m; }
    return { road: near[a], from: ((i * 0.7548776662) % 1) * near[a].long, way: side || i % 2 ? 1 : -1, c: colour(i, near[a]) };
  });
  return { count: trips.length, at(p, i, t) {
    const { road, from, way, c } = trips[i], d = (from + (t * speed) / view.k) % road.long;
    along(road, way > 0 ? d : road.long - d, p, side / view.k);
    p.x = view.x + p.x * view.k; p.y = view.y + p.y * view.k; p.c = c;
    p.hide = p.x < box.x || p.x > box.x + box.w || p.y < box.y || p.y > box.y + box.h;
  } };
}
