// Turns a way into what the page draws and reads out.
import { NONE, apart, line, type Graph, type Point } from './graph.ts';
import { piece, road } from './roads.ts';
import { share, type Way } from './search.ts';

export type Turn = 'start' | 'straight' | 'left' | 'right' | 'back';
/** at: metres from the start of the trip to the start of this street. */
export type Step = { turn: Turn; street: string; metres: number; at: number; oneway: boolean };

/** The driven part of one street. */
function part(g: Graph, way: Way, i: number): Point[] {
  const e = way.edges[i], on = (s: Way['start']) => (s.edge === e ? s.along : g.twin[s.edge] === e ? 1 - s.along : null);
  const points = line(g, e), long = [0];
  for (let k = 1; k < points.length; k++) long.push(long[k - 1] + apart(points[k - 1], points[k]));
  const total = long[long.length - 1], first = i === 0 ? on(way.start) : null, last = i === way.edges.length - 1 ? on(way.end) : null;
  const a = (first ?? 0) * total, b = (last ?? 1) * total, inside = points.filter((_, k) => long[k] > a + 0.01 && long[k] < b - 0.01);
  return [first === null ? points[0] : [way.start.lon, way.start.lat], ...inside, last === null ? points[points.length - 1] : [way.end.lon, way.end.lat]];
}

/** The way as one line, with the seconds since the start at every point. at: when each street is entered, and the end. first: the point where each street begins. */
export function shape(g: Graph, way: Way, at: number[]): { line: Point[]; clock: number[]; first: number[] } {
  const out: Point[] = [], clock: number[] = [], first: number[] = [];
  way.edges.forEach((_, i) => {
    const points = part(g, way, i), long = points.slice(1).map((p, k) => apart(points[k], p)), total = long.reduce((a, b) => a + b, 0), took = at[i + 1] - at[i];
    if (!out.length) { out.push(points[0]); clock.push(0); }
    first.push(out.length - 1);
    let gone = 0;
    long.forEach((d, k) => { gone += d; if (d > 0) { out.push(points[k + 1]); clock.push(at[i] - at[0] + (total ? (took * gone) / total : 0)); } });
  });
  return { line: out, clock, first };
}

const name = (g: Graph, e: number) => g.header.names[g.name[e]].split(';')[0];
/** The direction of a line at its start or its end, from the last 20 metres. */
function heading(points: Point[], end: boolean): number {
  const p = end ? [...points].reverse() : points;
  let k = 1;
  while (k < p.length - 1 && apart(p[0], p[k]) < 20) k++;
  const dx = (p[k][0] - p[0][0]) * Math.cos((p[0][1] * Math.PI) / 180), dy = p[k][1] - p[0][1];
  return end ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx);
}

const turned = (from: number, to: number) => { const d = to - from; return (Math.atan2(Math.sin(d), Math.cos(d)) * 180) / Math.PI; };
/** Where the trip turns round: onto the other side of the same road, or straight back. The street of each such place, by its number in the way.
    Both sides have to be one-way, or it is a hairpin bend. */
function rounds(g: Graph, way: Way): Map<number, string> {
  const out = new Map<number, string>(), parts = way.edges.map((_, i) => part(g, way, i)), long = parts.map((p) => apart(p[0], p[p.length - 1]) > 2); // shorter ones have no direction
  let from = 0;
  way.edges.forEach((e, i) => {
    if (!long[i] || !name(g, e)) return;
    let gap = 0;
    for (let j = i - 1; j >= from && gap <= 45; gap += g.metres[way.edges[j]], j--) {
      const f = way.edges[j]; if (!long[j] || name(g, f) !== name(g, e) || !(g.twin[f] === e || (g.twin[f] === NONE && g.twin[e] === NONE))) continue;
      if (Math.abs(turned(heading(parts[j], true), heading(parts[i], false))) > 150) { out.set(j + 1, name(g, e)); from = i; break; }
    }
  });
  return out;
}

/** One entry for each street, and one for each time the trip turns round. Pieces without a name, and those under 25 metres, belong to the street before them. */
export function steps(g: Graph, way: Way): Step[] {
  const out: (Step & { line: Point[] })[] = [], round = rounds(g, way);
  let at = 0;
  way.edges.forEach((e, i) => {
    const metres = g.metres[e] * share(g, way, i), street = name(g, e), points = part(g, way, i), last = out[out.length - 1], oneway = g.twin[e] === NONE;
    if (round.has(i)) out.push({ turn: 'back', street: round.get(i)!, metres, at, oneway, line: points });
    else if (last && (!street || street === last.street)) { last.metres += metres; last.line.push(...points.slice(1)); last.oneway &&= oneway; }
    else if (last && !last.street) { last.street = street; last.metres += metres; last.line.push(...points.slice(1)); last.oneway = oneway; }
    else out.push({ turn: 'start', street, metres, at, oneway, line: points });
    at += metres;
  });
  const kept: typeof out = [];
  for (const s of out) {
    const last = kept[kept.length - 1];
    if (last && s.turn !== 'back' && (s.metres < 25 || s.street === last.street)) { last.metres += s.metres; last.line.push(...s.line.slice(1)); } else kept.push(s);
  }
  return kept.map(({ line: points, ...s }, i) => {
    if (!i || s.turn === 'back') return s;
    const d = turned(heading(kept[i - 1].line, true), heading(points, false));
    return { ...s, turn: Math.abs(d) < 35 ? 'straight' : Math.abs(d) > 155 ? 'back' : d > 0 ? 'left' : 'right' };
  });
}

/** The road under the trip, from each junction on: the point of the line where it begins, number of the street, lanes, metres wide, one way. */
export const under = (g: Graph, way: Way, first: number[]): [number, number, number, number, boolean][] =>
  way.edges.map((e, i) => { const r = road(g, e); return [first[i], piece(g, e), r.lanes, Math.round(r.width * 10) / 10, g.twin[e] === NONE]; });

export const metres = (g: Graph, way: Way) => way.edges.reduce((s, e, i) => s + g.metres[e] * share(g, way, i), 0);

/** The longest streets of one way that another does not use. */
export function missing(g: Graph, from: Way, to: Way): string[] {
  const has = new Set(to.edges.map((e) => name(g, e))), long = new Map<string, number>();
  for (const e of from.edges) { const n = name(g, e); if (n && !has.has(n)) long.set(n, (long.get(n) ?? 0) + g.metres[e]); }
  return [...long].filter(([, m]) => m > 200).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n);
}
