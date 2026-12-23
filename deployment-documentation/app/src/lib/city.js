// An invented city with a river, three bridges and an evening rush.
// Route choice for "as one" is the documented allocator, unchanged.
import { Link, allocate, networkSeconds } from './allocation.js';

export const W = 1100, H = 800;
const COLS = 11, ROWS = 8;
export const riverY = (x) => 400 + 46 * Math.sin(x / 170) - (x - W / 2) * 0.05;
export const BRIDGES = [{ col: 2, name: 'West bridge' }, { col: 5, name: 'Market bridge' }, { col: 8, name: 'East bridge' }];

function random(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

function build() {
  const r = random(41), nodes = [], edges = [];
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < COLS; i++) {
      const x = 60 + i * 98 + (r() - 0.5) * 30;
      let y = 55 + j * 99 + (r() - 0.5) * 30;
      // keep corners off the water
      const gap = y - riverY(x);
      if (Math.abs(gap) < 42) y = riverY(x) + (j < ROWS / 2 ? -42 : 42);
      nodes.push({ x, y, south: y > riverY(x) });
    }
  const add = (a, b, avenue) => {
    const A = nodes[a], B = nodes[b], length = Math.hypot(B.x - A.x, B.y - A.y);
    const crosses = A.south !== B.south;
    const bridge = crosses ? BRIDGES.find((q) => q.col === a % COLS && q.col === b % COLS) : undefined;
    if (crosses && !bridge) return;
    edges.push({
      id: 'e' + edges.length, a, b, avenue, bridge: bridge?.name,
      seconds: length / (avenue ? 6 : 4),
      capacity: bridge ? 34 : avenue ? 42 : 18
    });
  };
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < COLS; i++) {
      const n = j * COLS + i;
      if (i < COLS - 1) add(n, n + 1, j === 1 || j === 6);
      if (j < ROWS - 1) add(n, n + COLS, BRIDGES.some((q) => q.col === i));
    }
  return { nodes, edges };
}

export const city = build();
const at = (col, row) => row * COLS + col;

export const PLACES = [
  { id: 'centre', name: 'Centre', node: at(5, 1) },
  { id: 'station', name: 'Station', node: at(2, 2) },
  { id: 'works', name: 'Tech park', node: at(9, 1) },
  { id: 'stadium', name: 'Stadium', node: at(7, 0) }
];
export const HOMES = [
  { name: 'Lakeside', node: at(1, 6) },
  { name: 'Old town', node: at(4, 6) },
  { name: 'Mill road', node: at(6, 7) },
  { name: 'Gardens', node: at(9, 6) }
];

// [home, place, trips at the height of the rush]
const DEMAND = [
  [0, 'centre', 16], [0, 'station', 9], [1, 'centre', 24], [1, 'works', 10], [2, 'centre', 20],
  [2, 'station', 8], [3, 'works', 15], [3, 'centre', 14], [1, 'station', 10], [2, 'works', 9]
];

export const STEPS = 21;
export const clockOf = (step) => {
  const m = 16 * 60 + step * 15;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
};
export const rush = (step) => 0.22 + 0.78 * Math.exp(-(((step - 9) / 4.2) ** 2));

const adjacent = city.nodes.map(() => []);
for (const e of city.edges) {
  adjacent[e.a].push([e.b, e]);
  adjacent[e.b].push([e.a, e]);
}

function shortest(from, to, closed, penalty) {
  const dist = city.nodes.map(() => Infinity), back = [], done = [];
  dist[from] = 0;
  for (;;) {
    let n = -1;
    for (let i = 0; i < dist.length; i++) if (!done[i] && dist[i] < Infinity && (n < 0 || dist[i] < dist[n])) n = i;
    if (n < 0) return null;
    if (n === to) break;
    done[n] = true;
    for (const [m, e] of adjacent[n]) {
      if (closed.has(e.id)) continue;
      const d = dist[n] + e.seconds * (penalty.get(e.id) ?? 1);
      if (d < dist[m]) { dist[m] = d; back[m] = [n, e]; }
    }
  }
  const path = [];
  for (let n = to; n !== from; n = back[n][0]) path.unshift({ edge: back[n][1], forward: back[n][1].b === n });
  return path;
}

