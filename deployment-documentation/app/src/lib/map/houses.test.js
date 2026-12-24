import { expect, test } from 'bun:test';
import { inside, library, mason, open, plan, raise, together, unpack } from './houses.js';
import { SHADE } from './print.js';

const D = 1 / 111195, ring = (w, h, x = 0, y = 0) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => [77.6 + a * D, b * D]);
const metres = ([lon, lat]) => [(lon - 77.6) / D, lat / D], house = (more = {}) => ({ rings: [ring(12, 9)], height: 9.4, kind: 'home', shops: 0, signs: [], ...more });
const KINDS = ['home', 'flats', 'shop', 'mall', 'office', 'hotel', 'hospital', 'school', 'temple', 'mosque', 'church', 'station', 'shed', 'roof', 'public'];

/** A file as india/buildings.py writes it. */
function file(head, arrays) {
  const text = new TextEncoder().encode(JSON.stringify({ ...head, arrays: arrays.map(([n, a]) => [n, a.constructor.name.replace('Array', '').toLowerCase(), a.length]) })), size = Math.ceil(text.length / 4) * 4;
  const out = new Uint8Array(4 + size + arrays.reduce((s, [, a]) => s + a.byteLength, 0)).fill(32); new DataView(out.buffer).setUint32(0, size, true); out.set(text, 4);
  let at = 4 + size; for (const [, a] of arrays) { out.set(new Uint8Array(a.buffer), at); at += a.byteLength; }
  return out.buffer;
}

test('a file gives the buildings back', () => {
  const [a, b] = unpack(file({ count: 2, kinds: KINDS, signs: { 1: ['cafe one'] }, paint: { 0: '#FFC0CB' }, roof: {} }, [
    ['first', new Uint32Array([0, 1, 2])], ['corner', new Uint32Array([0, 3, 6])], ['xy', new Int32Array([77600000, 0, 77600100, 0, 77600100, 100, 77600000, 0, 77600200, 0, 77600200, 200])],
    ['height', new Uint32Array([94, 300])], ['kind', new Uint8Array([0, 1])], ['shops', new Uint8Array([0, 2])]]));
  expect(a).toEqual({ rings: [[[77.6, 0], [77.6001, 0], [77.6001, 0.0001]]], height: 9.4, kind: 'home', shops: 0, signs: [], paint: '#FFC0CB', roof: undefined });
  expect([b.height, b.kind, b.shops, b.signs]).toEqual([30, 'flats', 2, ['cafe one']]);
});

test('a building looks the same every time it is met, and keeps the colour that was mapped', () => {
  expect(plan(house(), metres)).toEqual(plan(house(), metres));
  expect(plan(house({ paint: '#ffc0cb' }), metres).paint).toBe('#ffc0cb');
  expect(plan(house({ paint: 'url(x)' }), metres).paint).toMatch(/^#/);
});

test('outside is outside, whichever way the outline was drawn', () => {
  const turned = house(); turned.rings[0].reverse();
  for (const b of [house(), turned]) {
    const it = mason(); raise(it, plan(b, metres)); const { position, normal } = it.done().wall.attributes;
    for (let i = 0; i < position.count; i += 6) if (Math.abs(normal.getZ(i)) < 0.5) {
      const x = (position.getX(i) + position.getX(i + 1)) / 2 + normal.getX(i), y = (position.getY(i) + position.getY(i + 1)) / 2 + normal.getY(i);
      expect(inside([x, y], [[0, 0], [12, 0], [12, 9], [0, 9]])).toBe(false);
    }
  }
});

test('every kind can be built, near and far, small and large, without a broken corner', () => {
  for (const kind of KINDS) for (const near of [false, true]) for (const [w, h, height] of [[4, 3, 2.8], [12, 9, 9], [60, 40, 24], [30, 25, 120]]) {
    const b = plan(house({ kind, rings: [ring(w, h)], height, shops: 1, signs: ['one'] }), metres), it = mason(); raise(it, b, { near, faces: [2, 1, 0, -1] });
    const { wall, edge } = it.done(); expect(wall.attributes.position.count).toBeGreaterThan(20);
    for (const g of [wall, edge]) for (const a of Object.values(g.attributes)) expect(a.array.every(Number.isFinite)).toBe(true);
  }
});

test('a building is as high as it was measured', () => {
  for (const near of [false, true]) { const it = mason(); raise(it, plan(house({ height: 21.7, kind: 'office' }), metres), { near }); const z = it.done().wall.attributes.position.array.filter((_, i) => i % 3 === 2); expect(Math.max(...z)).toBeGreaterThanOrEqual(21.69); expect(Math.max(...z)).toBeLessThan(near ? 26 : 21.8); }
});

test('signs hang on the side of the street, never on the wall of a neighbour', () => {
  const b = plan(house({ kind: 'shop', shops: 1, signs: ['cafe one'] }), metres);
  expect(raise(mason(), b, { near: true, faces: [1, 0, -1, 0] }).length).toBe(1);
  expect(raise(mason(), b, { near: true, faces: [0, 0, -1, 0] }).length).toBe(0);
});

test('a tile is asked for once, and again after a failure', async () => {
  let n = 0, works = false; const l = library('x', async () => { n++; if (!works) throw new Error('off'); return { ok: false }; });
  expect(await l.tile('1-1')).toEqual([]); works = true; await l.tile('1-1'); await l.tile('1-1'); expect(n).toBe(2);
  expect(l.around(77.6, 12.93, 0)).toHaveLength(1);
});

test('a piece of the city knows how far it reaches, with its shadow', () => {
  const it = mason(), b = plan(house({ height: 40 }), metres); raise(it, b, {}); const { wall, edge } = it.done();
  for (const g of [wall, edge]) {
    const { center: c, radius } = g.boundingSphere, p = g.attributes.position; let worst = -Infinity;
    for (let i = 0; i < p.count; i++) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]; worst = Math.max(worst, Math.hypot(x - c.x, y - c.y, z - c.z), Math.hypot(x + SHADE[0] * z - c.x, y + SHADE[1] * z - c.y, 0.2 - c.z)); }
    expect(worst).toBeLessThanOrEqual(radius + 0.01); expect(radius).toBeLessThan(60);
  }
});

test('neighbours are drawn together, and nobody is lost', () => {
  const all = Array.from({ length: 900 }, (_, i) => ({ id: i, rings: [ring(10, 10, (i * 389) % 1200, (i * 701) % 1200)] })), sorted = together(all);
  const wide = (list) => { let sum = 0; for (let i = 0; i < list.length; i += 100) { const p = list.slice(i, i + 100).map((b) => metres(b.rings[0][0])), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); sum += Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)); } return sum; };
  expect(sorted.map((b) => b.id).sort((a, b) => a - b)).toEqual(all.map((b) => b.id)); expect(wide(sorted)).toBeLessThan(wide(all) * 0.6);
});

test('a packed file and a plain one are read the same', async () => {
  const plain = new TextEncoder().encode('the houses of one tile');
  for (const f of [plain, Bun.gzipSync(plain)]) expect(new TextDecoder().decode(await open(Uint8Array.from(f).buffer))).toBe('the houses of one tile');
  expect((await open(new ArrayBuffer(0))).byteLength).toBe(0);
});
