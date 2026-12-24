// How long a trip across a city takes to work out: bun scripts/time.ts bengaluru
import { apart, nearest, readGraph, type Spot } from '../lib/graph.ts';
import { quickest, several } from '../lib/search.ts';
import { random } from '../tests/town.ts';

const city = process.argv[2] ?? 'bengaluru', began = performance.now();
const g = readGraph(await Bun.file(`${import.meta.dir}/../../output/streets/${city}.streets`).arrayBuffer());
nearest(g, g.xy[0] / 1e6, g.xy[1] / 1e6);
const loaded = performance.now() - began;

const cost = (e: number) => (g.metres[e] * 3.6) / g.free[e], floor = 3.6 / 70, r = random(11), [w, s, e, n] = g.header.box;
const place = (): Spot => { for (;;) { const p = nearest(g, w + r() * (e - w), s + r() * (n - s)); if (p) return p; } };
const one: number[] = [], many: number[] = [], long: number[] = [];
let none = 0;
for (let i = 0; i < 200; i++) {
  const a = place(), b = place();
  let t = performance.now();
  if (!quickest(g, cost, a, b, 0, floor)) none++;
  one.push(performance.now() - t); long.push(apart([a.lon, a.lat], [b.lon, b.lat]) / 1000);
  if (i % 8) continue;
  t = performance.now(); several(g, cost, a, b, 0, 7, floor); many.push(performance.now() - t);
}
const at = (list: number[], share: number) => Math.round(list.sort((x, y) => x - y)[Math.floor((list.length - 1) * share)]);
console.log(`${city}: ${g.header.nodes} junctions, ${g.header.edges} streets, read in ${Math.round(loaded)} ms`);
console.log(`200 trips, ${at(long, 0.5)} km apart in the middle, ${none} without a way`);
console.log(`one way: ${at(one, 0.5)} ms in the middle, ${at(one, 0.95)} ms for 95 in 100, ${at(one, 1)} ms at worst`);
console.log(`seven ways: ${at(many, 0.5)} ms in the middle, ${at(many, 0.95)} ms for 95 in 100 (${many.length} trips)`);
console.log(`memory: ${Math.round(process.memoryUsage().rss / 1e6)} MB`);
