import { expect, test } from 'bun:test';
import { mode, readFlow, seconds } from '../lib/flow.ts';
import { quickest } from '../lib/search.ts';
import { spot } from '../lib/graph.ts';
import { street, town } from './town.ts';

const READ = Date.UTC(2026, 11, 23, 15, 0) / 1000; // 8:30 in the evening in India
const g = town([[77.6, 12.97], [77.61, 12.97], [77.605, 12.98]], [{ from: 0, to: 1, metres: 1000, free: 36 }, { from: 0, to: 2, metres: 700, free: 36 }, { from: 2, to: 1, metres: 700, free: 36 }]);
const [straight, up] = [street(g, 0, 1), street(g, 0, 2)]; // 100 s and 70 s when empty

/** A flow file in which the straight street is slow and the others are free. */
function file({ streets = 'town', now = 0.5, next = 0.25, hours = Array(24).fill(0.8) as number[], rows = g.header.edges, version = 1 } = {}) {
  const row = new Uint32Array(rows).fill(0), table = Uint8Array.from([...Array(26).fill(200), now * 200, next * 200, ...hours.map((h) => h * 200)]);
  row[straight] = 1;
  const text = JSON.stringify({ version, city: 'town', streets, readings: READ, forecast: true, rows: 2, arrays: [['row', 'uint32', rows], ['table', 'uint8', 52]] });
  const head = new TextEncoder().encode(text.padEnd(Math.ceil(text.length / 4) * 4));
  const out = new Uint8Array(4 + head.length + row.byteLength + table.length);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4); out.set(new Uint8Array(row.buffer), 4 + head.length); out.set(table, 4 + head.length + row.byteLength);
  return out.buffer;
}
const MINUTE = 60, HOUR = 3600;

test('now, on the way to the next hour, and after it', () => {
  const cost = seconds(g, readFlow(file(), g), READ);
  expect(cost(straight, READ)).toBeCloseTo(200);
  expect(cost(straight, READ + HOUR / 2)).toBeCloseTo(100 / 0.375);
  expect(cost(straight, READ + HOUR + 1)).toBeCloseTo(125);
  expect(cost(up, READ)).toBeCloseTo(70);
});

test('the usual speed is the one of that hour in India', () => {
  const hours = Array(24).fill(1); hours[22] = 0.5; // 22:00 to 23:00
  const cost = seconds(g, readFlow(file({ hours }), g), READ);
  expect(cost(straight, READ + 89 * MINUTE)).toBeCloseTo(100); // 21:59
  expect(cost(straight, READ + 91 * MINUTE)).toBeCloseTo(200); // 22:01
  expect(cost(straight, READ + 26 * HOUR)).toBeCloseTo(200); // 22:30 the next day
});

test('readings older than 90 minutes are not used', () => {
  const flow = readFlow(file(), g);
  expect(mode(flow, READ + 90 * MINUTE)).toBe('forecast');
  expect(mode(flow, READ + 91 * MINUTE)).toBe('typical');
  expect(seconds(g, flow, READ + 91 * MINUTE)(straight, READ + 91 * MINUTE)).toBeCloseTo(125);
});

test('without a flow file the speeds are assumed', () => {
  expect(mode(null, READ)).toBe('assumed');
  expect(seconds(g, null, READ)(straight, READ)).toBeCloseTo(100);
});

test('a file for other streets is refused', () => {
  expect(readFlow(file({ streets: 'older' }), g)).toBeNull();
  expect(readFlow(file({ rows: 3 }), g)).toBeNull();
  expect(readFlow(file({ version: 2 }), g)).toBeNull();
});

test('the quickest way goes around a street that will be slow', () => {
  const go = (now: number) => quickest(g, seconds(g, readFlow(file({ now, next: now }), g), READ), spot(g, up, 0), spot(g, street(g, 1, 2), 0), READ)!;
  expect(go(0.9).edges).toContain(straight);
  expect(go(0.5).edges).not.toContain(straight);
});
