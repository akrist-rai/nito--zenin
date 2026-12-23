// Turns the TransportationNetworks files into the JSON the proof page loads.
// usage: node scripts/make-benchmarks.mjs path/to/TransportationNetworks
import { readFileSync, writeFileSync } from 'node:fs';
import { load, totalTime, bestPossible, freeFlow, run } from '../src/lib/assign.js';

const root = process.argv[2];
const sets = [
  { id: 'anaheim', folder: 'Anaheim', name: 'Anaheim', place: 'California, 1992', packet: 10, coords: 'anaheim_nodes.geojson' },
  { id: 'siouxfalls', folder: 'SiouxFalls', name: 'Sioux Falls', place: 'a classic test network', packet: 100, coords: 'SiouxFallsCoordinates.geojson' }
];
const summary = {};
for (const s of sets) {
  const read = (file) => readFileSync(`${root}/${s.folder}/${file}`, 'utf8');
  const net = read(`${s.folder}_net.tntp`);
  const flow = new Map(read(`${s.folder}_flow.tntp`).split('\n').slice(1).map((l) => l.trim().split(/\s+/).map(Number)).filter((a) => a.length >= 4).map(([a, b, v]) => [`${a}>${b}`, v]));
  const links = net.split('<END OF METADATA>')[1].split('\n').map((l) => l.trim().split(/\s+/)).filter((a) => a.length > 9 && /^\d+$/.test(a[0]))
    .map((a) => [+a[0], +a[1], Math.round(+a[2] * 10) / 10, +a[4], +a[5], +a[6], Math.round(flow.get(`${a[0]}>${a[1]}`) * 10) / 10]);
  const od = [];
  let origin;
  for (const part of read(`${s.folder}_trips.tntp`).split('<END OF METADATA>')[1].split(/(Origin\s+\d+)/)) {
    const head = part.match(/Origin\s+(\d+)/);
    if (head) { origin = +head[1]; continue; }
    for (const m of part.matchAll(/(\d+)\s*:\s*([\d.]+)/g)) if (+m[2] > 0 && +m[1] !== origin) od.push([origin, +m[1], +m[2]]);
  }
  const nodes = [];
  for (const f of JSON.parse(read(s.coords)).features) nodes[f.properties.id] = f.geometry.coordinates.map((v) => Math.round(v * 1e5) / 1e5);
  const data = { name: s.name, place: s.place, first: +net.match(/FIRST THRU NODE>\s*(\d+)/)[1], packet: s.packet, nodes, links, od };
  const loaded = load(data);
  data.best = Math.round(totalTime(loaded, bestPossible(loaded)));
  data.free = Math.round(totalTime(loaded, freeFlow(loaded)));
  writeFileSync(new URL(`../src/lib/bench/${s.id}.json`, import.meta.url), JSON.stringify(data));

  const gap = (t) => +(((t / loaded.equilibrium) - 1) * 100).toFixed(2);
  summary[s.id] = { trips: od.reduce((a, q) => a + q[2], 0), links: links.length, free: gap(data.free), best: gap(data.best) };
  for (const rank of ['documented', 'delay']) {
    const passes = [...run(loaded, { rank })].map((r) => gap(r.total));
    summary[s.id][rank] = { once: passes[0], ten: passes.at(-1) };
  }
}
console.log(JSON.stringify(summary, null, 1));
