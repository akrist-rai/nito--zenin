import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pack, packGraph, street, town } from './town.ts';

const dir = await mkdtemp(join(tmpdir(), 'streets-'));
process.env.STREETS_DIR = join(dir, 'streets'); process.env.INDIA_DIR = join(dir, 'india');
const api = await import('../lib/api.ts');
const g = town([[77.6, 12.97], [77.61, 12.97], [77.605, 12.975], [77.595, 12.97], [77.615, 12.97]], [
  { from: 3, to: 0, name: 'West Road' }, { from: 1, to: 4, name: 'East Road' }, { from: 0, to: 1, name: 'Straight Road' }, { from: 0, to: 2, name: 'Upper Road' }, { from: 2, to: 1, name: 'Upper Road' }
]);
const now = Math.floor(Date.now() / 1000), A: [number, number] = [77.597, 12.97], B: [number, number] = [77.613, 12.97];

beforeAll(async () => {
  await mkdir(join(dir, 'streets')); await mkdir(join(dir, 'india/town'), { recursive: true });
  await writeFile(join(dir, 'streets/town.streets'), new Uint8Array(packGraph(g)));
  await writeFile(join(dir, 'streets/town.places.json'), JSON.stringify([
    ['Straight Road', 'street', 77.605, 12.97, 'Middle'], ['East Hospital', 'hospital', 77.613, 12.97, 'East'], ['West Hospital', 'hospital', 77.597, 12.97, 'West'], ['Eastgate', 'area', 77.612, 12.971, ''], ['Great East Mall', 'mall', 77.61, 12.97, 'East'], ['Hill', 'neighbourhood', 77.5975, 12.97, 'West'], ['Hill', 'area', 77.613, 12.971, ''], ['Stone Fort', 'landmark', 77.605, 12.975, 'Middle']
  ]));
  const row = new Uint32Array(g.header.edges); for (const [a, b] of [[0, 1], [1, 0]]) row[street(g, a, b)] = 1;
  await writeFile(join(dir, 'india/town/streets.flow'), new Uint8Array(pack({ version: 1, city: 'town', streets: 'town', readings: now - 600, forecast: true, rows: 2, covered: 1 }, { row, table: Uint8Array.from([...Array(26).fill(180), ...Array(26).fill(60)]) })));
});
afterAll(() => rm(dir, { recursive: true }));

const call = async (name: 'route' | 'start' | 'stop', body: unknown) => { const r = await api[name](new Request('http://127.0.0.1:3030/', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, ...(await r.json()) }; };
const read = async (name: 'search' | 'status' | 'slow', query = '') => { const r = await api[name](new Request(`http://127.0.0.1:3030/?${query}`)); return { status: r.status, body: await r.json() }; };

test('a route goes round the slow road and says what it stands on', async () => {
  const a = await call('route', { city: 'town', from: A, to: B, who: 'cab' });
  expect(a.status).toBe(200);
  expect(a.steps.map((s: any) => s.street)).toEqual(['West Road', 'Upper Road', 'East Road']);
  expect(a.readings).toEqual({ at: now - 600, mode: 'forecast' });
  expect(a.minutes).toBe(Math.max(1, Math.round(a.clock.at(-1) / 60)));
  expect(a.shortest.km).toBeLessThan(a.km);
  expect(a.shortest.minutes).toBeGreaterThan(a.minutes);
  expect(a.others.length).toBeGreaterThan(0);
});

test('a route says what road it runs on, and the streets of a tile can be drawn', async () => {
  const a = await call('route', { city: 'town', from: A, to: B, who: 'cab' });
  expect(a.first).toBeUndefined();
  expect(a.road.map((r: any) => r.slice(2))).toEqual(Array(4).fill([1, 5.4, false]));
  expect(a.road[0][0]).toBe(0);
  for (const [i] of a.road) expect(i).toBeLessThan(a.line.length);
  const ask = async (query: string) => { const r = await api.roads(new Request(`http://127.0.0.1:3030/?${query}`)); return { status: r.status, body: await r.json() }; };
  const [x, y] = [Math.floor(((77.605 + 180) / 360) * 2 ** 16), Math.floor(((1 - Math.asinh(Math.tan((12.97 * Math.PI) / 180)) / Math.PI) / 2) * 2 ** 16)], rows: any[] = [];
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) rows.push(...(await ask(`city=town&tile=${x + i}-${y + j}`)).body.rows);
  expect(new Set(rows.map((r) => r[0])).size).toBe(5);
  for (const r of a.road) expect(rows.some((q) => q[0] === r[1])).toBe(true);
  expect((await ask('city=town&tile=../x')).status).toBe(400);
  expect((await ask('city=nowhere&tile=1-1')).status).toBe(503);
});

test('a way can be asked for and started in one question', async () => {
  const q = { city: 'town', from: A, to: B, who: 'ambulance' }, a = await call('route', { ...q, go: true });
  expect(a.trip).toBeString(); expect((await call('start', { offer: a.offer })).status).toBe(404); // it is under way already
  const b = await call('route', { ...q, go: true, trip: a.trip });
  expect(b.trip).not.toBe(a.trip); expect((await call('stop', { trip: a.trip })).stopped).toBe(false); // the new one took its place
  expect((await call('stop', { trip: b.trip })).stopped).toBe(true);
  expect((await call('route', q)).trip).toBeUndefined();
});

