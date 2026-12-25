// The evening drawn on the streets of Kolkata, shared by the screen and the printed poster.
import { fit, draw, city } from './streets.js';
import { load } from './evening.js';

export const PAPER = '#F0EDE3', RED = '#E5362B', BLUE = '#0B4FD9', INK = '#141414', WHITE = '#FDFDFB', YELLOW = '#DDEB3A';
const TAGS = { 'eden gardens': 1, 'sector v': 1, 'bbd bagh': 1, 'howrah station': -1, behala: -1, jadavpur: 1, 'dum dum': 1, liluah: -1, santragachi: -1 }; // the side the name stands on
export const OVER = 1.0001; // fuller than it can carry

export async function open() {
  const [map, { default: data }] = await Promise.all([city('kolkata'), import('./kolkata.json')]);
  return { ...load(data), map };
}

/** All of the network in the box, the river in the middle. */
export const place = (map, box) => fit(map.size, box, [0.475, 0.5], Math.max(1, Math.min(1.16, Math.min(box.w / 2050, box.h / 2120) / Math.max(box.w / map.size[0], box.h / map.size[1]))));

/** The streets of the town: light on the page, or in one ink on paper when it is printed. */
export const ground = (g, town, view, box, print) => draw(g, town.map, view, box, { ...(print ? { land: PAPER, water: print, road: print } : { water: '#0000003d', road: '#FDFDFB8c' }), widths: [2.4, 1.5, 0.85, 0.32].map((w) => w * Math.min(1, 0.45 + box.w / 1500)) });

const path = (g, l) => { g.beginPath(); g.moveTo(l[0], l[1]); for (let j = 2; j < l.length; j += 2) g.lineTo(l[j], l[j + 1]); };

/** Streets as wide as the trips on them. Yellow ones are fuller than they can carry. */
export function busy(g, town, side, view, box) {
  const thin = Math.min(1.5, 0.45 + box.w / 1500), used = town.roads.map((_, i) => i).filter((i) => side.loads[i]).sort((a, b) => side.full[a] - side.full[b]);
  const wide = (i) => (2.2 + Math.min(9, side.loads[i] * 0.075)) * thin;
  g.save(); g.translate(view.x, view.y); g.scale(view.k, view.k); g.lineJoin = g.lineCap = 'round';
  for (const over of [false, true]) {
    g.strokeStyle = INK;
    for (const i of used) if (side.full[i] > OVER === over) { path(g, town.roads[i].line); g.lineWidth = (wide(i) + (over ? 5 * thin : 0)) / view.k; g.stroke(); }
    g.strokeStyle = YELLOW;
    if (over) for (const i of used) if (side.full[i] > OVER) { path(g, town.roads[i].line); g.lineWidth = wide(i) / view.k; g.stroke(); }
  }
  g.restore();
}

/** Every way as one line that knows the second at which a trip reaches each of its points. */
export function trips(town, side, view, box, most) {
  const ways = side.routes.map(({ way, trips, first }) => {
    const l = [], at = [];
    let t = 0;
    for (const [r, ahead] of way) {
      const line = town.roads[r].line, n = line.length / 2, long = [0];
      for (let j = 1; j < n; j++) long[j] = long[j - 1] + Math.hypot(line[2 * j] - line[2 * j - 2], line[2 * j + 1] - line[2 * j - 1]);
      for (let j = l.length ? 1 : 0; j < n; j++) {
        const i = ahead ? j : n - 1 - j;
        l.push(line[2 * i], line[2 * i + 1]);
        at.push(t + ((ahead ? long[i] : long[n - 1] - long[i]) / long[n - 1]) * side.seconds[r]);
      }
      t += side.seconds[r];
    }
    return { l, at, time: t, trips, first };
  });
  const all = ways.reduce((s, w) => s + w.trips * w.time, 0), dots = [];
  for (const w of ways) for (let i = 0, n = Math.max(w.trips ? 1 : 0, Math.round((most * w.trips * w.time) / all)); i < n; i++) dots.push({ w, from: ((i + ((dots.length * 0.618) % 1)) / n) * w.time, off: 1.5 + ((dots.length * 0.7548776662) % 1) * 3 });
  const pace = (34 / view.k) * (town.map.metres / 8.3), thin = Math.min(1.3, 0.5 + box.w / 1500); // seconds of the evening in one second here
  return (g, clock, size = 3.6 * thin) => {
    g.fillStyle = WHITE; g.strokeStyle = INK; g.lineWidth = 0.8;
    for (const { w, from, off } of dots) {
      const t = (from + clock * pace) % w.time;
      let a = 0, b = w.at.length - 1;
      while (b - a > 1) { const m = (a + b) >> 1; if (w.at[m] <= t) a = m; else b = m; }
      const u = (t - w.at[a]) / (w.at[b] - w.at[a] || 1), dx = w.l[2 * b] - w.l[2 * a], dy = w.l[2 * b + 1] - w.l[2 * a + 1], long = Math.hypot(dx, dy) || 1;
      const x = view.x + (w.l[2 * a] + dx * u) * view.k + (dy / long) * off * thin * 0.6, y = view.y + (w.l[2 * a + 1] + dy * u) * view.k - (dx / long) * off * thin * 0.6; // they drive on the left
      if (x < box.x || y < box.y || x > box.x + box.w || y > box.y + box.h) continue;
      g.fillRect(x - size / 2, y - size / 2, size, size); g.strokeRect(x - size / 2, y - size / 2, size, size);
    }
  };
}

