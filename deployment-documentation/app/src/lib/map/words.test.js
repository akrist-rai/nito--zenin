import { expect, test } from 'bun:test';
import { long, riding, say, stands } from './words.js';

const at = Date.UTC(2026, 11, 23, 15, 46) / 1000, a = { minutes: 23, km: 9.2, quickest: { minutes: 21, km: 9.7 }, shortest: { minutes: 25, km: 9 }, cleared: false, avoided: ['Cubbon Road'] };

test('distances', () => { expect([long(4), long(214), long(999), long(2230)]).toEqual(['10 m', '210 m', '1.0 km', '2.2 km']); });
test('what the times stand on', () => {
  expect(stands({ at, mode: 'forecast' })).toEqual(['forecast', 'from readings of 21:16.']);
  expect(stands({ at, mode: 'typical' })[0]).toBe('typical speeds');
  expect(stands({ at, mode: 'typical' })[1]).toContain('21:16');
  expect(stands({ at: null, mode: 'assumed' })[0]).toBe('assumed speeds');
});
test('why this way', () => {
  expect(say(a, 'cab')).toBe('9.2 km. 2 min slower than the quickest way, so cubbon road does not take every trip.');
  expect(say({ ...a, cleared: true }, 'cab')).toBe('9.2 km. 2 min slower than the quickest way, which is kept clear for an ambulance.');
  expect(say({ ...a, minutes: 21, avoided: [] }, 'cab')).toBe('9.2 km. the quickest way right now.');
  expect(say(a, 'fire')).toBe('9.2 km. every way weighed by the time each road will take. the shortest is 9 km and 2 min slower.');
  expect(say({ ...a, km: 9 }, 'ambulance')).toBe('9 km. every way weighed by the time each road will take. it is also the shortest.');
});

test('nobody is told that a road is kept clear when it is not', () => {
  expect(riding({ keeps: true, steady: false }, 'fire')[0]).toBe('road kept clear');
  expect(riding({ keeps: false, steady: true }, 'ambulance').join(' ')).toContain('only kept clear for a crew with a code');
  expect(riding({ keeps: false, steady: true }, 'cab')[1]).toBe('drawn at one steady speed.');
  expect(riding({ keeps: false, steady: false }, 'cab')[1]).toContain('every 2 minutes');
});
