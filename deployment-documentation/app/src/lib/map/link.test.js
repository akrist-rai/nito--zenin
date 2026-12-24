import { expect, test } from 'bun:test';
import { read, write } from './link.js';

const cities = { delhi: { at: [77.209, 28.6139] } }, drivers = ['ambulance', 'everyone'];
const trip = { city: 'delhi', who: 'ambulance', from: { name: 'Red Fort, Lal Qila', kind: 'landmark', lon: 77.2410123, lat: 28.6562 }, to: { name: 'AIIMS & Co #1', kind: 'hospital', lon: 77.21, lat: 28.5672 } };

test('a trip comes back from its link', () => {
  const back = read(write(trip), cities, drivers);
  expect(back).toEqual({ city: 'delhi', who: 'ambulance', from: { name: 'Red Fort, Lal Qila', kind: 'place', lon: 77.24101, lat: 28.6562 }, to: { name: 'AIIMS & Co #1', kind: 'place', lon: 77.21, lat: 28.5672 } });
});
test('the code of a crew never gets into a link', () => {
  expect(write({ ...trip, crew: 'secret-code' })).not.toContain('secret');
});
test('nonsense is not followed', () => {
  expect(read('', cities, drivers)).toBeNull();
  expect(read('#crew=abc', cities, drivers)).toBeNull();
  expect(read('#city=toString', cities, drivers)).toBeNull();
  const odd = read('#city=delhi&who=pirate&from=1,2,far%20away&to=x', cities, drivers);
  expect(odd).toEqual({ city: 'delhi', who: 'everyone', from: null, to: null });
  expect(read(`#city=delhi&to=77.2,28.6,${'x'.repeat(500)}`, cities, drivers).to.name.length).toBe(70);
});
