// The high buildings of a wide view. The map's own tiles carry no heights from far away, so they are read from the detailed ones.
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

const Z = 14, held = new Map();
const column = (lon) => Math.floor(((lon + 180) / 360) * 2 ** Z), row = (lat) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** Z);

/** Buildings of one tile that are at least `tall` metres high. */
function read(address, x, y, tall) {
  const key = `${x}/${y}`;
  if (!held.has(key)) held.set(key, (async () => {
    const r = await fetch(address.replace('{z}', Z).replace('{x}', x).replace('{y}', y)), layer = r.ok && new VectorTile(new PbfReader(await r.arrayBuffer())).layers.building, out = [];
    for (let i = 0; layer && i < layer.length; i++) { const f = layer.feature(i); if (Number(f.properties.render_height) >= tall) out.push(f.toGeoJSON(x, y, Z)); }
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
  return (await Promise.all(near.map((t) => read(address, t.x, t.y, tall)))).flat();
}
