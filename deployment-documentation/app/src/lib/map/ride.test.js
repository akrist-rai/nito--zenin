import { expect, test } from 'bun:test';
import { along, measure, place, flat } from './ride.js';

const line = [[0, 0], [100, 0], [100, 50]], far = measure(line);

test('distances along a line', () => { expect(far).toEqual([0, 100, 150]); });
test('a point at a distance, at the ends and between', () => {
  expect(along(line, far, -5)).toEqual({ x: 0, y: 0, turn: 0 });
  expect(along(line, far, 25)).toEqual({ x: 25, y: 0, turn: 0 });
  expect(along(line, far, 125)).toEqual({ x: 100, y: 25, turn: Math.PI / 2 });
  expect(along(line, far, 999)).toEqual({ x: 100, y: 50, turn: Math.PI / 2 });
});
test('metres driven after some seconds follow the clock, not one speed', () => {
  const clock = [0, 10, 30]; // 10 m a second, then 2.5
  expect(place(clock, far, -1)).toBe(0);
  expect(place(clock, far, 5)).toBe(50);
  expect(place(clock, far, 20)).toBe(125);
  expect(place(clock, far, 99)).toBe(150);
});
test('longitude and latitude become metres and come back', () => {
  const f = flat([77.6, 12.97]), [x, y] = f.metres([77.601, 12.971]);
  expect(x).toBeCloseTo(108.5, 0); expect(y).toBeCloseTo(111.3, 0);
  const [a, b] = f.globe(x, y);
  expect(a).toBeCloseTo(77.601, 8); expect(b).toBeCloseTo(12.971, 8);
});
