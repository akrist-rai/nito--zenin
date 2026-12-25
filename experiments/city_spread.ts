// One hour of trips through a whole city: everyone on the fastest way of the map, everyone dodging jams alone, and everyone shared out.
//
//   bun experiments/city_spread.ts bengaluru out.json      about a minute; needs output/streets/<city>.streets
//
// Streets, speed limits and places are OpenStreetMap's. The bus readings are not used. How many trips there are, between which places,
// how many a road takes and how a full road slows down are assumed: the last two as in the map app (route-server/lib/share.ts, allocation.js).
import { line, nearest, readGraph, apart } from '../route-server/lib/graph.ts';
import { seconds } from '../route-server/lib/flow.ts';
import { several, share } from '../route-server/lib/search.ts';
import { ROOM } from '../route-server/lib/share.ts';

const [city, out] = process.argv.slice(2), ROOT = new URL('..', import.meta.url).pathname;
const PAIRS = 800, DEMANDS = [10_000, 20_000, 40_000], SHOWN = 20_000, PART = 10, PASSES = 12, DETOUR = 0.2;
const g = readGraph(await Bun.file(`${ROOT}output/streets/${city}.streets`).arrayBuffer()), places: any[] = await Bun.file(`${ROOT}output/streets/${city}.places.json`).json();
let seed = 20261225; const dice = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const ends = places.filter((p) => /^(area|neighbourhood|station|bus station|hospital|mall|college)$/.test(p[1])), empty = seconds(g, null, 0);

// the trips: random pairs of places 4 to 20 km apart, each with up to five different ways
const pairs: { edges: Uint32Array; time: number }[][] = [];
while (pairs.length < PAIRS) {
  const a = ends[Math.floor(dice() * ends.length)], b = ends[Math.floor(dice() * ends.length)], far = apart([a[2], a[3]], [b[2], b[3]]);
  if (far < 4000 || far > 20000) continue;
  const s = nearest(g, a[2], a[3]), e = nearest(g, b[2], b[3]); if (!s || !e) continue;
  const ways = several(g, empty, s, e, 0, 5, 3.6 / 70); if (!ways.length) continue;
  pairs.push(ways.map((w) => ({ edges: Uint32Array.from(w.edges.filter((_, i) => i > 0 && i < w.edges.length - 1)), time: w.cost })));
}

const room = Float64Array.from(g.kind, (k) => (ROOM[g.header.kinds[k].replace('_link', '')] ?? 6) * 12), free = Float64Array.from(g.metres, (_, e) => empty(e, 0)); // room: trips an hour
const slow = (e: number, v: number) => free[e] * (1 + 0.35 * (v / room[e]) ** 2);
/** how: 'map' the fastest way on empty roads, 'alone' the fastest as the roads are now, 'shared' the least time added for everyone, at most 20% slower than the fastest. */
function drive(how: 'map' | 'alone' | 'shared', trips: number) {
  const load = new Float64Array(g.header.edges), one = trips / PAIRS / PART, on = pairs.map(() => new Uint8Array(PART));
  const put = (p: number, w: number, by: number) => { for (const e of pairs[p][w].edges) load[e] += by; };
  pairs.forEach((_, p) => put(p, 0, trips / PAIRS));
  if (how !== 'map') for (let pass = 0; pass < PASSES; pass++) for (let k = 0; k < PART; k++) for (let p = 0; p < PAIRS; p++) {
    put(p, on[p][k], -one);
    const time = pairs[p].map((w) => w.edges.reduce((s, e) => s + slow(e, load[e] + one), 0)), cap = Math.min(...time) * (1 + DETOUR);
    const price = how === 'alone' ? time : pairs[p].map((w, n) => (time[n] > cap ? Infinity : w.edges.reduce((s, e) => s + (load[e] + one) * slow(e, load[e] + one) - load[e] * slow(e, load[e]), 0)));
    on[p][k] = price.indexOf(Math.min(...price)); put(p, on[p][k], one);
  }
  let hours = 0, full = 0, longest = 0; for (let e = 0; e < load.length; e++) if (load[e] > 0.001) { hours += (load[e] * slow(e, load[e])) / 3600; if (load[e] > room[e]) full += g.metres[e] / 1000; longest = Math.max(longest, load[e] / room[e]); }
  return { load, hours, full, fullest: longest, moved: on.reduce((s, o) => s + o.filter((w) => w > 0).length, 0) / PAIRS / PART };
}
const rows: any[] = [], drawn: any = {};
for (const trips of DEMANDS) for (const how of ['map', 'alone', 'shared'] as const) {
  const { load, ...r } = drive(how, trips); rows.push({ trips, how, ...r });
  if (trips === SHOWN && how !== 'alone') drawn[how] = Array.from(load, (v, e) => [e, v] as const).filter(([, v]) => v > 0.5).map(([e, v]) => [Math.round(v), +(v / room[e]).toFixed(2), line(g, e).flat().map((x) => +x.toFixed(5))]);
}
const main: any[] = []; for (let e = 0; e < g.header.edges; e++) if (g.kind[e] <= 4 && g.twin[e] > e) main.push([g.kind[e], line(g, e).flat().map((x) => +x.toFixed(5))]);
await Bun.write(out, JSON.stringify({ city, box: g.header.box, pairs: PAIRS, rows, main, drawn }));
for (const r of rows) console.log(city, r.trips, r.how.padEnd(6), `${r.hours.toFixed(0)} h driven, ${r.full.toFixed(0)} km over full, fullest ${r.fullest.toFixed(1)}x, ${(100 * r.moved).toFixed(0)}% on another way`);
