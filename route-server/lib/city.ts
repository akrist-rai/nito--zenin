// The street file, the places and the newest speeds of each city, read from disk when they are first asked for.
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { readFlow, type Flow } from './flow.ts';
import { readGraph, type Graph, type Point } from './graph.ts';
import { online } from './online.ts';

/** name, kind, longitude, latitude, part of the city */
export type Place = [string, string, number, number, string];
export type City = { g: Graph; places: Place[]; flow: Flow | null };

// the copy for the internet carries its files with it, packed
const at = (name: string) => join(/*turbopackIgnore: true*/ process.cwd(), online() ? 'data' : '../output', name), STREETS = () => process.env.STREETS_DIR ?? at('streets'), INDIA = () => process.env.INDIA_DIR ?? at('india');
type Held = { city: Promise<City>; looked: number; changed: number };
// one copy for all addresses: Next.js may load this file once for each of them
const held: Map<string, Held> = ((globalThis as any).__cities ??= new Map());

const packed = () => (online() ? '.gz' : ''), read = async (path: string) => { const b = await readFile(/*turbopackIgnore: true*/ path + packed()); return online() ? promisify(gunzip)(b) : b; };
const buffer = async (path: string) => { const b = await read(path); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
export const cities = async () => (await readdir(/*turbopackIgnore: true*/ STREETS()).catch(() => [])).filter((f) => f.endsWith(`.streets${packed()}`)).map((f) => f.split('.')[0]).sort();

/** Null when the city has no street file. Speeds are read again when their file changes. */
export async function open(name: string): Promise<City | null> {
  let mine = held.get(name);
  if (!mine) {
    if (!(await cities()).includes(name)) return null; // also keeps odd names away from the disk
    const again = held.get(name);
    if (again) mine = again;
    else {
      const city = Promise.all([buffer(join(STREETS(), `${name}.streets`)), read(join(STREETS(), `${name}.places.json`)).then(String, () => '[]')]).then(([bytes, places]) => ({ g: readGraph(bytes), places: JSON.parse(places), flow: null }));
      held.set(name, (mine = { city, looked: 0, changed: 0 }));
      city.catch(() => held.delete(name));
    }
  }
  const city = await mine.city, file = join(INDIA(), name, 'streets.flow');
  if (Date.now() - mine.looked > 5000) {
    mine.looked = Date.now();
    const changed = (await stat(/*turbopackIgnore: true*/ file + packed()).catch(() => null))?.mtimeMs ?? 0;
    if (changed !== mine.changed) {
      // a file caught half written is tried again at the next look
      try { city.flow = changed ? readFlow(await buffer(file), city.g) : null; mine.changed = changed; } catch { city.flow = null; }
    }
  }
  return city;
}

export const inside = (g: Graph, [x, y]: Point) => x >= g.header.box[0] && x <= g.header.box[2] && y >= g.header.box[1] && y <= g.header.box[3];
