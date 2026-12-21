import {expect, test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {ASSUMED_THETA_S, HEADLINE, signedPercent, TEMPERATURE_SWEEP} from './lab-numbers.ts';

// tests/test_site_numbers.py re-runs the replay and pins these numbers; this reads that file, so the page cannot drift from it.
const python = readFileSync(resolve(import.meta.dir, '../../../tests/test_site_numbers.py'), 'utf8');

test('the six-temperature table is the one tests/test_site_numbers.py pins', () => {
  const block = python.match(/TEMPERATURE_SWEEP = \{([\s\S]*?)\n\}/)![1];
  const pinned = [...block.matchAll(/^\s*(\d+): \((-?[\d.]+), (\d+), (-?[\d.]+), (-?[\d.]+)\),?$/gm)].map(([, t, delay, wins, none, shift]) => ({theta: +t, delay: +delay, wins: +wins, none: +none, shift: +shift}));
  expect(pinned.length).toBe(6);
  expect(TEMPERATURE_SWEEP).toEqual(pinned);
  // the figures named in the brief
  expect(TEMPERATURE_SWEEP.map((r) => `${r.theta} s ${signedPercent(r.delay)}`)).toEqual(['5 s +5.22%', '10 s +2.76%', '30 s +0.18%', '60 s -0.05%', '120 s +0.06%', '300 s +0.16%']);
  expect(TEMPERATURE_SWEEP.find((r) => r.theta === ASSUMED_THETA_S)!.delay).toBe(HEADLINE.vsLogit.saving);
});

test('the headline figures are pinned by the same file', () => {
  expect(python).toMatch(/paired_saving\(delay, "fastest"\) == pytest\.approx\(9\.09/);
  expect(python).toMatch(/paired_saving\(delay, "logit"\) == pytest\.approx\(0\.18/);
  expect(python).toMatch(/wins\(delay\) == 35/);
  expect(python).toMatch(/paired_saving\(runs\[\("none", 36\)\], "logit"\) == pytest\.approx\(0\.84/);
  expect(python).toMatch(/paired_saving\(runs\[\("shift", 36\)\], "logit"\) == pytest\.approx\(1\.38/);
  expect(python).toMatch(/runs\[\("delay", 90\)\], "logit"\) == pytest\.approx\(6\.96/);
  expect(python).toMatch(/runs\[\("delay", 120\)\], "logit"\) == pytest\.approx\(8\.55/);
  expect(HEADLINE.vsFastest).toEqual({saving: 9.09, wins: 40});
  expect(HEADLINE.vsLogit).toEqual({saving: 0.18, wins: 35});
  expect(HEADLINE.noDelayVsLogit).toBe(0.84);
  expect(HEADLINE.shiftVsLogit).toBe(1.38);
  expect(HEADLINE.heavyVsLogit).toEqual({demand90: 6.96, demand120: 8.55});
});
