// What changes when strangers can ask: nothing they get may show how fast a single street is.
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { apart } from '../lib/graph.ts';
import { pack, packGraph, street, town } from './town.ts';

const dir = await mkdtemp(join(tmpdir(), 'online-')), before = { ...process.env };
const api = await import('../lib/api.ts'), { limits } = await import('../lib/online.ts');
const g = town([[77.6, 12.97], [77.62, 12.97], [77.61, 12.98], [77.59, 12.97], [77.63, 12.97]], [
  { from: 3, to: 0, name: 'West Road' }, { from: 1, to: 4, name: 'East Road' }, { from: 0, to: 1, name: 'Straight Road' }, { from: 0, to: 2, name: 'Upper Road' }, { from: 2, to: 1, name: 'Upper Road' }
]);
const now = Math.floor(Date.now() / 1000), A = [77.592, 12.97], B = [77.628, 12.97];
const tile = (text: string) => new Uint8Array(gzipSync(text)), tiles: Record<string, Uint8Array> = { 'far-1-1': tile('high ones'), '1-2': tile('low ones') };
let asked: string[] = [], host: ReturnType<typeof Bun.serve>;

beforeAll(async () => {
  await mkdir(join(dir, 'streets')); await mkdir(join(dir, 'india/hamlet'), { recursive: true });
  await writeFile(join(dir, 'streets/hamlet.streets.gz'), gzipSync(new Uint8Array(packGraph(g)))); await writeFile(join(dir, 'streets/hamlet.places.json.gz'), gzipSync(JSON.stringify([['Westgate', 'area', 77.592, 12.97, '']])));
  const row = new Uint32Array(g.header.edges); for (const [a, b] of [[0, 1], [1, 0]]) row[street(g, a, b)] = 1;
  await writeFile(join(dir, 'india/hamlet/streets.flow.gz'), gzipSync(new Uint8Array(pack({ version: 1, city: 'hamlet', streets: 'town', readings: now - 600, forecast: true, rows: 2, covered: 1 }, { row, table: Uint8Array.from([...Array(26).fill(180), ...Array(26).fill(60)]) }))));
  // one file for a city: the length of the list, the list of tiles, then the tiles
  let at = 0; const list: Record<string, [number, number]> = {}; for (const [k, v] of Object.entries(tiles)) { list[k] = [at, v.length]; at += v.length; }
  const head = new TextEncoder().encode(JSON.stringify(list)), file = new Uint8Array(4 + head.length + at); new DataView(file.buffer).setUint32(0, head.length, true); file.set(head, 4);
  let to = 4 + head.length; for (const v of Object.values(tiles)) { file.set(v, to); to += v.length; }
  host = Bun.serve({ port: 0, fetch(r) {
    const [, a, b] = r.headers.get('range')?.match(/^bytes=(\d+)-(\d+)$/) ?? []; asked.push(`${new URL(r.url).pathname} ${a}-${b}`);
    return new URL(r.url).pathname === '/hamlet.pack' ? new Response(file.slice(Number(a), Number(b) + 1), { status: 206 }) : new Response('no', { status: 404 });
  } });
  Object.assign(process.env, { STREETS_DIR: join(dir, 'streets'), INDIA_DIR: join(dir, 'india'), BUILDINGS_URL: `http://127.0.0.1:${host.port}`, ONLINE: '1', CREW_CODE: 'green-lamp' });
});
beforeEach(() => limits.clear());
afterAll(async () => { host.stop(true); for (const k of ['STREETS_DIR', 'INDIA_DIR', 'BUILDINGS_URL', 'ONLINE', 'CREW_CODE']) if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k]; await rm(dir, { recursive: true }); });

const call = async (name: 'route' | 'start' | 'stop', body: unknown, from = '1.1.1.1') => { const r = await api[name](new Request('https://map.example/', { method: 'POST', headers: { 'x-real-ip': from }, body: JSON.stringify(body) })); return { status: r.status, ...(await r.json()) }; };
const get = (name: 'search' | 'status' | 'slow' | 'houses' | 'roads', query = '') => api[name](new Request(`https://map.example/?${query}`));
const ask = (who: string, more = {}) => call('route', { city: 'hamlet', from: A, to: B, who, ...more });

