import {expect, test} from 'bun:test';
import {browserReplay, replaySettings} from './replay.ts';
import {saving} from './savings.ts';

const POLICIES = ['fastest', 'logit', 'split', 'periodic', 'coordinated'];

test('replay settings: defaults, bounds and unknown values', () => {
  expect(replaySettings('')).toEqual({event: 'delay', demand: 36, seed: 7, step: 13});
  expect(replaySettings('?event=none&demand=120&seed=9999&step=0')).toEqual({event: 'none', demand: 120, seed: 9999, step: 0});
  expect(replaySettings('?demand=abc&seed=1e3&step=36&event=')).toEqual(replaySettings(''));
});

test('the in-browser replay has the same shape as the service replay and is flagged approximate', () => {
  const r = browserReplay(7, 36, 'delay');
  expect(r.scope).toBe('synthetic');
  expect(r.approximate).toBe(true);
  expect(r.windows.length).toBe(36);
  expect(Object.keys(r.policies)).toEqual(POLICIES);
  for (const w of r.windows) {
    expect(Object.keys(w).sort()).toEqual(['alert', 'background', 'elapsed_s', 'event', 'incident_s', 'predicted_s', 'reference', 'share', 'wait_s'].sort());
  }
  expect(r.windows[0].elapsed_s).toBe(30);
  expect(r.windows[35].elapsed_s).toBe(1080);
  // the disruption is injected for windows 12 to 23 only, and only in the delay scenario
  expect(r.windows.filter((w) => w.incident_s === 90).map((w) => w.elapsed_s / 30 - 1)).toEqual(Array.from({length: 12}, (_, i) => 12 + i));
  expect(browserReplay(7, 36, 'shift').windows.every((w) => w.incident_s === 0)).toBe(true);
  expect(browserReplay(7, 36, 'none').windows.every((w) => !w.event)).toBe(true);
  expect(r.capacity).toEqual({A: 36, B: 34, C: 37, D: 32, E: 30, J: 48});
  expect(r.model.replay_mae_s).toBeGreaterThanOrEqual(0);
  expect(r.model.typical_mae_s).toBeGreaterThanOrEqual(0);
});

test('every policy places every participating trip, every window', () => {
  for (const demand of [0, 1, 36, 120]) {
    const r = browserReplay(3, demand, 'delay');
    for (const p of POLICIES) {
      const {history} = r.policies[p];
      expect(history.length).toBe(36);
      for (const h of history) {
        // two groups: demand - floor(demand/3) choose among A, B, C; floor(demand/3) among D, E
        const placed = Object.values(h.counts).reduce((a, b) => a + b, 0);
        expect(placed, `${p} demand ${demand}`).toBe(demand);
        expect(Math.max(...Object.values(h.usage))).toBeGreaterThanOrEqual(0);
      }
    }
  }
});

test('fastest sends each group down one route; coordination and softmax riders spread out', () => {
  const r = browserReplay(7, 36, 'none');
  const used = (h: {counts: Record<string, number>}) => Object.values(h.counts).filter((n) => n > 0).length;
  for (const h of r.policies.fastest.history) expect(used(h)).toBeLessThanOrEqual(2);
  expect(r.policies.coordinated.history.some((h) => used(h) >= 3)).toBe(true);
  expect(r.policies.logit.history.some((h) => used(h) >= 4)).toBe(true);
});

test('the same seed gives the same replay; another seed gives another', () => {
  const a = browserReplay(11, 36, 'delay');
  expect(browserReplay(11, 36, 'delay')).toEqual(a);
  expect(browserReplay(12, 36, 'delay').policies.fastest.minutes).not.toBe(a.policies.fastest.minutes);
});

test('averaged over seeds, coordination uses less travel time than everyone-takes-the-fastest-route', () => {
  const runs = Array.from({length: 20}, (_, i) => browserReplay(100 + i, 36, 'delay'));
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const vsFastest = mean(runs.map((r) => saving(r.policies, 'fastest')!));
  expect(vsFastest).toBeGreaterThan(3);
  // against softmax riders the gap is small, in either direction, as the service figures also say
  expect(Math.abs(mean(runs.map((r) => saving(r.policies, 'logit')!)))).toBeLessThan(5);
});

test('invalid settings are refused', () => {
  expect(() => browserReplay(1, 121, 'delay')).toThrow(/Invalid replay/);
  expect(() => browserReplay(1, -1, 'delay')).toThrow(/Invalid replay/);
  // @ts-expect-error not an event
  expect(() => browserReplay(1, 36, 'bogus')).toThrow(/Invalid replay/);
});
