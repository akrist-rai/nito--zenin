import { describe, expect, test } from 'bun:test';
import { nearest, spot, type Graph } from '../lib/graph.ts';
import { quickest, several, type Way } from '../lib/search.ts';
import { random, street, town, type Street } from './town.ts';

const metres = (g: Graph) => (e: number) => g.metres[e];
const nodes = (g: Graph, way: Way) => [g.from[way.edges[0]], ...way.edges.map((e) => g.to[e])];
// a square of about 111 m a side: 0 1 above 3 2
const SQUARE: [number, number][] = [[77.6, 12.971], [77.601, 12.971], [77.601, 12.97], [77.6, 12.97]];

/** The least cost over every simple way from one junction to another, tried one by one. */
function byHand(g: Graph, cost: (e: number, at: number) => number, from: number, to: number, at: number) {
  let best = Infinity;
  const been = new Set([from]);
  const go = (n: number, spent: number) => {
    if (n === to) { best = Math.min(best, spent); return; }
    for (let e = g.first[n]; e < g.first[n + 1]; e++) {
      const m = g.to[e];
      if (been.has(m)) continue;
      been.add(m); go(m, spent + cost(e, at + spent)); been.delete(m);
    }
  };
  go(from, 0);
  return best;
}

test('quickest equals every possible way', () => {
  const r = random(7);
  for (let round = 0; round < 200; round++) {
    const points = Array.from({ length: 7 }, () => [77.6 + r() * 0.01, 12.97 + r() * 0.01] as [number, number]);
    const streets: Street[] = [];
    for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) if (r() < 0.45) streets.push(r() < 0.3 ? { from: b, to: a, oneway: true } : { from: a, to: b });
    const g = town(points, streets), base = Float64Array.from({ length: g.header.edges }, () => 20 + r() * 200);
    // gets slower with the clock, but never so fast that waiting would pay
    const cost = (e: number, at: number) => base[e] * (1 + 0.3 * Math.min(1, at / 600));
    const starts = [...Array(7).keys()].filter((n) => g.first[n + 1] > g.first[n]);
    const from = starts[Math.floor(r() * starts.length)], to = Math.floor(r() * 7);
    if (from === to || ![...g.to].includes(to)) continue;
    const start = spot(g, g.first[from], 0), end = spot(g, [...g.to].indexOf(to), 1);
    // leaving from the very end of a street: any street at that junction will do
    const way = quickest(g, cost, start, end, 0), best = byHand(g, cost, from, to, 0);
    if (best === Infinity) expect(way).toBeNull();
    else expect(way!.cost).toBeCloseTo(best, 3);
  }
});

test('time decides, not distance', () => {
  const g = town(SQUARE, [{ from: 0, to: 1 }, { from: 1, to: 2 }, { from: 0, to: 3 }, { from: 3, to: 2, metres: 400 }]);
  const start = spot(g, street(g, 0, 1), 0), end = spot(g, street(g, 1, 2), 1);
  const slow = (e: number) => g.metres[e] * (e === street(g, 1, 2) ? 10 : 1);
  expect(nodes(g, quickest(g, metres(g), start, end, 0)!)).toEqual([0, 1, 2]);
  expect(nodes(g, quickest(g, slow, start, end, 0)!)).toEqual([0, 3, 2]);
});

test('a street that is about to jam is judged at the time it is reached', () => {
  const g = town(SQUARE, [{ from: 0, to: 1 }, { from: 1, to: 2 }, { from: 0, to: 3 }, { from: 3, to: 2 }]);
  const start = spot(g, street(g, 0, 1), 0), end = spot(g, street(g, 1, 2), 1);
  const jam = street(g, 1, 2), cost = (e: number, at: number) => (e === jam ? (at < 1300 ? 100 : 900) : e === street(g, 3, 2) ? 200 : 400);
  expect(nodes(g, quickest(g, cost, start, end, 0)!)).toEqual([0, 1, 2]);
  expect(nodes(g, quickest(g, cost, start, end, 1000)!)).toEqual([0, 3, 2]);
});

