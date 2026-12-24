import { expect, test } from 'bun:test';
import { shape, under } from '../lib/answer.ts';
import { road, streets } from '../lib/roads.ts';
import { street, town } from './town.ts';

const M = 1 / 111195, lat = 12.97, k = Math.cos((lat * Math.PI) / 180), at = (x: number, y: number): [number, number] => [77.6 + (x * M) / k, lat + y * M];
// a main road with two sides 9 metres apart, driven on the left, a lane, and a counted road
const g = town([at(0, 0), at(200, 0), at(200, 9), at(0, 9), at(0, 300), at(200, 300)], [
  { from: 1, to: 0, kind: 1, oneway: true, name: 'Ring Road;NH 1' }, { from: 3, to: 2, kind: 1, oneway: true, name: 'Ring Road;NH 1' }, { from: 0, to: 4 }, { from: 4, to: 5, kind: 2, lanes: 3, level: 1 }
]);

test('a road is as wide as its lanes, and never wider than the way to its other side', () => {
  const west = road(g, street(g, 1, 0)), fly = road(g, street(g, 4, 5)), lane = road(g, street(g, 0, 4));
  expect(west.lanes).toBe(3);
  expect(west.counted).toBe(false);
  expect(fly).toMatchObject({ lanes: 3, gap: 0, counted: true });
  expect(fly.width).toBeCloseTo(3 * 3.3 + 0.8);
  expect(lane.width).toBeCloseTo(5.4);
  expect(road(g, street(g, 4, 0))).toBe(lane);
});

test('the other side is only looked for on the right', () => {
  // going west at y 0 the other side at y 9 is on the right; swapped, both would drive on the wrong side
  expect(road(g, street(g, 1, 0)).gap).toBeCloseTo(9, 0);
  expect(road(g, street(g, 1, 0)).width).toBeLessThan(8);
  const wrong = town([at(0, 0), at(200, 0), at(200, 9), at(0, 9)], [{ from: 0, to: 1, kind: 1, oneway: true }, { from: 2, to: 3, kind: 1, oneway: true }]);
  expect(road(wrong, 0).gap).toBe(0);
});

test('a tile lists each street once, in the direction of travel', () => {
  const [cx, cy] = [Math.floor(((77.6 + 180) / 360) * 2 ** 16), Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** 16)], near = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => [cx + i, cy + j]));
  const all = new Map<number, any>(); let names: string[] = [];
  for (const [x, y] of near) { const t = streets(g, `${x}-${y}`); for (const r of t.rows as any[]) { expect(all.has(r[0])).toBe(false); all.set(r[0], r); names.push(t.names[r[7]]); } }
  expect(all.size).toBe(4);
  expect(names.sort()).toEqual(['', '', 'Ring Road', 'Ring Road']);
  const west = all.get(street(g, 1, 0));
  expect(west.slice(4, 10)).toEqual([9, 1, 0, west[7], 1, 0]);
  expect(west[10][0]).toBeGreaterThan(west[10][2]);
  expect(streets(g, '1-1').rows).toEqual([]);
});

test('the road under a trip follows it from junction to junction', () => {
  const e = [street(g, 1, 0), street(g, 0, 4), street(g, 4, 5)], spot = (edge: number, along: number) => ({ edge, along, metres: 0, lon: 0, lat: 0 });
  const way = { edges: e, start: { ...spot(e[0], 0.5), lon: at(100, 0)[0], lat }, end: { ...spot(e[2], 1), lon: at(200, 300)[0], lat: at(200, 300)[1] }, cost: 0 } as any, s = shape(g, way, [0, 10, 40, 60]), rows = under(g, way, s.first);
  expect(rows.map((r) => s.line[r[0]].map((v) => v.toFixed(4)))).toEqual([at(100, 0), at(0, 0), at(0, 300)].map((p) => p.map((v) => v.toFixed(4))));
  expect(rows.map((r) => [r[2], r[4]])).toEqual([[3, true], [1, false], [3, false]]);
});
