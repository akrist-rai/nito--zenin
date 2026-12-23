// The quickest way through a city when every street has its own time, which may change with the clock.
import { NONE, apart, type Graph, type Point, type Spot } from './graph.ts';

/** Seconds to drive a whole street when it is entered at unix time `at`. */
export type Cost = (edge: number, at: number) => number;
/** start and end lie on the first and the last street, which are driven only in part. */
export type Way = { edges: number[]; cost: number; start: Spot; end: Spot };

/** A queue that always hands out the smallest key. */
class Heap {
  keys = new Float64Array(1024); items = new Uint32Array(1024); size = 0;
  push(key: number, item: number) {
    if (this.size === this.keys.length) {
      const k = new Float64Array(this.size * 2), v = new Uint32Array(this.size * 2);
      k.set(this.keys); v.set(this.items); this.keys = k; this.items = v;
    }
    let i = this.size++;
    while (i) { const up = (i - 1) >> 1; if (this.keys[up] <= key) break; this.keys[i] = this.keys[up]; this.items[i] = this.items[up]; i = up; }
    this.keys[i] = key; this.items[i] = item;
  }
  pop() {
    const top = this.items[0], key = this.keys[--this.size], item = this.items[this.size];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.size) break;
      if (c + 1 < this.size && this.keys[c + 1] < this.keys[c]) c++;
      if (this.keys[c] >= key) break;
      this.keys[i] = this.keys[c]; this.items[i] = this.items[c]; i = c;
    }
    this.keys[i] = key; this.items[i] = item;
    return top;
  }
}

/** How a spot is reached or left: [junction, street driven in part or -1, share of that street]. */
function doors(g: Graph, { edge, along }: Spot, leaving: boolean): [number, number, number][] {
  const twin = g.twin[edge], out: [number, number, number][] = [];
  if (leaving) {
    if (along <= 0) out.push([g.from[edge], -1, 0]);
    out.push([g.to[edge], edge, 1 - along]);
    if (twin !== NONE && along > 0) out.push([g.from[edge], twin, along]);
  } else {
    if (along >= 1) out.push([g.to[edge], -1, 0]);
    out.push([g.from[edge], edge, along]);
    if (twin !== NONE && along < 1) out.push([g.to[edge], twin, 1 - along]);
  }
  return out;
}

/** Start and end on one street, with nothing in between. */
function straight(g: Graph, start: Spot, end: Spot): [number, number] | null {
  const twin = g.twin[start.edge], b = end.edge === start.edge ? end.along : end.edge === twin ? 1 - end.along : NaN;
  if (b >= start.along) return [start.edge, b - start.along];
  return b < start.along && twin !== NONE ? [twin, start.along - b] : null;
}

/** floor: the least any metre can cost. With it the search looks towards the end first. */
export function quickest(g: Graph, cost: Cost, start: Spot, end: Spot, at: number, floor = 0): Way | null {
  const n = g.header.nodes, spent = new Float64Array(n).fill(Infinity), by = new Int32Array(n).fill(-1), root = new Uint8Array(n), done = new Uint8Array(n);
  const heap = new Heap(), goal: Point = [end.lon, end.lat];
  const ahead = (m: number) => (floor ? floor * 0.99 * apart([g.xy[2 * m] / 1e6, g.xy[2 * m + 1] / 1e6], goal) : 0);
  const reach = (m: number, seconds: number, edge: number, first: number) => {
    if (seconds >= spent[m]) return;
    spent[m] = seconds; by[m] = edge; root[m] = first;
    heap.push(seconds + ahead(m), m);
  };
  for (const [m, e, share] of doors(g, start, true)) reach(m, e < 0 ? 0 : cost(e, at) * share, e, 1);
  const exits = doors(g, end, false);

  let best = Infinity, last = -1, tail = -1;
  const direct = straight(g, start, end);
  if (direct) { best = cost(direct[0], at) * direct[1]; tail = direct[0]; }
  while (heap.size && heap.keys[0] < best) {
    const m = heap.pop();
    if (done[m]) continue;
    done[m] = 1;
    for (const [door, e, share] of exits) if (door === m) {
      const total = spent[m] + (e < 0 ? 0 : cost(e, at + spent[m]) * share);
      if (total < best) { best = total; last = m; tail = e; }
    }
    for (let e = g.first[m]; e < g.first[m + 1]; e++) if (!done[g.to[e]]) reach(g.to[e], spent[m] + cost(e, at + spent[m]), e, 0);
  }
  if (best === Infinity) return null;
  const edges = tail < 0 ? [] : [tail];
  for (let m = last; m >= 0; ) {
    if (by[m] >= 0) edges.unshift(by[m]);
    m = root[m] ? -1 : g.from[by[m]];
  }
  return { edges, cost: best, start, end };
}

/** Which share of street i of a way is driven. */
export function share(g: Graph, { edges, start, end }: Way, i: number): number {
  const e = edges[i], on = (s: Spot) => (s.edge === e ? s.along : g.twin[s.edge] === e ? 1 - s.along : NaN);
  const a = i === 0 ? on(start) : 0, b = i === edges.length - 1 ? on(end) : 1;
  return Math.max(0, (Number.isNaN(b) ? 1 : b) - (Number.isNaN(a) ? 0 : a));
}

/** Seconds of a way when it is driven at the given time. */
export function drive(g: Graph, cost: Cost, way: Way, at: number): number {
  return way.edges.reduce((spent, e, i) => spent + cost(e, at + spent) * share(g, way, i), 0);
}

/** Up to `count` ways that differ, the quickest first. No two share more than 80% of their length. */
export function several(g: Graph, cost: Cost, start: Spot, end: Spot, at: number, count = 7, floor = 0): Way[] {
  const first = quickest(g, cost, start, end, at, floor);
  if (!first) return [];
  const found = [first], extra = new Map<number, number>();
  const dearer = (way: Way) => { for (const e of way.edges) for (const d of [e, g.twin[e]]) if (d !== NONE) extra.set(d, (extra.get(d) ?? 1) * 1.35); };
  dearer(first);
  for (let tries = 0; tries < count * 2 && found.length < count; tries++) {
    const way = quickest(g, (e, t) => cost(e, t) * (extra.get(e) ?? 1), start, end, at, floor);
    if (!way) break;
    dearer(way);
    const long = way.edges.reduce((s, e) => s + g.metres[e], 0);
    const same = Math.max(...found.map((f) => { const has = new Set(f.edges); return way.edges.reduce((s, e) => s + (has.has(e) ? g.metres[e] : 0), 0); }));
    if (same / long <= 0.8) found.push({ ...way, cost: drive(g, cost, way, at) });
  }
  return found;
}
