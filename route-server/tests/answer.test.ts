import { expect, test } from 'bun:test';
import { shape, steps } from '../lib/answer.ts';
import { apart, spot } from '../lib/graph.ts';
import { quickest, type Cost } from '../lib/search.ts';
import { street, town } from './town.ts';

// east along First Road, a nameless bit, north on Second Road, then west on Third Road
const g = town([[77.6, 12.97], [77.602, 12.97], [77.6025, 12.97], [77.6025, 12.973], [77.6, 12.973]], [
  { from: 0, to: 1, name: 'First Road;Old Road', bends: [[77.601, 12.9701]] }, { from: 1, to: 2 },
  { from: 2, to: 3, name: 'Second Road', oneway: true }, { from: 3, to: 4, name: 'Third Road' }
]);
const cost: Cost = (e) => g.metres[e] / 10, way = quickest(g, cost, spot(g, street(g, 0, 1), 0.5), spot(g, street(g, 3, 4), 0.5), 1000)!;
const at = [1000]; way.edges.forEach((e, i) => at.push(at[i] + (cost(e, 0) * (i === 0 || i === way.edges.length - 1 ? 0.5 : 1))));

test('the line starts and ends at the asked places and the clock runs with it', () => {
  const { line, clock } = shape(g, way, at);
  expect(line[0][0]).toBeCloseTo(77.601, 4); expect(line.at(-1)![0]).toBeCloseTo(77.60125, 4);
  expect(line).toHaveLength(clock.length);
  expect(clock[0]).toBe(0); expect(clock.at(-1)).toBeCloseTo(way.cost, 3);
  line.slice(1).forEach((p, i) => { expect(clock[i + 1]).toBeGreaterThan(clock[i]); expect((clock[i + 1] - clock[i]) * 10).toBeCloseTo(apart(line[i], p), 0); });
});

test('one line for each street, with the turn into it', () => {
  const list = steps(g, way);
  expect(list.map((s) => [s.turn, s.street])).toEqual([['start', 'First Road'], ['left', 'Second Road'], ['left', 'Third Road']]);
  expect(list[0].at).toBe(0);
  expect(list[1].at).toBeCloseTo(list[0].metres);
  expect(list.reduce((s, x) => s + x.metres, 0)).toBeCloseTo(way.cost * 10);
  expect(list.map((s) => s.oneway)).toEqual([false, true, false]);
});

test('a start and end at one point of a bend', () => {
  const s = spot(g, street(g, 0, 1), 0.2), e = spot(g, street(g, 0, 1), 0.9), w = quickest(g, cost, s, e, 0)!;
  const { line } = shape(g, w, [0, w.cost]);
  expect(line).toHaveLength(3); // both ends and the bend between them
  expect(steps(g, w)).toHaveLength(1);
});
