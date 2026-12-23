// Traffic change on the real streets of Anaheim: blue roads carry more than at equilibrium, red roads less.
import { poster, traffic, measure } from '#lib/streets.js';

const RED = '#E5362B', BLUE = '#0B4FD9', INK = '#141414', WHITE = '#FDFDFB';
export const LOOK = { at: [0.44, 0.58], paint: { land: '#F0EDE3', water: '#CFC9B4', road: INK, widths: [2, 1.2, 0.7, 0.3] } };

/** The same line, moved to the right-hand side of its road. */
function beside(l, side) {
  const p = new Path2D();
  for (let j = 0; j < l.length; j += 2) {
    const a = Math.max(0, j - 2), b = Math.min(l.length - 2, j + 2), dx = l[b] - l[a], dy = l[b + 1] - l[a + 1], long = Math.hypot(dx, dy) || 1;
    const x = l[j] - (dy / long) * side, y = l[j + 1] + (dx / long) * side;
    if (j) p.lineTo(x, y); else p.moveTo(x, y);
  }
  return p;
}

const change = (net, volumes, i) => ((volumes ? volumes[i] : net.links[i].published) - net.links[i].published) / net.links[i].cap;

/** The street map with the changed roads painted over it. */
export function changes(map, net, volumes, box) {
  return poster(map, box, { ...LOOK, over: (g, view) => paint(g, map, net, volumes, view, box) });
}

/** Only the changed roads: blue ones carry more, red ones less, and the wider the line the bigger the change. */
export function paint(g, map, net, volumes, view, box) {
  const size = Math.min(1.5, Math.max(0.55, box.w / 900));
  const long = (l) => { let s = 0; for (let j = 2; j < l.length; j += 2) s += Math.hypot(l[j] - l[j - 2], l[j + 1] - l[j - 1]); return s; };
  const moved = net.links.map((_, i) => ({ i, d: change(net, volumes, i) })).filter((r) => map.links[r.i].length > 2 && Math.abs(r.d) > 0.04).sort((a, b) => Math.abs(a.d) - Math.abs(b.d));
  g.save(); g.translate(view.x, view.y); g.scale(view.k, view.k); g.lineCap = g.lineJoin = 'round';
  for (const { i, d } of moved) {
    const wide = Math.min((2.4 + Math.min(11, Math.abs(d) * 34)) * size, 2 + long(map.links[i]) * view.k * 0.3); // a short ramp stays thin
    g.strokeStyle = d > 0 ? BLUE : RED; g.lineWidth = wide / view.k;
    g.stroke(beside(map.links[i], (wide / 2) / view.k));
  }
  g.restore();
}

/** Trips on every road, as many as the road carries. They stay on their road when the traffic changes. */
export function trips(map, net, volumes, view, box) {
  const roads = (map.measured ??= measure(map.links));
  for (const r of roads.all) r.link ??= map.links.indexOf(r.l);
  return traffic(roads, view, box, { count: Math.round(Math.min(1500, box.w * 1.7)), speed: 26, side: 3, weight: (r) => net.links[r.link].published * r.long, colour: (i, r) => (Math.abs(change(net, volumes, r.link)) > 0.04 ? WHITE : INK) });
}
