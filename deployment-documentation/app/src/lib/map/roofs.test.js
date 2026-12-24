import { expect, test } from 'bun:test';
import { box, crown, peak, rise, shaped } from './roofs.js';

const RING = [[0, 0], [20, 0], [20, 10], [0, 10]], ELL = [[0, 0], [20, 0], [20, 6], [8, 6], [8, 14], [0, 14]], ROUND = Array.from({ length: 16 }, (_, i) => [Math.cos((i * Math.PI) / 8) * 5, Math.sin((i * Math.PI) / 8) * 5]);
const SHAPES = ['dome', 'onion', 'round', 'gabled', 'hipped', 'half_hipped', 'pyramidal', 'cone', 'skillion', 'gambrel', 'mansard', 'saltbox', 'sawtooth'];
const build = (b, ring, z = 6, up = 4) => { const out = []; crown(b, ring, z, up, (p, wall) => out.push({ p, wall })); return out; };
const normal = ([a, b, c]) => { const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]); return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; };

test('every shape covers its building, ends at its height and looks up', () => {
  for (const roof of SHAPES) for (const ring of [RING, ELL, ROUND]) {
    const faces = build({ roof }, ring), z = faces.flatMap((f) => f.p.map((p) => p[2])); expect(shaped(roof)).toBe(true);
    expect(faces.flatMap((f) => f.p.flat()).every(Number.isFinite)).toBe(true); expect(Math.min(...z)).toBeGreaterThanOrEqual(6 - 1e-6); expect(Math.max(...z)).toBeCloseTo(10, 5);
    // seen from above the pieces are as large as the outline
    const area = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2, whole = area(ring), seen = faces.filter((f) => !f.wall).reduce((s, f) => s + Math.max(0, area(f.p)), 0);
    if (roof !== 'onion') expect(Math.abs(seen / whole - 1)).toBeLessThan(ring === ELL ? 0.08 : 0.005); // one that narrows to a point laps over itself a little in a corner
    if (roof !== 'onion' && ring !== ELL) for (const f of faces.filter((f) => !f.wall)) expect(normal(f.p)[2]).toBeGreaterThanOrEqual(-1e-6);
  }
  expect(shaped('flat')).toBe(false); expect(shaped(undefined)).toBe(false);
});
test('a ridge runs along the building, or across it when that was mapped', () => {
  const ridge = (b) => { const top = build({ roof: 'gabled', ...b }, RING).flatMap((f) => f.p).filter((p) => p[2] > 9.99), xs = top.map((p) => p[0]); return Math.max(...xs) - Math.min(...xs); };
  expect(ridge({})).toBeCloseTo(20); expect(ridge({ across: true })).toBeCloseTo(0);
});
test('a sloping roof falls towards where it was mapped to', () => {
  const low = build({ roof: 'skillion', lie: 90 }, RING).filter((f) => !f.wall).flatMap((f) => f.p).filter((p) => p[2] < 6.01); // east
  expect(low.length).toBeGreaterThan(0); for (const p of low) expect(p[0]).toBeCloseTo(20);
});
test('a mapped roof height is kept, and one that is made up leaves room for walls', () => {
  expect(rise({ roof: 'onion', rise: 9 }, box(RING), 12)).toBe(9); expect(rise({ roof: 'onion', rise: 9 }, box(RING), 7)).toBe(7);
  for (const roof of SHAPES) { const up = rise({ roof }, box(RING), 10); expect(up).toBeGreaterThan(0.5); expect(up).toBeLessThan(8); }
});
test('a dome that was mapped as a slab stands on it, and one with a height fills it', () => {
  const slab = { roof: 'dome', base: 20, height: 20.25 }, whole = { roof: 'dome', base: 20, height: 23 }, f = box(ROUND); expect(f.wide).toBeCloseTo(5, 0);
  expect(peak(slab, f)).toBeCloseTo(20 + f.wide); expect(rise(slab, f, peak(slab, f) - 20)).toBeCloseTo(f.wide);
  expect(peak(whole, f)).toBe(23); expect(rise(whole, f, 3)).toBeCloseTo(3);
  expect(peak({ roof: 'dome', height: 4 }, f)).toBe(4); expect(peak({ roof: 'gabled', base: 20, height: 20.2 }, f)).toBe(20.2); expect(peak(slab, null)).toBe(20.25);
});
test('the box lies along the building, however it is turned', () => {
  const t = 0.4, turned = RING.map(([x, y]) => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)]), b = box(turned);
  expect(b.long).toBeCloseTo(10); expect(b.wide).toBeCloseTo(5); expect(Math.abs(b.u[0] * Math.cos(t) + b.u[1] * Math.sin(t))).toBeCloseTo(1);
});