test('starting and stopping a trip', async () => {
  const a = await call('route', { city: 'town', from: A, to: B, who: 'ambulance' }), b = await call('start', { offer: a.offer });
  expect(b.trip).toBeString();
  expect((await call('route', { city: 'town', from: A, to: B, who: 'cab' })).cleared).toBe(true);
  expect((await call('route', { city: 'town', from: A, to: B, who: 'ambulance', trip: b.trip })).status).toBe(200);
  expect((await call('stop', { trip: b.trip })).stopped).toBe(true);
  expect((await call('route', { city: 'town', from: A, to: B, who: 'cab' })).cleared).toBe(false);
  expect((await call('start', { offer: 'gone' })).status).toBe(404);
});

test('bad questions get a plain sentence', async () => {
  const good = { city: 'town', from: A, to: B, who: 'cab' };
  for (const [change, status, words] of [
    [{ city: 'nowhere' }, 503, 'street'], [{ city: '../town' }, 503, 'street'], [{ from: [77.7, 12.97] }, 400, 'start'], [{ to: [77.6, 13.2] }, 400, 'end'], [{ to: A }, 400, 'same'],
    [{ from: null }, 400, 'start'], [{ from: ['a', 1] }, 400, 'start'], [{ to: [1e999, 0] }, 400, 'end'], [{ who: 'king' }, 400, 'who']
  ] as const) {
    const r = await call('route', { ...good, ...change });
    expect(r.status).toBe(status); expect(r.error).toContain(words);
  }
  const broken = await api.route(new Request('http://127.0.0.1:3030/', { method: 'POST', body: '{' }));
  expect(broken.status).toBe(400);
});

test('only this machine is answered', async () => {
  expect((await api.status(new Request('http://speeds.example/'))).status).toBe(403);
});

test('search', async () => {
  const names = async (q: string) => (await read('search', `city=town&${q}`)).body.map((p: any) => p[0]);
  expect(await names('q=east')).toEqual(['Eastgate', 'East Hospital', 'Great East Mall']);
  expect((await names('q=east&who=ambulance'))[0]).toBe('East Hospital');
  expect(await names('q=east&who=fire')).toEqual(await names('q=east&who=cab')); // a fire is seldom in a hospital
  expect(await names('q=&who=ambulance&near=77.598,12.97')).toEqual(['West Hospital', 'East Hospital']);
  expect(await names('q=hospital east')).toEqual(['East Hospital']);
  expect((await read('search', 'city=town&q=hill&near=77.597,12.97')).body.map((p: any) => p[1])).toEqual(['area', 'neighbourhood']); // the well-known one before the near one
  expect((await read('search', 'city=town&q=fort')).body).toEqual([['Stone Fort', 'landmark', 77.605, 12.975, 'Middle']]);
  expect(await names('q=')).toEqual([]);
  expect((await read('search', 'city=town&at=77.605,12.9701')).body).toEqual([['Straight Road', 'street', 77.605, 12.9701, '']]);
  expect((await read('search', 'city=town&at=78,12')).body).toEqual([]);
});

test('status and slow roads', async () => {
  expect((await read('status')).body).toEqual({ town: { at: now - 600, mode: 'forecast' } });
  const { body } = await read('slow', 'city=town');
  expect(body.features).toHaveLength(2);
  expect(body.features[0].properties.f).toBeCloseTo(0.3);
});

test('buildings come as a file, and only the files of a city can be asked for', async () => {
  const { mkdtemp, mkdir, writeFile } = await import('node:fs/promises'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const { houses } = await import('../lib/api.ts');
  const dir = await mkdtemp(join(tmpdir(), 'b-')); await mkdir(join(dir, 'town')); await writeFile(join(dir, 'town', '1-2.tile'), 'abcd'); await writeFile(join(dir, 'secret.tile'), 'no');
  process.env.BUILDINGS_DIR = dir;
  const ask = (q: string, host = 'localhost') => houses(new Request(`http://${host}/api/buildings?${q}`, { headers: { host } }));
  const good = await ask('city=town&tile=1-2');
  expect([good.status, good.headers.get('content-type'), await good.text()]).toEqual([200, 'application/octet-stream', 'abcd']);
  for (const q of ['city=town&tile=9-9', 'city=town&tile=../secret', 'city=..&tile=secret', 'city=town', 'tile=far-1-1']) expect((await ask(q)).status).toBe(404);
  expect((await ask('city=town&tile=1-2', 'evil.example')).status).toBe(403);
});

test('a hundred drivers are shared out, but never onto a road that is kept clear', async () => {
  const all = (a: any) => [a, ...a.others], sum = (a: any) => all(a).reduce((n: number, w: any) => n + w.cars, 0), cab = () => call('route', { city: 'town', from: A, to: B, who: 'cab' });
  expect(sum(await cab())).toBe(100);
  const ambulance = await call('route', { city: 'town', from: [77.6025, 12.9725], to: [77.6075, 12.9725], who: 'ambulance', go: true }); // along Upper Road only
  expect(ambulance.steps.map((s: any) => s.street)).toEqual(['Upper Road']);
  expect(ambulance.cars).toBeUndefined();
  const a = await cab(), kept = all(a).filter((w: any) => w.kept);
  expect(sum(a)).toBe(100);
  expect(kept).toHaveLength(1);
  expect(kept[0].cars).toBe(0);
  await call('stop', { trip: ambulance.trip });
});

test('when to leave: a list of times, or the latest time for an arrival', async () => {
  const ask = async (body: unknown) => { const r = await api.when(new Request('http://127.0.0.1:3030/', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, ...(await r.json()) }; };
  expect((await ask({ city: 'town', from: A, to: B })).status).toBe(400); // too short
  expect((await ask({ city: 'nowhere', from: A, to: B })).status).toBe(503);
  expect((await ask({ city: 'town', from: A })).error).toBe('The end is missing.');
});
