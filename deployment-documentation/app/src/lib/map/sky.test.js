import { expect, test } from 'bun:test';
import { dark, sun } from './sky.js';

const delhi = [77.209, 28.6139], chennai = [80.2707, 13.0627], ist = (day, time) => Date.parse(`${day}T${time}:00+05:30`);

test('where the sun stands', () => {
  // at noon it is 90 degrees minus the latitude, less the tilt of the earth in December
  expect(sun(ist('2026-12-21', '12:19'), delhi)).toBeCloseTo(90 - 28.61 - 23.44, 0);
  expect(sun(ist('2026-06-21', '12:23'), delhi)).toBeCloseTo(90 - 28.61 + 23.44, 0);
});
test('sunrise and sunset in Delhi on 24 December are at about 7:11 and 17:31', () => {
  expect(sun(ist('2026-12-24', '07:11'), delhi)).toBeCloseTo(-0.8, 0);
  expect(sun(ist('2026-12-24', '17:31'), delhi)).toBeCloseTo(-0.8, 0);
});
test('when the lamps are on', () => {
  expect([dark(ist('2026-12-24', '12:00'), chennai), dark(ist('2026-12-24', '17:30'), chennai), dark(ist('2026-12-24', '18:30'), chennai), dark(ist('2026-12-24', '03:00'), chennai)]).toEqual([false, false, true, true]);
});