describe('one-way streets', () => {
  const g = town(SQUARE, [{ from: 0, to: 1, oneway: true }, { from: 1, to: 2 }, { from: 2, to: 3 }, { from: 3, to: 0 }]);
  test('are never used backwards', () => {
    const way = quickest(g, metres(g), spot(g, street(g, 1, 2), 0), spot(g, street(g, 3, 0), 1), 0)!;
    expect(nodes(g, way)).toEqual([1, 2, 3, 0]);
  });
  test('ahead on the same street is part of that street', () => {
    const e = street(g, 0, 1), way = quickest(g, metres(g), spot(g, e, 0.2), spot(g, e, 0.7), 0)!;
    expect(way.edges).toEqual([e]);
    expect(way.cost).toBeCloseTo(g.metres[e] * 0.5, 2);
  });
  test('behind on the same street goes round the block', () => {
    const e = street(g, 0, 1), way = quickest(g, metres(g), spot(g, e, 0.7), spot(g, e, 0.2), 0)!;
    expect(way.edges.length).toBe(5);
    expect(way.edges[0]).toBe(e); expect(way.edges[4]).toBe(e);
    expect(way.cost).toBeCloseTo(g.metres[e] * 0.5 + 3 * 111.195, -1);
  });
  test('behind on a two-way street simply turns', () => {
    const e = street(g, 1, 2), way = quickest(g, metres(g), spot(g, e, 0.7), spot(g, e, 0.2), 0)!;
    expect(way.edges).toEqual([g.twin[e]]);
    expect(way.cost).toBeCloseTo(g.metres[e] * 0.5, 2);
  });
});

test('no way gives null', () => {
  const g = town([...SQUARE, [77.605, 12.971], [77.606, 12.971]], [{ from: 0, to: 1 }, { from: 4, to: 5 }]);
  expect(quickest(g, metres(g), spot(g, street(g, 0, 1), 0.5), spot(g, street(g, 4, 5), 0.5), 0)).toBeNull();
});

test('several ways join start and end and differ', () => {
  const size = 9, points: [number, number][] = [], streets: Street[] = [], r = random(3);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    points.push([77.6 + i * 0.002 + r() * 0.0006, 12.97 + j * 0.002 + r() * 0.0006]);
    if (i) streets.push({ from: j * size + i - 1, to: j * size + i });
    if (j) streets.push({ from: (j - 1) * size + i, to: j * size + i });
  }
  const g = town(points, streets), start = spot(g, street(g, 0, 1), 0.5), end = spot(g, street(g, size * size - 2, size * size - 1), 0.5);
  const ways = several(g, metres(g), start, end, 0);
  expect(ways.length).toBeGreaterThanOrEqual(4);
  expect(ways[0].cost).toBeCloseTo(quickest(g, metres(g), start, end, 0)!.cost, 6);
  const long = (list: number[]) => list.reduce((s, e) => s + g.metres[e], 0);
  for (const [i, w] of ways.entries()) {
    expect(w.edges[0] === start.edge || w.edges[0] === g.twin[start.edge]).toBeTrue();
    w.edges.slice(1).forEach((e, k) => expect(g.from[e]).toBe(g.to[w.edges[k]]));
    for (const v of ways.slice(0, i)) expect(long(w.edges.filter((e) => v.edges.includes(e))) / long(w.edges)).toBeLessThanOrEqual(0.8);
  }
});

describe('nearest', () => {
  const g = town(SQUARE, [{ from: 0, to: 1, bends: [[77.6005, 12.972]] }, { from: 1, to: 2 }]);
  test('finds the street beside a bend and how far along it is', () => {
    const s = nearest(g, 77.6005, 12.9721)!;
    expect([street(g, 0, 1), street(g, 1, 0)]).toContain(s.edge);
    expect(s.along).toBeCloseTo(0.5, 1);
    expect(s.metres).toBeCloseTo(11.1, 0);
    expect(s.lat).toBeCloseTo(12.972, 5);
  });
  test('refuses a point far from every street', () => expect(nearest(g, 77.6, 12.98)).toBeNull());
  test('takes the closer of two streets', () => expect(g.to[nearest(g, 77.60105, 12.9702)!.edge] + g.from[nearest(g, 77.60105, 12.9702)!.edge]).toBe(3));
});