/** Names of places, crosses on shut streets, and a light at the ground on match night. */
export function labels(g, town, view, box, { shut, match, clock = 0, tone }) {
  const size = Math.max(11, Math.min(26, box.w / 62)), at = ([x, y]) => [view.x + x * view.k, view.y + y * view.k];
  const tag = (text, x, y, side, fill, ink) => {
    const w = g.measureText(text).width + size * 0.9;
    g.fillStyle = fill; g.fillRect(side > 0 ? x : x - w, y - size * 0.75, w, size * 1.5);
    g.fillStyle = ink; g.fillText(text, (side > 0 ? x : x - w) + size * 0.45, y + size * 0.06);
  };
  g.font = `700 ${size}px 'NL Type', monospace`; g.textBaseline = 'middle'; g.textAlign = 'left';
  for (const [name, side] of Object.entries(TAGS)) {
    const [x, y] = at(town.nodes[town.places[name]]), lit = match && name === 'eden gardens';
    if (box.w < 620 && !lit && !/howrah|sector|behala|dum/.test(name)) continue;
    if (lit) { g.strokeStyle = YELLOW; g.lineWidth = 3; for (const u of [0, 0.5]) { const r = ((clock * 0.6 + u) % 1) * size * 3; g.globalAlpha = 1 - r / (size * 3); g.strokeRect(x - r, y - r, 2 * r, 2 * r); } g.globalAlpha = 1; }
    g.fillStyle = INK; g.fillRect(x - size * 0.4, y - size * 0.4, size * 0.8, size * 0.8);
    const long = g.measureText(name).width + size * 1.7, turn = side > 0 ? (x + long > box.x + box.w ? -1 : 1) : x - long < box.x ? 1 : -1;
    tag(name, x + turn * size * 0.75, y, turn, lit ? YELLOW : WHITE, INK);
  }
  for (const i of shut) {
    const { line } = town.roads[i], m = 2 * Math.floor(line.length / 4), [x, y] = line.length > 4 ? at([line[m], line[m + 1]]) : at([(line[0] + line[2]) / 2, (line[1] + line[3]) / 2]), r = size * 0.62;
    g.save(); g.translate(view.x, view.y); g.scale(view.k, view.k); g.lineCap = 'butt'; g.strokeStyle = PAPER; g.lineWidth = (size * 0.45) / view.k; path(g, line); g.stroke();
    g.strokeStyle = tone; g.lineWidth = (size * 0.26) / view.k; g.setLineDash([(size * 0.26) / view.k, (size * 0.26) / view.k]); path(g, line); g.stroke(); g.restore();
    g.fillStyle = tone; g.fillRect(x - size, y - size, 2 * size, 2 * size); g.strokeStyle = WHITE; g.lineWidth = size * 0.3; g.lineCap = 'butt';
    g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke();
  }
}

export function rain(g, box, clock) {
  g.fillStyle = INK; g.globalAlpha = 0.75;
  for (let i = 0, n = (box.w * box.h) / 1500; i < n; i++) {
    const v = 420 + (i % 5) * 60, y = (((i * 0.7548776662) % 1) * box.h + clock * v) % (box.h + 30) - 30, x = (((i * 0.5698402909) % 1) * (box.w + 80) - y * 0.12 + 80) % (box.w + 80);
    g.fillRect(box.x + x, box.y + y, 1.6, 16);
  }
  g.globalAlpha = 1;
}

/** The street under a point, if one is close enough. */
export function roadAt(town, view, px, py, reach = 14) {
  const x = (px - view.x) / view.k, y = (py - view.y) / view.k;
  let best = -1, near = reach / view.k;
  town.roads.forEach(({ line: l }, i) => {
    for (let j = 2; j < l.length; j += 2) {
      const dx = l[j] - l[j - 2], dy = l[j + 1] - l[j - 1], u = Math.max(0, Math.min(1, ((x - l[j - 2]) * dx + (y - l[j - 1]) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(x - l[j - 2] - dx * u, y - l[j - 1] - dy * u);
      if (d < near) { near = d; best = i; }
    }
  });
  return best;
}
