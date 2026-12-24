// How a street looks on the ground: its lanes, its width, and the other side of a road with a middle strip.
import { NONE, apart, line, nearby, type Graph, type Point } from './graph.ts';

const LANE = 3.3, EDGE = 0.8; // metres
/** Lanes of a street that nobody counted: one way, and both ways together. */
const USUAL: Record<string, [number, number]> = { motorway: [3, 4], trunk: [3, 4], primary: [2, 4], secondary: [2, 2], tertiary: [2, 2], unclassified: [1, 2] };
const BIG = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'];

/** gap: metres from the middle of this side to the middle of the other side, 0 without one. counted: the lanes are in the map data. */
export type Road = { lanes: number; width: number; gap: number; counted: boolean };
const held = new WeakMap<Graph, Map<number, Road>>();

/** The same number for both directions of a street. */
export const piece = (g: Graph, e: number) => (g.twin[e] === NONE ? e : Math.min(e, g.twin[e]));

/** How far away the traffic the other way runs, on the right because India drives on the left. */
function across(g: Graph, e: number): number {
  const points = line(g, e), found: number[] = [];
  let long = 0; for (let i = 1; i < points.length; i++) long += apart(points[i - 1], points[i]);
  if (long < 15) return 0;
  for (const share of [0.25, 0.5, 0.75]) {
    let left = long * share, i = 1; while (i < points.length - 1 && left > apart(points[i - 1], points[i])) left -= apart(points[i - 1], points[i++]);
    const [p, q] = [points[i - 1], points[i]], d = apart(p, q) || 1, k = Math.cos((p[1] * Math.PI) / 180), at: Point = [p[0] + ((q[0] - p[0]) * left) / d, p[1] + ((q[1] - p[1]) * left) / d];
    const metres = ([x, y]: Point) => [(x - at[0]) * k * 111195, (y - at[1]) * 111195], [ux, uy] = metres([at[0] + q[0] - p[0], at[1] + q[1] - p[1]]).map((v) => v / d);
    let best = Infinity;
    for (const f of nearby(g, at)) {
      if (f === e || g.twin[f] !== NONE || Math.abs(g.kind[f] - g.kind[e]) > 1) continue;
      const other = line(g, f).map(metres);
      for (let s = 1; s < other.length; s++) {
        const [a, b] = [other[s - 1], other[s]], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (!l || (dx * ux + dy * uy) / l > -0.9) continue;
        const u = Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / (l * l))), x = a[0] + dx * u, y = a[1] + dy * u, side = x * uy - y * ux; // positive to the right
        if (Math.abs(x * ux + y * uy) < 4 && side > 3 && side < 32) best = Math.min(best, side);
      }
    }
    if (best < Infinity) found.push(best);
  }
  return found.length > 1 ? found.sort((a, b) => a - b)[0] : 0;
}

export function road(g: Graph, edge: number): Road {
  let mine = held.get(g); if (!mine) held.set(g, (mine = new Map()));
  const e = piece(g, edge), old = mine.get(e); if (old) return old;
  const kind = g.header.kinds[g.kind[e]], single = g.twin[e] === NONE, told = g.lanes?.[e] ?? 0;
  const lanes = told || (kind.endsWith('_link') ? 1 : USUAL[kind]?.[single ? 0 : 1] ?? 1), gap = single && BIG.includes(kind) ? across(g, e) : 0;
  const full = lanes === 1 && !single ? 5.4 : lanes * LANE + EDGE;
  const out = { lanes, width: gap ? Math.max(Math.min(full, gap - 1.4), 3.4) : full, gap, counted: told > 0 };
  mine.set(e, out);
  return out;
}

const Z = 16, tiles = new WeakMap<Graph, Map<string, number[]>>();
const tile = ([lon, lat]: Point) => { const n = 2 ** Z; return `${Math.floor(((lon + 180) / 360) * n)}-${Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n)}`; };

/** The streets whose middle lies in one map tile of level 16. Each once, drawn in the direction of travel if it is one way.
    One row: number, kind, lanes, metres wide, metres to the other side, one way, level, name, the junctions at its ends, and its points. */
export function streets(g: Graph, name: string) {
  let all = tiles.get(g);
  if (!all) {
    tiles.set(g, (all = new Map()));
    for (let e = 0; e < g.header.edges; e++) { if (g.twin[e] < e) continue; const p = line(g, e), at = tile(p[p.length >> 1]), list = all.get(at); if (list) list.push(e); else all.set(at, [e]); }
  }
  const names: string[] = [], place = new Map<number, number>();
  const called = (n: number) => { let i = place.get(n); if (i === undefined) { place.set(n, (i = names.length)); names.push(g.header.names[n].split(';')[0]); } return i; };
  const rows = (all.get(name) ?? []).map((e) => {
    const r = road(g, e), round = (v: number) => Math.round(v * 10) / 10;
    return [e, g.kind[e], r.lanes, round(r.width), round(r.gap), g.twin[e] === NONE ? 1 : 0, g.level?.[e] ?? 0, called(g.name[e]), g.from[e], g.to[e], line(g, e).flat()];
  });
  return { kinds: g.header.kinds, names, rows };
}
