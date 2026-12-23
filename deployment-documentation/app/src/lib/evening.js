// An evening in Kolkata on its real main roads, from scripts/kolkata.py. Only the streets are real:
// what a road carries, how fast it is and who travels are assumed. "As one" is the documented allocator, unchanged.
import { Link, allocate, networkSeconds } from './allocation.js';
import { unpack } from './streets.js';

const KMH = [42, 30, 21], ROOM = [120, 90, 60]; // by class of road, trunk first; trips a road carries in one quarter hour
const BRIDGE = { bally: 80, howrah: 80, vidyasagar: 90 };
export const BRIDGES = [
  { id: 'bally', name: 'bally bridges' }, { id: 'howrah', name: 'howrah bridge' }, { id: 'vidyasagar', name: 'vidyasagar setu' }
];
// from work to home, trips at the height of the rush
const HOME = [
  ['bbd bagh', 'santragachi', 26], ['bbd bagh', 'liluah', 22], ['bbd bagh', 'howrah station', 20], ['park street', 'santragachi', 16],
  ['park street', 'howrah station', 14], ['sector v', 'howrah station', 18], ['sector v', 'liluah', 10], ['sector v', 'shibpur', 8],
  ['sector v', 'dunlop', 10], ['sector v', 'behala', 14], ['sector v', 'jadavpur', 14], ['bbd bagh', 'behala', 18],
  ['bbd bagh', 'jadavpur', 16], ['bbd bagh', 'dum dum', 14], ['park street', 'behala', 12], ['park street', 'dunlop', 12]
];
const FANS = ['santragachi', 'liluah', 'dunlop', 'dum dum', 'behala', 'jadavpur'], EACH = 18;

