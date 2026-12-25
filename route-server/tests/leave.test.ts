import { expect, test } from 'bun:test';
import { believed, known, latest, next, slackOf, suggest, times } from '../lib/leave.ts';
import { spot } from '../lib/graph.ts';
import { street, town } from './town.ts';

const EVENING = Date.UTC(2026, 11, 23, 12, 40) / 1000, MIN = 60; // 18:10 in India
const day = (...minutes: number[]) => minutes.map((m, i) => ({ at: EVENING + i * 15 * MIN, cost: m * MIN }));
const nobody = () => 0;

test('the times are now, then on the clock, for four hours, and never in the hours without buses', () => {
  const t = times(EVENING, 900);
  expect(t[0]).toBe(EVENING); expect(t.slice(1).every((x) => x % 900 === 0)).toBe(true);
  expect(t.at(-1)! - EVENING).toBeLessThanOrEqual(4 * 3600); expect(t[1] - EVENING).toBeGreaterThan(400);
  const late = Date.UTC(2026, 11, 23, 17, 0) / 1000; // 22:30
  expect(times(late, 900).every(known)).toBe(true); expect(times(late, 900).length).toBe(6);
});

test('nobody is told to wait for a gain too small to trust', () => {
  expect(suggest(day(40, 38, 36, 36), nobody)).toBeNull();
  expect(suggest(day(40), nobody)).toBeNull();
  expect(suggest([], nobody)).toBeNull();
});

test('waiting has a price: four hours are not worth six minutes, and of two good times the earlier wins', () => {
  const s = [{ at: EVENING, cost: 40 * MIN }, { at: EVENING + 4 * 3600, cost: 34 * MIN }];
  expect(suggest(s, nobody)).toBeNull();
  expect(suggest([s[0], { ...s[1], at: EVENING + 1800 }], nobody)!.at).toBe(EVENING + 1800);
  expect(suggest([s[0], { at: EVENING + 1800, cost: 30 * MIN }, { at: EVENING + 3 * 3600, cost: 29 * MIN }], nobody)!.at).toBe(EVENING + 1800);
});

test('a later time is believed only in part', () => {
  const [a, b] = day(50, 40);
  expect(believed(a, b) / MIN).toBeCloseTo(43); expect(believed(a, a)).toBe(a.cost);
});

test('good times are shared out, so the suggestion is not the next rush', () => {
  const s = day(60, 58, 40, 39, 39, 38), given = new Map<number, number>();
  for (let n = 0; n < 90; n++) { const p = suggest(s, (at) => given.get(at) ?? 0)!; given.set(p.at, (given.get(p.at) ?? 0) + 1); }
  expect(given.size).toBeGreaterThan(1); expect(given.has(s[1].at)).toBe(false);
  expect(Math.max(...given.values()) - Math.min(...given.values())).toBeLessThanOrEqual(1);
});

test('a time of the day is the next one on the clock in India', () => {
  expect(next('18:30', EVENING)! - EVENING).toBe(20 * MIN);
  expect(next('18:00', EVENING)! - EVENING).toBe(24 * 3600 - 10 * MIN);
  for (const bad of ['25:00', '9:30', 'soon', 930, null]) expect(next(bad, EVENING)).toBeNull();
});

test('the latest time to leave is early enough with the margin, and five minutes later is not', () => {
  const g = town([[77.6, 12.97], [77.7, 12.97]], [{ from: 0, to: 1, metres: 10800, free: 36 }]), e = street(g, 0, 1), by = EVENING + 7200;
  const rush = (_: number, at: number) => (at > by - 3600 ? 2400 : 1800), s = latest(g, rush, spot(g, e, 0), spot(g, e, 1), by, 1.2, 0)!;
  expect(s.at + s.cost * 1.2).toBeLessThanOrEqual(by); expect(s.at % 300).toBe(0);
  expect(s.at + 300 + rush(e, s.at + 300) * 1.2).toBeGreaterThan(by);
  expect(slackOf('bengaluru')).toBeLessThan(slackOf('a town nobody measured'));
});