/** Up to `count` noticeably different ways from one node to another. */
function candidates(from, to, closed, count = 7) {
  const penalty = new Map(), seen = new Set(), found = [];
  for (let k = 0; k < count * 2 && found.length < count; k++) {
    const path = shortest(from, to, closed, penalty);
    if (!path) break;
    const key = path.map((s) => s.edge.id).join();
    if (!seen.has(key)) { seen.add(key); found.push(path); }
    for (const s of path) penalty.set(s.edge.id, (penalty.get(s.edge.id) ?? 1) * 1.35);
  }
  return found;
}

const cache = new Map();
function routeSets(closed) {
  const key = [...closed].sort().join();
  if (!cache.has(key)) {
    if (cache.size > 40) cache.clear();
    cache.set(key, DEMAND.map(([home, place]) =>
      candidates(HOMES[home].node, PLACES.find((p) => p.id === place).node, closed)));
    cache.get(key).match = HOMES.map((h) => candidates(h.node, PLACES[3].node, closed));
  }
  return cache.get(key);
}

/**
 * One quarter hour of the evening under three kinds of route choice:
 * herd (everyone takes the same fastest way), spread (drivers vary on their own)
 * and one (the Nito Zenin allocator).
 */
export function solve({ step, crowd = 1, match = false, rain = false, closed = new Set(), detour = 0.2 }) {
  const links = {};
  const demand = rush(step);
  for (const e of city.edges) {
    const capacity = e.capacity * (rain ? 0.75 : 1);
    links[e.id] = new Link(e.seconds, capacity, Math.round(e.capacity * 0.22 * demand));
  }
  const sets = routeSets(closed);
  const wanted = DEMAND.map(([, , peak], i) => ({ trips: Math.round(peak * demand * crowd), paths: sets[i] }));
  // the match starts at 19:00, so its crowd travels in the hour before
  const arriving = match ? Math.exp(-(((step - 10) / 2.4) ** 2)) : 0;
  if (arriving > 0.05) HOMES.forEach((_, i) => wanted.push({ trips: Math.round(22 * arriving * crowd), paths: sets.match[i] }));

  let stranded = 0;
  const batches = [];
  for (const { trips, paths } of wanted) {
    if (!paths.length) { stranded += trips; continue; }
    const b = batches.length;
    const named = paths.map((path, i) => [`${b}:${i}`, path]);
    batches.push({ trips, routes: Object.fromEntries(named.map(([n, p]) => [n, p.map((s) => s.edge.id)])), named });
  }

  const freeTime = (path) => path.reduce((s, q) => s + links[q.edge.id].time(1), 0);
  const herd = {}, spread = {};
  for (const batch of batches) {
    const times = batch.named.map(([, p]) => freeTime(p));
    const best = times.indexOf(Math.min(...times));
    herd[batch.named[best][0]] = batch.trips;
    const weights = times.map((t) => Math.exp(-(t - times[best]) / 30));
    const total = weights.reduce((a, b) => a + b, 0);
    // largest remainder keeps every trip
    const share = weights.map((w) => (w / total) * batch.trips);
    const whole = share.map(Math.floor);
    let left = batch.trips - whole.reduce((a, b) => a + b, 0);
    [...share.keys()].sort((a, b) => (share[b] % 1) - (share[a] % 1)).forEach((i) => { if (left > 0) { whole[i]++; left--; } });
    batch.named.forEach(([n], i) => (spread[n] = whole[i]));
  }
  const shared = allocate(links, batches, detour);

  const summarise = (counts) => {
    const loads = Object.fromEntries(city.edges.map((e) => [e.id, 0]));
    const routes = [];
    for (const batch of batches)
      for (const [name, path] of batch.named) {
        const trips = counts[name] ?? 0;
        if (!trips) continue;
        routes.push({ path, trips });
        for (const s of path) loads[s.edge.id] += trips;
      }
    const seconds = {}, ratio = {};
    let jammed = 0, tripSeconds = 0, trips = 0, fullest = 0;
    for (const e of city.edges) {
      const link = links[e.id];
      seconds[e.id] = link.time(loads[e.id]);
      ratio[e.id] = (link.background + loads[e.id]) / link.capacity;
      if (ratio[e.id] > 1) jammed++;
      fullest = Math.max(fullest, ratio[e.id]);
    }
    for (const route of routes) {
      trips += route.trips;
      tripSeconds += route.trips * route.path.reduce((s, q) => s + seconds[q.edge.id], 0);
    }
    return {
      routes, loads, seconds, ratio, jammed, trips, fullest,
      minutes: networkSeconds(links, loads) / 60,
      average: trips ? tripSeconds / trips / 60 : 0
    };
  };
  return { herd: summarise(herd), spread: summarise(spread), one: summarise(shared.counts), stranded };
}