export const STEPS = 21; // quarter hours from 16:00 to 21:00
export const clockOf = (step) => { const m = 16 * 60 + step * 15; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
export const rush = (step) => 0.22 + 0.78 * Math.exp(-(((step - 9) / 4.2) ** 2));

export function load(data) {
  const lines = unpack(data.lines), next = data.nodes.map(() => []), span = {};
  data.bridges.forEach(([id, , on]) => on.forEach((i) => (span[i] = id)));
  const roads = data.roads.map(([a, b, tier, metres, name], i) => {
    next[a].push([b, i]); next[b].push([a, i]);
    const bridge = span[i];
    return { a, b, tier, line: lines[i], bridge, name: bridge ? BRIDGES.find((q) => q.id === bridge).name : data.names[name], seconds: metres / (KMH[tier] / 3.6), room: BRIDGE[bridge] ?? ROOM[tier] };
  });
  return { nodes: data.nodes, places: data.places, roads, next, spans: Object.fromEntries(data.bridges.map(([id, at, on]) => [id, { at, on }])), known: new Map() };
}

/** Quickest way from one crossing to another, as [road, forward] steps. */
function shortest({ nodes, next, roads }, from, to, shut, weight) {
  const cost = new Float64Array(nodes.length).fill(Infinity), back = [], heap = [[0, from]];
  cost[from] = 0;
  while (heap.length) {
    const [c, n] = heap[0], end = heap.pop();
    if (heap.length) for (let i = 0, last = end; ;) {
      let a = 2 * i + 1;
      if (a + 1 < heap.length && heap[a + 1][0] < heap[a][0]) a++;
      if (a >= heap.length || heap[a][0] >= last[0]) { heap[i] = last; break; }
      heap[i] = heap[a]; i = a;
    }
    if (n === to) break;
    if (c > cost[n]) continue;
    for (const [m, r] of next[n]) {
      const d = c + roads[r].seconds * weight[r];
      if (shut.has(r) || d >= cost[m]) continue;
      cost[m] = d; back[m] = [n, r];
      let i = heap.push([d, m]) - 1;
      for (let up = (i - 1) >> 1; i && heap[up][0] > d; up = (i - 1) >> 1) { [heap[i], heap[up]] = [heap[up], heap[i]]; i = up; }
    }
  }
  if (cost[to] === Infinity) return null;
  const way = [];
  for (let n = to; n !== from; n = back[n][0]) way.unshift([back[n][1], roads[back[n][1]].b === n]);
  return way;
}

/** Up to `most` clearly different ways between two places: every way found makes its roads dearer for the next search. */
function ways(town, from, to, shut, most = 7) {
  const key = `${from}>${to}/${[...shut].sort().join()}`;
  if (town.known.size > 900) town.known.clear();
  if (!town.known.has(key)) {
    const weight = new Float64Array(town.roads.length).fill(1), seen = new Set(), found = [];
    for (let k = 0; k < most * 2 && found.length < most; k++) {
      const way = shortest(town, town.places[from], town.places[to], shut, weight);
      if (!way) break;
      const id = way.map(([r]) => r).join();
      if (!seen.has(id)) { seen.add(id); found.push(way); }
      for (const [r] of way) weight[r] *= 1.4;
    }
    town.known.set(key, found);
  }
  return town.known.get(key);
}

/** One quarter hour: herd (every trip on the one fastest way), spread (drivers vary by themselves) and one (the allocator). */
export function solve(town, { step, match = false, rain = false, shut = new Set() }) {
  const crowd = rush(step), links = {};
  town.roads.forEach((r, i) => (links[i] = new Link(r.seconds, r.room * (rain ? 0.75 : 1), Math.round(r.room * 0.22 * crowd))));
  const wanted = HOME.map(([from, to, peak]) => [from, to, Math.round(peak * crowd)]);
  // the match starts at 19:00, so its crowd travels in the hour before
  const fans = match ? Math.round(EACH * Math.exp(-(((step - 10) / 2.4) ** 2))) : 0;
  if (fans) wanted.push(...FANS.map((from) => [from, 'eden gardens', fans]));

  let stranded = 0;
  const batches = [];
  for (const [from, to, trips] of wanted) {
    const found = ways(town, from, to, shut), b = batches.length;
    if (!found.length) { stranded += trips; continue; }
    const named = found.map((way, i) => [`${b}:${i}`, way]);
    batches.push({ trips, named, routes: Object.fromEntries(named.map(([n, way]) => [n, way.map(([r]) => r)])) });
  }
  const herd = {}, spread = {};
  for (const { trips, named } of batches) {
    const times = named.map(([, way]) => way.reduce((s, [r]) => s + links[r].time(1), 0)), best = Math.min(...times);
    herd[named[times.indexOf(best)][0]] = trips;
    const pull = times.map((t) => Math.exp((best - t) / 60)), all = pull.reduce((a, b) => a + b, 0);
    const share = pull.map((p) => (p / all) * trips), whole = share.map(Math.floor);
    let left = trips - whole.reduce((a, b) => a + b, 0);
    [...share.keys()].sort((a, b) => (share[b] % 1) - (share[a] % 1)).forEach((i) => { if (left-- > 0) whole[i]++; });
    named.forEach(([n], i) => (spread[n] = whole[i]));
  }

  const sum = (counts) => {
    const loads = Object.fromEntries(town.roads.map((_, i) => [i, 0])), routes = [];
    for (const { named } of batches) for (const [name, way] of named) if (counts[name]) {
      routes.push({ name, way, trips: counts[name], first: name in herd });
      for (const [r] of way) loads[r] += counts[name];
    }
    const seconds = town.roads.map((_, i) => links[i].time(loads[i])), full = town.roads.map((_, i) => (links[i].background + loads[i]) / links[i].capacity);
    const trips = routes.reduce((s, r) => s + r.trips, 0);
    return { routes, loads, seconds, full, trips, minutes: networkSeconds(links, loads) / 60, average: trips ? routes.reduce((s, r) => s + r.trips * r.way.reduce((t, [i]) => t + seconds[i], 0), 0) / trips / 60 : 0 };
  };
  return { herd: sum(herd), spread: sum(spread), one: sum(allocate(links, batches).counts), stranded };
}
