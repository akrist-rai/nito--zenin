import {expect, test} from 'bun:test';
import {filterRows, riskDirection} from './explorer.ts';
import type {Row} from './planner-types.ts';

const r = (id: string, extra: Partial<Row> = {}): Row => ({id: 'delhi:' + id, origin: id, destination: id + '2', line: [], profile: [], delay_s: 10, pattern: 'usual', ...extra});

test('the explorer filters by text and category and sorts by the right key', () => {
  const rows = [
    r('Market', {delay_s: 5, signal: [[1, 4]], event_probability: {slow: 0.2, fast: 0.1}}),
    r('Library', {delay_s: 50, pattern: 'unusually slow', event_probability: {slow: 0.7, fast: 0}, hotspot: {name: 'x', jam_share_pct: 3}, review: {signal: 2}}),
    r('Depot', {delay_s: 20, bump: [[2, 3]], review: {bump: 1, signal: 1}}),
  ];
  expect(filterRows(rows, 'all', '').map((x) => x.origin)).toEqual(['Library', 'Depot', 'Market']);
  expect(filterRows(rows, 'all', 'LIB').map((x) => x.origin)).toEqual(['Library']);
  expect(filterRows(rows, 'unusually slow', '').map((x) => x.origin)).toEqual(['Library']);
  expect(filterRows(rows, 'signal', '').map((x) => x.origin)).toEqual(['Market']);
  expect(filterRows(rows, 'police', '').map((x) => x.origin)).toEqual(['Library']);
  expect(filterRows(rows, 'slowRisk', '').map((x) => x.origin)).toEqual(['Library', 'Market']);
  expect(filterRows(rows, 'signalReview', '').map((x) => x.origin)).toEqual(['Depot', 'Library']);
  expect(filterRows(rows, 'bumpReview', '').map((x) => x.origin)).toEqual(['Depot']);
  expect(riskDirection('slowRisk')).toBe('slow');
  expect(riskDirection('fastRisk')).toBe('fast');
  expect(riskDirection('all')).toBeNull();
});
