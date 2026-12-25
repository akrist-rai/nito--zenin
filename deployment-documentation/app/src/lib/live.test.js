import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { Link } from './allocation.js';
import { LIVE } from './live.js';

test('the price of a trip is the one the code charges', () => {
  const road = new Link(600, 10_000, 12_000); // a big road, so that one trip is as good as a slope
  const { own, all } = LIVE.price({ full: 120 });
  expect(road.time(0) / 60).toBeCloseTo(+own, 1);
  expect(road.marginal(0) / 60).toBeCloseTo(+all, 1);
});
test('two roads: sharing out beats each for itself', () => {
  expect(+LIVE.split({ a: 49 }).total).toBeLessThan(+LIVE.split({ a: 58 }).total);
  expect(Math.abs(LIVE.split({ a: 58 }).fast - LIVE.split({ a: 58 }).slow)).toBeLessThan(0.3);
});
test('a small promise is not worth waiting for', () => {
  expect(LIVE.leave({ said: 4, wait: 15 }).answer).toBe('go now');
  expect(LIVE.leave({ said: 12, wait: 90 }).answer).toBe('wait');
});
test('every formula on a page has its sum, and gives every answer the page asks for', () => {
  const dir = import.meta.dirname + '/content/'; let seen = 0;
  for (const f of readdirSync(dir)) for (const [, name, inside] of readFileSync(dir + f, 'utf8').matchAll(/data-live="(\w+)">([\s\S]*?<div class="outs">.*?<\/div><\/div>)/g)) {
    const given = Object.fromEntries([...inside.matchAll(/name="(\w+)"[^>]*value="([\d.]+)"/g)].map(([, k, v]) => [k, +v]));
    const found = LIVE[name](given); seen++;
    for (const [, k] of inside.matchAll(/data-out="(\w+)"/g)) expect(found[k], `${name}.${k}`).not.toMatch(/NaN|undefined/);
  }
  expect(seen).toBe(6);
});
