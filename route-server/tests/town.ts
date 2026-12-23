// Small made-up towns in the format of a street file.
import { NONE, type Graph } from '../lib/graph.ts';

export type Street = { from: number; to: number; metres?: number; oneway?: boolean; bends?: [number, number][]; kind?: number; free?: number; name?: string };

/** points: longitude and latitude of each junction. Lengths default to the straight distance. */
export function town(points: [number, number][], streets: Street[], kinds = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential']): Graph {
  const far = (p: [number, number], q: [number, number]) => Math.hypot((q[0] - p[0]) * Math.cos((p[1] * Math.PI) / 180), q[1] - p[1]) * 111195;
  const names = [''], rows: (Street & { other: number; length: number; order: number })[] = [];
  for (const s of streets) {
    const line = [points[s.from], ...(s.bends ?? []), points[s.to]];
    const length = s.metres ?? line.slice(1).reduce((sum, p, i) => sum + far(line[i], p), 0);
    if (s.name && !names.includes(s.name)) names.push(s.name);
    const at = rows.length;
    rows.push({ ...s, length, other: s.oneway ? -1 : at + 1, order: at });
    if (!s.oneway) rows.push({ ...s, from: s.to, to: s.from, bends: [...(s.bends ?? [])].reverse(), length, other: at, order: at + 1 });
  }
  const sorted = [...rows].sort((a, b) => a.from - b.from || a.order - b.order), place = new Map(sorted.map((r, i) => [r.order, i]));
  const first = new Uint32Array(points.length + 1), shapeFirst = [0], shape: number[] = [];
  for (const r of sorted) first[r.from + 1]++;
  for (let i = 0; i < points.length; i++) first[i + 1] += first[i];
  for (const r of sorted) { for (const [x, y] of r.bends ?? []) shape.push(Math.round(x * 1e6), Math.round(y * 1e6)); shapeFirst.push(shape.length / 2); }
  const lon = points.map((p) => p[0]), lat = points.map((p) => p[1]);
  return {
    header: { version: 1, city: 'town', box: [Math.min(...lon), Math.min(...lat), Math.max(...lon), Math.max(...lat)], osm: '', nodes: points.length, edges: sorted.length, names, kinds, id: 'town' },
    xy: Int32Array.from(points.flatMap(([x, y]) => [Math.round(x * 1e6), Math.round(y * 1e6)])), first,
    from: Uint32Array.from(sorted, (r) => r.from), to: Uint32Array.from(sorted, (r) => r.to),
    metres: Float32Array.from(sorted, (r) => r.length), twin: Uint32Array.from(sorted, (r) => (r.other < 0 ? NONE : place.get(r.other)!)),
    name: Uint32Array.from(sorted, (r) => names.indexOf(r.name ?? '')), shape_first: Uint32Array.from(shapeFirst), shape: Int32Array.from(shape),
    kind: Uint8Array.from(sorted, (r) => r.kind ?? 5), free: Uint8Array.from(sorted, (r) => r.free ?? 20)
  };
}

/** The street from one junction to another. */
export const street = (g: Graph, from: number, to: number) => { for (let e = g.first[from]; e < g.first[from + 1]; e++) if (g.to[e] === to) return e; throw new Error(`no street ${from} to ${to}`); };

/** The same numbers on every run. */
export function random(seed: number) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