test('strangers are answered only when the server is made for them', async () => {
  expect((await get('status')).status).toBe(200);
  delete process.env.ONLINE; expect((await get('status')).status).toBe(403); process.env.ONLINE = '1';
});

test('a way takes whole minutes and is drawn at one steady speed', async () => {
  for (const who of ['cab', 'ambulance']) {
    const a = await ask(who), total = a.clock.at(-1), long = a.line.slice(1).map((p: any, i: number) => apart(a.line[i], p)), far = long.reduce((x: number, y: number) => x + y, 0);
    expect(a.steady).toBe(true); expect(total).toBe(a.minutes * 60); expect(a.clock).toHaveLength(a.line.length);
    let gone = 0; long.forEach((d: number, i: number) => { gone += d; expect(a.clock[i + 1]).toBeCloseTo((gone / far) * total, 1); });
    for (const o of a.others) expect(Object.keys(o).sort()).toEqual([...(who === 'cab' ? ['cars'] : []), 'km', 'line', 'minutes']);
  }
});

test('nothing in the answer names a speed or a time below a minute', async () => {
  const a = await ask('cab');
  expect(Object.keys(a).sort()).toEqual(['avoided', 'cars', 'cleared', 'clock', 'keeps', 'km', 'line', 'minutes', 'offer', 'others', 'quickest', 'readings', 'road', 'shortest', 'status', 'steady', 'steps', 'who']);
  expect(Object.keys(a.steps[0]).sort()).toEqual(['at', 'metres', 'oneway', 'street', 'turn']);
});

test('the measured slow roads stay here', async () => { expect((await (await get('slow', 'city=hamlet')).json()).features).toEqual([]); });

test('only a crew with the code keeps roads clear', async () => {
  const cab = (await ask('cab')).steps.map((s: any) => s.street);
  for (const crew of [undefined, 'wrong', 7]) {
    const a = await ask('ambulance', { crew }); expect(a.keeps).toBe(false);
    const { trip } = await call('start', { offer: a.offer }); expect((await ask('cab')).cleared).toBe(false); await call('stop', { trip });
  }
  const a = await ask('ambulance', { crew: 'green-lamp' }); expect(a.keeps).toBe(true);
  const { trip } = await call('start', { offer: a.offer }), b = await ask('cab');
  expect(b.steps.map((s: any) => s.street)).not.toEqual(cab); await call('stop', { trip });
  delete process.env.CREW_CODE; expect((await ask('ambulance', { crew: '' })).keeps).toBe(false); expect((await ask('ambulance')).keeps).toBe(false); process.env.CREW_CODE = 'green-lamp';
});

test('one address cannot ask for ways without end', async () => {
  let n = 0; while ((await ask('cab')).status === 200 && n < 100) n++;
  expect(n).toBe(30); expect((await ask('cab')).error).toContain('minute');
  expect((await call('route', { city: 'hamlet', from: A, to: B, who: 'cab' }, '2.2.2.2')).status).toBe(200);
});

test('buildings come out of one file for the city, and stay packed on the way', async () => {
  asked = [];
  const r = await get('houses', 'city=hamlet&tile=1-2'); expect(r.status).toBe(200); expect(r.headers.get('cache-control')).toContain('public');
  expect(Buffer.from(Bun.gunzipSync(new Uint8Array(await r.arrayBuffer()))).toString()).toBe('low ones');
  const first = asked.length; expect((await get('houses', 'city=hamlet&tile=far-1-1')).status).toBe(200); expect(asked.length).toBe(first + 1); // the list is read once
  for (const q of ['city=hamlet&tile=9-9', 'city=nowhere&tile=1-2', 'city=../x&tile=1-2', 'city=hamlet&tile=constructor']) expect((await get('houses', q)).status).toBe(404);
});
