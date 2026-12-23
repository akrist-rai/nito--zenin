// The buildings the map itself has, read from its detailed tiles: the high ones for a wide view, and all of them for a city without files of its own.
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { around } from './houses.js';

const Z = 14, held = new Map();
const column = (lon) => Math.floor(((lon + 180) / 360) * 2 ** Z), row = (lat) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** Z);

/** The buildings of one tile. */
function read(address, x, y) {
  const key = `${x}/${y}`;
  if (!held.has(key)) held.set(key, (async () => {
    const r = await fetch(address.replace('{z}', Z).replace('{x}', x).replace('{y}', y)), layer = r.ok && new VectorTile(new PbfReader(await r.arrayBuffer())).layers.building, out = [];
    for (let i = 0; layer && i < layer.length; i++) out.push(layer.feature(i).toGeoJSON(x, y, Z));
    return out;
  })().catch(() => { held.delete(key); return []; }));
  return held.get(key);
}

/** The tiles in view, those nearest to the line first, and never more than `most`. */
export async function towers(map, line, tall = 14, most = 28) {
  const address = map.getSource('omt')?.tiles?.[0]; if (!address) return [];
  const box = map.getBounds(), at = line.map(([lon, lat]) => [((lon + 180) / 360) * 2 ** Z, ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** Z]), list = [];
  for (let x = column(box.getWest()); x <= column(box.getEast()); x++) for (let y = row(box.getNorth()); y <= row(box.getSouth()); y++) list.push({ x, y, far: Math.min(...at.map((p) => Math.hypot(p[0] - x - 0.5, p[1] - y - 0.5))) });
  const near = list.sort((a, b) => a.far - b.far).slice(0, most);
  return (await Promise.all(near.map((t) => read(address, t.x, t.y)))).flat().filter((f) => Number(f.properties.render_height) >= tall);
}

/** Outlines of the map as buildings: few have a height. One that crosses into the next tile is in both, and belongs to the tile its middle is in. */
export function outlines(features, name) {
  return features.flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []).flatMap((poly) => {
    const lon = poly[0].map((p) => p[0]), lat = poly[0].map((p) => p[1]), h = Number(f.properties.render_height) || 6;
    if (`${column((Math.min(...lon) + Math.max(...lon)) / 2)}-${row((Math.min(...lat) + Math.max(...lat)) / 2)}` !== name) return [];
    return [{ rings: poly.map((r) => r.slice(0, -1)), height: Math.max(3, h), kind: h > 14 ? 'flats' : 'home', shops: 0, signs: [] }];
  }));
}

/** The same questions as `library` in houses.js, answered from the map. */
export const plain = (map) => ({
  tile: async (name) => { const address = map.getSource('omt')?.tiles?.[0]; return address ? outlines(await read(address, ...name.split('-').map(Number)), name) : []; },
  has: async () => true,
  around: (lon, lat, d) => around(Z, lon, lat, d)
});
