import { expect, test } from 'bun:test';
import { around } from './houses.js';
import { outlines, plain } from './towers.js';

const box = (lon, lat, s = 0.0001) => [[lon, lat], [lon + s, lat], [lon + s, lat + s], [lon, lat + s], [lon, lat]];
const at = [77.2195, 28.6328], [here] = around(14, ...at, 0);

test('an outline of the map becomes a building, low unless the map knows better', () => {
  const f = (properties) => ({ properties, geometry: { type: 'Polygon', coordinates: [box(...at)] } });
  const [low, high] = outlines([f({}), f({ render_height: 40 })], here);
  expect(low).toMatchObject({ height: 6, kind: 'home', signs: [] });
  expect(high).toMatchObject({ height: 40, kind: 'flats' });
  expect(low.rings[0]).toHaveLength(4);
});

test('a building on the line between two tiles is drawn once', () => {
  const edge = (Math.floor(((at[0] + 180) / 360) * 2 ** 14) / 2 ** 14) * 360 - 180, f = { properties: {}, geometry: { type: 'MultiPolygon', coordinates: [[box(edge - 0.00003, at[1])]] } };
  const [x, y] = here.split('-').map(Number);
  expect([`${x - 1}-${y}`, here].map((n) => outlines([f], n).length)).toEqual([0, 1]);
});

test('a map that has not loaded its tiles yet gives no buildings and no error', async () => {
  expect(await plain({ getSource: () => undefined }).tile(here)).toEqual([]);
});
