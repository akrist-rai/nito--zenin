// A city's streets as flat arrays, read from the file written by india/streets.py.
export const NONE = 0xffffffff;

export type Header = { version: number; city: string; box: [number, number, number, number]; osm: string; nodes: number; edges: number; names: string[]; kinds: string[]; id: string };
export type Graph = {
  header: Header; xy: Int32Array; first: Uint32Array; from: Uint32Array; to: Uint32Array; metres: Float32Array; twin: Uint32Array;
  name: Uint32Array; shape_first: Uint32Array; shape: Int32Array; kind: Uint8Array; free: Uint8Array;
  /** How many lanes the whole street has, 0 if nobody counted them, and 0 on the ground, 1 a bridge, 2 a tunnel. Older files have neither. */
  lanes?: Uint8Array; level?: Uint8Array;
};
/** A place on a street. along: 0 at the start of the street, 1 at its end. metres: how far the asked point was from it. */
export type Spot = { edge: number; along: number; metres: number; lon: number; lat: number };
export type Point = [number, number];

const TYPES = { int32: Int32Array, uint32: Uint32Array, float32: Float32Array, uint8: Uint8Array } as const;

/** Header and arrays of a street file or a flow file. */
export function unpack(bytes: ArrayBuffer): { header: any; arrays: Record<string, any> } {
  const size = new DataView(bytes).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, size)));
  const arrays: Record<string, any> = {};
  let at = 4 + size;
  for (const [name, type, length] of header.arrays as [string, keyof typeof TYPES, number][]) {
    arrays[name] = new TYPES[type](bytes, at, length);
    at += arrays[name].byteLength;
  }
  return { header, arrays };
}

export function readGraph(bytes: ArrayBuffer): Graph {
  const { header, arrays } = unpack(bytes);
  if (header.version !== 1) throw new Error(`Street file version ${header.version} is not supported`);
  return { header, ...arrays } as Graph;
}

/** Every point of a street, junctions included, as longitude and latitude. */
export function line(g: Graph, edge: number): Point[] {
  const end = (n: number): Point => [g.xy[2 * n] / 1e6, g.xy[2 * n + 1] / 1e6], out = [end(g.from[edge])];
  for (let i = g.shape_first[edge]; i < g.shape_first[edge + 1]; i++) out.push([g.shape[2 * i] / 1e6, g.shape[2 * i + 1] / 1e6]);
  out.push(end(g.to[edge]));
  return out;
}

const DEGREE = 111195;
const wide = (lat: number) => Math.cos((lat * Math.PI) / 180);
/** Metres between two points of the same city. */
export const apart = (p: Point, q: Point) => Math.hypot((q[0] - p[0]) * wide((p[1] + q[1]) / 2), q[1] - p[1]) * DEGREE;

/** The point a share of the way along a street. */
export function spot(g: Graph, edge: number, along: number): Spot {
  const points = line(g, edge), steps = points.slice(1).map((p, i) => apart(points[i], p));
  let left = along * steps.reduce((a, b) => a + b, 0), i = 0;
  while (i < steps.length - 1 && left > steps[i]) left -= steps[i++];
  const u = steps[i] ? Math.min(1, left / steps[i]) : 0, [p, q] = [points[i], points[i + 1]];
  return { edge, along, metres: 0, lon: p[0] + (q[0] - p[0]) * u, lat: p[1] + (q[1] - p[1]) * u };
}

const CELL = 0.006; // degrees, a little over 500 m
const cells = new WeakMap<Graph, Map<number, number[]>>();
const key = (i: number, j: number) => i * 100000 + j;

function index(g: Graph) {
  let map = cells.get(g);
  if (map) return map;
  cells.set(g, (map = new Map()));
  for (let e = 0; e < g.header.edges; e++) {
    if (g.twin[e] < e) continue; // the other direction is in already
    const points = line(g, e), mine = new Set<number>();
    for (let k = 1; k < points.length; k++) {
      const [p, q] = [points[k - 1], points[k]];
      for (let i = Math.floor(Math.min(p[0], q[0]) / CELL); i <= Math.floor(Math.max(p[0], q[0]) / CELL); i++)
        for (let j = Math.floor(Math.min(p[1], q[1]) / CELL); j <= Math.floor(Math.max(p[1], q[1]) / CELL); j++) mine.add(key(i, j));
    }
    for (const c of mine) { const list = map.get(c); if (list) list.push(e); else map.set(c, [e]); }
  }
  return map;
}

/** The streets that touch the same square of about 600 metres. */
export const nearby = (g: Graph, [lon, lat]: Point) => index(g).get(key(Math.floor(lon / CELL), Math.floor(lat / CELL))) ?? [];

/** The closest place on any street, or null when every street is further than `limit` metres. At most about 600. */
export function nearest(g: Graph, lon: number, lat: number, limit = 500): Spot | null {
  const map = index(g), i = Math.floor(lon / CELL), j = Math.floor(lat / CELL), k = wide(lat);
  let best: Spot | null = null, least = limit;
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const e of map.get(key(a, b)) ?? []) {
    const points = line(g, e);
    let before = 0, hit = -1, x = 0, y = 0;
    for (let s = 1; s < points.length; s++) {
      const [p, q] = [points[s - 1], points[s]], dx = (q[0] - p[0]) * k, dy = q[1] - p[1], long = Math.hypot(dx, dy) * DEGREE;
      const u = long ? Math.max(0, Math.min(1, ((lon - p[0]) * k * dx + (lat - p[1]) * dy) / (dx * dx + dy * dy))) : 0;
      const px = p[0] + (q[0] - p[0]) * u, py = p[1] + (q[1] - p[1]) * u, d = Math.hypot((lon - px) * k, lat - py) * DEGREE;
      if (d < least) { least = d; hit = before + u * long; x = px; y = py; }
      before += long;
    }
    if (hit >= 0) best = { edge: e, along: before ? Math.min(1, hit / before) : 0, metres: least, lon: x, lat: y };
  }
  return best;
}
