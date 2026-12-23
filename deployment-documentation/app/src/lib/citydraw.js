// The invented city as bare lines and dots, shared by the screen and the poster.
import { city } from './city.js';

const ends = (e) => [city.nodes[e.a], city.nodes[e.b]];

export function drawRoads(g, side, closed, ink, hover) {
  g.lineCap = 'round';
  for (const e of city.edges) {
    const [a, b] = ends(e);
    const shut = closed.has(e.id);
    const full = side.ratio[e.id] ?? 0;
    g.setLineDash(shut ? [2, 12] : []);
    g.strokeStyle = e.id === hover ? '#DDEB3A' : ink;
    g.globalAlpha = shut ? 0.9 : e.id === hover ? 1 : 0.14 + Math.min(1, full) * 0.5;
    g.lineWidth = shut ? 4 : e.id === hover ? 9 : 1.4 + Math.max(0, full - 0.5) * 11;
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    if (shut) {
      const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
      g.setLineDash([]); g.strokeStyle = '#DDEB3A'; g.lineWidth = 6;
      g.beginPath(); g.moveTo(x - 11, y - 11); g.lineTo(x + 11, y + 11); g.moveTo(x + 11, y - 11); g.lineTo(x - 11, y + 11); g.stroke();
    }
  }
  g.setLineDash([]);
  g.globalAlpha = 1;
}

export function drawTrips(g, side, clock, colour, radius = 4.2) {
  let n = 0;
  g.fillStyle = colour;
  for (const route of side.routes) {
    const total = route.path.reduce((s, q) => s + side.seconds[q.edge.id], 0);
    for (let k = 0; k < route.trips; k++) {
      let t = (clock + (k / route.trips) * total + (n++ % 17) * 3.1) % total;
      let i = 0;
      while (i < route.path.length - 1 && t > side.seconds[route.path[i].edge.id]) t -= side.seconds[route.path[i++].edge.id];
      const { edge, forward } = route.path[i];
      const [a, b] = ends(edge);
      const f = Math.min(1, t / side.seconds[edge.id]);
      const u = forward ? f : 1 - f;
      const length = Math.hypot(b.x - a.x, b.y - a.y), off = (forward ? -1 : 1) * 4;
      const x = a.x + (b.x - a.x) * u - ((b.y - a.y) / length) * off;
      const y = a.y + (b.y - a.y) * u + ((b.x - a.x) / length) * off;
      g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
  }
}

/** The road under a point, if any is close enough. */
export function roadAt(x, y, reach = 18) {
  let best = null, near = reach;
  for (const e of city.edges) {
    const [a, b] = ends(e);
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
    const d = Math.hypot(x - a.x - dx * t, y - a.y - dy * t);
    if (d < near) { near = d; best = e.id; }
  }
  return best;
}
