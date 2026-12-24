// The buildings of a city, one file for every map tile of level 15 and one with all the high ones, as written by india/buildings.py.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const BUILDINGS = () => process.env.BUILDINGS_DIR ?? join(/*turbopackIgnore: true*/ process.cwd(), '../output/buildings');

/** Null for a tile without buildings, and for every name that is not one of ours. */
export async function buildings(city: string | null, tile: string | null): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!/^[a-z]+$/.test(city ?? '') || !/^(\d{1,6}-\d{1,6}|tall)$/.test(tile ?? '')) return null;
  return readFile(/*turbopackIgnore: true*/ join(BUILDINGS(), city!, `${tile}.tile`)).then((b) => new Uint8Array(b), () => null);
}
