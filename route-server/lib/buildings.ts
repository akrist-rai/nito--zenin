// The buildings of a city, one file for every map tile of level 15 and one of level 12 with only the high ones, as written by india/buildings.py.
// Online they lie in one file for each city on a file host, packed tile by tile, and only the asked part is read, see scripts/online.py.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cities } from './city.ts';

type Tile = Uint8Array<ArrayBuffer> | null;
type List = { tiles: Map<string, [number, number]>; start: number };
const BUILDINGS = () => process.env.BUILDINGS_DIR ?? join(/*turbopackIgnore: true*/ process.cwd(), '../output/buildings');
const lists: Map<string, Promise<List | null>> = ((globalThis as any).__lists ??= new Map());

async function part(url: string, from: number, size: number): Promise<Tile> {
  const r = await fetch(url, { headers: { range: `bytes=${from}-${from + size - 1}` } });
  if (r.status === 404) return null;
  if (r.status !== 206) throw new Error(`The file host answered ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}
/** Four bytes with the length of the list, then the list: where each tile begins after it, and its length. */
async function list(url: string): Promise<List | null> {
  const head = await part(url, 0, 4); if (!head) return null;
  const size = new DataView(head.buffer).getUint32(0, true), text = await part(url, 4, size);
  return text && { tiles: new Map(Object.entries(JSON.parse(new TextDecoder().decode(text)))), start: 4 + size };
}

/** Null for a tile without buildings, and for every name that is not one of ours. */
export async function buildings(city: string | null, tile: string | null): Promise<Tile> {
  if (!/^[a-z]+$/.test(city ?? '') || !/^(far-)?\d{1,6}-\d{1,6}$/.test(tile ?? '')) return null;
  const host = process.env.BUILDINGS_URL;
  if (!host) return readFile(/*turbopackIgnore: true*/ join(BUILDINGS(), city!, `${tile}.tile`)).then((b) => new Uint8Array(b), () => null);
  if (!(await cities()).includes(city!)) return null; // odd names are not worth a question
  const url = `${host}/${city}.pack`;
  if (!lists.has(url)) { const mine = list(url); lists.set(url, mine); mine.catch(() => lists.delete(url)); }
  const all = await lists.get(url), at = all?.tiles.get(tile!);
  return at ? part(url, all!.start + at[0], at[1]) : null;
}
