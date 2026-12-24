import { expect, test } from 'bun:test';
import { allocate, Link } from '../../deployment-documentation/app/src/lib/allocation.js';
import { spot, type Graph } from '../lib/graph.ts';
import { quickest, drive, type Cost } from '../lib/search.ts';
import { Ledger, crowd, enters, pick, ROOM } from '../lib/share.ts';
import { street, town } from './town.ts';

// three ways from 0 to 1: straight, 10% longer over 2, and 60% longer over 3
const g: Graph = town([[77.6, 12.97], [77.61, 12.97], [77.605, 12.975], [77.605, 12.965], [77.595, 12.97], [77.615, 12.97]], [
  { from: 4, to: 0, metres: 300 }, { from: 1, to: 5, metres: 300 },
  { from: 0, to: 1, metres: 1000, name: 'Straight Road' },
  { from: 0, to: 2, metres: 550, name: 'Upper Road' }, { from: 2, to: 1, metres: 550, name: 'Upper Road' },
  { from: 0, to: 3, metres: 800, name: 'Lower Road' }, { from: 3, to: 1, metres: 800, name: 'Lower Road' }
]);
const cost: Cost = (e) => g.metres[e] / 10, NOW = 1_800_000_000, FLOOR = 0.1;
const start = spot(g, street(g, 4, 0), 0.5), end = spot(g, street(g, 1, 5), 0.5), middle = street(g, 0, 1), upper = street(g, 0, 2), lower = street(g, 0, 3);
const ask = (l: Ledger, who: 'cab' | 'ambulance' = 'cab', now = NOW, trip?: string) => pick(g, cost, l, { start, end, at: now, who, trip, floor: FLOOR })!;
const go = (l: Ledger, who: 'cab' | 'ambulance' = 'cab', now = NOW) => { const { way } = ask(l, who, now); return { way, trip: l.start(g, way, enters(g, cost, way, now), who) }; };

test('one trip alone gets the quickest way', () => {
  const { way, best } = ask(new Ledger());
  expect(way.edges).toContain(middle);
  expect(way).toBe(best);
});

test('when a road fills up the next one goes round, at most 20% slower', () => {
  const l = new Ledger(), took = Array.from({ length: 60 }, () => go(l).way);
  expect(took.some((w) => w.edges.includes(upper))).toBe(true);
  expect(took.some((w) => w.edges.includes(lower))).toBe(false); // 160 seconds instead of 100
  for (const w of took) expect(w.cost).toBeLessThanOrEqual(quickest(g, cost, start, end, NOW)!.cost * 1.2);
  const first = took.findIndex((w) => w.edges.includes(upper));
  expect(first).toBeLessThanOrEqual(ROOM.residential + 1);
});

test('an ambulance always gets the quickest way', () => {
  const l = new Ledger();
  for (let i = 0; i < 60; i++) go(l);
  expect(ask(l, 'ambulance').way.edges).toContain(middle);
});

test('a road is kept clear from 3 minutes before to 3 minutes after the ambulance', () => {
  const l = new Ledger();
  go(l, 'ambulance'); // enters the straight road at 15 s and leaves it at 115 s
  const uses = (now: number) => ask(l, 'cab', now).way.edges.includes(middle);
  expect(uses(NOW)).toBe(false);
  expect(ask(l, 'cab', NOW).cleared).toBe(true);
  expect(uses(NOW + 115 + 160)).toBe(false);
  expect(uses(NOW + 115 + 200)).toBe(true);
  expect(uses(NOW - 400)).toBe(true); // through before it is needed
  expect(uses(NOW - 200)).toBe(false);
});

test('the other direction of a two-way road is kept clear too', () => {
  const l = new Ledger();
  go(l, 'ambulance');
  const back = pick(g, cost, l, { start: end, end: start, at: NOW, who: 'cab', floor: FLOOR })!;
  expect(back.way.edges).not.toContain(street(g, 1, 0));
});

test('a kept road is still used when there is no other', () => {
  const l = new Ledger();
  go(l, 'ambulance');
  const only = street(g, 4, 0), { way } = pick(g, cost, l, { start: spot(g, only, 0.5), end: spot(g, only, 1), at: NOW, who: 'cab', floor: FLOOR })!;
  expect(way.edges).toEqual([only]);
  expect(way.cost).toBeCloseTo(15); // the time is the real one, without the push away from the road
});

test('asking again does not count the own trip', () => {
  const l = new Ledger(), trips = Array.from({ length: 6 }, () => go(l));
  const mine = trips.find((t) => t.way.edges.includes(middle))!, edge = middle, at = NOW + 15;
  expect(l.count(edge, at, mine.trip)).toBe(l.count(edge, at) - 1);
});

test('trips are forgotten when they stop and when they are over', () => {
  const l = new Ledger(), { trip } = go(l, 'ambulance');
  expect(l.count(middle, NOW + 15)).toBe(1);
  l.stop(trip);
  expect(l.count(middle, NOW + 15)).toBe(0);
  expect(ask(l).way.edges).toContain(middle);
  go(l, 'ambulance');
  l.forget(NOW + 3600);
  expect(l.size).toBe(0);
  expect(l.count(middle, NOW + 15)).toBe(0);
});

test('entering times follow the clock', () => {
  const { way } = ask(new Ledger()), at = enters(g, cost, way, NOW);
  expect(at[0]).toBe(NOW);
  expect(at[1]).toBeCloseTo(NOW + 15);
  expect(at.at(-1)).toBeCloseTo(NOW + drive(g, cost, way, NOW));
});

test('the rule gives the same answers as controllers/coordination.py', async () => {
  const examples = await Bun.file(`${import.meta.dir}/examples.json`).json();
  expect(examples).toHaveLength(50);
  for (const { links, batches, counts, overflow } of examples) {
    const road = Object.fromEntries(Object.entries(links as Record<string, [number, number, number]>).map(([k, v]) => [k, new Link(...v)]));
    expect(allocate(road, batches)).toMatchObject({ counts, overflow });
  }
});

test('a hundred trips that leave together are shared out, and nobody is sent far round', () => {
  const ways = [[middle], [upper, street(g, 2, 1)], [lower, street(g, 3, 1)]].map((edges, n) => ({ edges, minutes: [10, 11, 60][n] }));
  const cars = crowd(g, ways);
  expect(cars.reduce((a, b) => a + b)).toBe(100);
  expect(cars[0]).toBeGreaterThan(20); expect(cars[1]).toBeGreaterThan(20); expect(cars[2]).toBeLessThan(cars[1]);
  expect(crowd(g, ways.slice(0, 1))).toEqual([100]);
});
