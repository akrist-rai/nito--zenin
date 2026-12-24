import { expect, test } from 'bun:test';
import { halt, lane, lights, net, paint, shade, shift } from './roads.js';
import { traffic, vehicle } from './traffic.js';

const kinds = ['trunk', 'primary', 'residential'], same = (p) => p;
/** Rows as the route server sends them, on a plane in metres. */
const row = (id, kind, lanes, width, oneway, a, b, line, { gap = 0, level = 0 } = {}) => [id, kind, lanes, width, gap, oneway, level, 0, a, b, line.flat()];
const web = (...rows) => { const w = net(same); w.add('t', { kinds, names: ['Road'], rows }); return w; };
const list = (w) => [...w.pieces()];

test('the trip keeps left of the middle, and one way it takes a lane of its own', () => {
  expect(lane(2, 7, false).at(0)).toBeCloseTo(1.75);
  const three = lane(3, 9, true);
  expect([0, 1, 2].map(three.at)).toEqual([-3, 0, 3]);
  expect(three.mine).toBe(1);
});

test('moving a trip into its lane goes to the left and keeps time', () => {
  const s = shift([[0, 0], [100, 0], [100, 100]], [0, 10, 20], [[0, 1, 2, 8, false], [1, 2, 2, 8, false]]);
  expect(s.line[0]).toEqual([0, 2]); // driving east, left is north
  expect(s.line.at(-1)[0]).toBeCloseTo(98); // driving north, left is west
  expect(s.clock.at(-1)).toBe(20);
  expect(s.clock).toEqual([...s.clock].sort((a, b) => a - b));
  expect(s.far.length).toBe(s.line.length);
  expect(s.now(200)).toBeCloseTo(s.far.at(-1));
  expect(s.now(0)).toBe(0);
});

test('a short piece on the inside of a corner never makes the trip run backwards', () => {
  const line = [[0, 0], [100, 0], [100, 1.5], [0, 1.5]], s = shift(line, [0, 10, 11, 21], [[0, 1, 2, 8, false]]);
  expect(s.line.every((p) => p.every(Number.isFinite))).toBe(true);
  for (let i = 1; i < s.far.length; i++) expect(s.far[i]).toBeGreaterThanOrEqual(s.far[i - 1]);
});

test('paint stops at a main crossing, but not at a lane on the other side', () => {
  const w = web(row(1, 0, 3, 10, 1, 1, 2, [[-100, 0], [0, 0]]), row(2, 0, 3, 10, 1, 2, 3, [[0, 0], [100, 0]]), row(3, 1, 2, 7, 0, 4, 2, [[0, -100], [0, 0]]), row(4, 2, 1, 5, 0, 3, 5, [[100, 0], [100, 80]])), [one, two] = list(w);
  expect(w.end(one, 1)).toMatchObject({ big: true, left: 0 });
  expect(w.end(one, 1).all).toBeGreaterThan(3.5);
  expect(halt(one, w.end(one, 1))).toBeGreaterThan(w.end(one, 1).all);
  expect(w.end(two, 1)).toMatchObject({ all: 0, big: false, right: 0 }); // a lane on the left leaves the lane lines alone
  expect(w.end(two, 1).left).toBeGreaterThan(2);
  const p = paint(w, 't', shade([])); expect(p.geometry.attributes.position.count).toBeGreaterThan(0); expect(p.stand.signal.length).toBeGreaterThan(0);
});

test('nothing is painted on a road under a bridge', () => {
  const under = row(1, 0, 3, 10, 1, 1, 2, [[-100, 0], [100, 0]]), over = row(2, 1, 2, 12, 0, 3, 4, [[0, -100], [0, 100]], { level: 1 }), w = web(under, over), s = shade(list(w).filter((p) => p.level === 1));
  expect(s.has(0, 0)).toBe(true); expect(s.has(20, 0)).toBe(false);
  const near = (bridges) => { const a = paint(web(under), 't', bridges).geometry.attributes.position.array; let n = 0; for (let i = 0; i < a.length; i += 18) if (Math.min(a[i], a[i + 3]) < 3 && Math.max(a[i], a[i + 3]) > -3) n++; return n; }; // strips over the middle
  expect(near(shade([]))).toBeGreaterThan(0); expect(near(s)).toBe(0);
});

test('two roads that cross never have green together, and the driver always has it', () => {
  const free = lights([]), far = { x: 9999, y: 0 };
  for (let t = 0; t < 64; t += 0.5) expect(free(10, 10, 0.2, t, far) && free(10, 10, 0.2 + Math.PI / 2, t, far)).toBe(false);
  const mine = lights([{ x: 0, y: 0, turn: 1.4 }]);
  for (let t = 0; t < 64; t += 3) { expect(mine(10, 5, 1.4, t, { x: 100, y: 0 })).toBe(true); expect(mine(10, 5, 1.4 + Math.PI / 2, t, { x: 100, y: 0 })).toBe(false); }
});

test('traffic keeps left, keeps its distance and waits at red', () => {
  const w = web(row(1, 1, 2, 7, 0, 1, 2, [[0, 0], [300, 0]]), row(2, 0, 3, 10, 1, 2, 3, [[300, 0], [300, 200]]), row(3, 0, 3, 10, 1, 4, 2, [[300, -200], [300, 0]]));
  let green = false; const t = traffic(w, { taken: new Set([2, 3]), go: () => green }); t.fill({ x: 150, y: 0 });
  const east = () => { const out = []; t.each((c, x, y, turn) => { if (Math.cos(turn) > 0.9) out.push([x, y, c.long]); else expect(y).toBeLessThan(0); }); return out.sort((a, b) => b[0] - a[0]); };
  for (let i = 0; i < 400; i++) t.move(0.1, i / 10, { x: 0, y: 0 });
  const waiting = east(), line = 300 - halt(list(w)[0], w.end(list(w)[0], 1));
  expect(waiting.length).toBeGreaterThan(3);
  expect(waiting.every(([x, y, l]) => y > 0 && x + l / 2 <= line + 0.01)).toBe(true);
  for (let i = 1; i < waiting.length; i++) expect(waiting[i - 1][0] - waiting[i - 1][2] / 2 - waiting[i][0] - waiting[i][2] / 2).toBeGreaterThan(1.5);
  green = true; for (let i = 0; i < 60; i++) t.move(0.1, 0, { x: 0, y: 0 });
  expect(east()[0][0]).toBeGreaterThan(line);
});

test('every vehicle that can be picked has a kind and a colour', () => {
  for (let r = 0; r < 1; r += 0.01) for (const large of [true, false]) expect(vehicle(r, r, large)).toMatchObject({ kind: expect.any(String), hue: expect.stringMatching(/^#/) });
});
