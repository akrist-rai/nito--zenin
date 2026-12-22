import {describe, expect, test} from 'bun:test';
import {CITIES_ERROR, collectCity, getCities, getNetwork, getPlan} from './planner-api.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});

describe('planner API client', () => {
  test('/api/cities failing gives the error state and the retry wording of the old planner', async () => {
    for (const fetchImpl of [async () => json({error: 'upstream unavailable'}, 502), async () => { throw new TypeError('fetch failed'); }]) {
      const out = await getCities({fetchImpl, apiBase: ''});
      expect(out).toEqual({ok: false, message: CITIES_ERROR});
    }
    expect(CITIES_ERROR).toBe('City list unavailable. Check the local server and retry.');
  });

  test('cities with snapshots are listed; with none, the include_empty list is fetched and marked first-run', async () => {
    const urls: string[] = [];
    const fetchImpl = async (url: string | URL | Request) => {
      urls.push(String(url));
      return String(url).includes('include_empty') ? json(['bengaluru', 'delhi']) : json([]);
    };
    expect(await getCities({fetchImpl, apiBase: '/p'})).toEqual({ok: true, cities: ['bengaluru', 'delhi'], firstRun: true});
    expect(urls).toEqual(['/p/api/cities', '/p/api/cities?include_empty=true']);
    expect(await getCities({fetchImpl: async () => json(['delhi']), apiBase: ''})).toEqual({ok: true, cities: ['delhi'], firstRun: false});
    expect(await getCities({fetchImpl: async (u) => (String(u).includes('include_empty') ? json({}, 500) : json([])), apiBase: ''})).toEqual({ok: false, message: CITIES_ERROR});
  });

  test('collect is a POST with the X-Nito-Refresh header and surfaces the service message (read-only copies answer 403)', async () => {
    let seen: {url: string; init?: RequestInit} | undefined;
    const ok = await collectCity('delhi', {apiBase: '', fetchImpl: async (url, init) => { seen = {url: String(url), init}; return json({status: 'collected', source_updated: 1}); }});
    expect(ok.status).toBe('collected');
    expect(seen!.url).toBe('/api/delhi/collect');
    expect(seen!.init!.method).toBe('POST');
    expect(new Headers(seen!.init!.headers).get('x-nito-refresh')).toBe('1');
    await expect(collectCity('delhi', {apiBase: '', fetchImpl: async () => json({detail: 'Fresh collection is turned off on this public copy'}, 403)})).rejects.toThrow('Fresh collection is turned off on this public copy');
  });

  test('network: 404 means no observations yet; other failures carry the detail', async () => {
    expect(await getNetwork('delhi', {apiBase: '', fetchImpl: async () => json({detail: 'Collect an observation for this city first'}, 404)})).toEqual({kind: 'missing'});
    const ok = await getNetwork('delhi', {apiBase: '', fetchImpl: async () => json({city: 'delhi', rows: []})});
    expect(ok).toEqual({kind: 'ok', data: {city: 'delhi', rows: []}} as never);
    await expect(getNetwork('delhi', {apiBase: '', fetchImpl: async () => json({detail: 'Cannot read the saved snapshot.'}, 503)})).rejects.toThrow('Cannot read the saved snapshot.');
  });

  test('plan: posts the form body, passes the abort signal on, and reports the service detail', async () => {
    const controller = new AbortController();
    let seen: RequestInit | undefined;
    const body = {origin: 'a', destination: 'b', period: 'observed' as const, hour: 18, stamp: 5, price: 100, stops: 1, idle: 0.5};
    const out = await getPlan('delhi', body, {apiBase: '', signal: controller.signal, fetchImpl: async (_u, init) => { seen = init; return json({origin: 'a', paths: {}}); }});
    expect(out.origin).toBe('a');
    expect(seen!.signal).toBe(controller.signal);
    expect(JSON.parse(seen!.body as string)).toEqual(body);
    await expect(getPlan('delhi', body, {apiBase: '', fetchImpl: async () => json({detail: 'No connected path'}, 422)})).rejects.toThrow('No connected path');
    await expect(getPlan('delhi', body, {apiBase: '', fetchImpl: async () => json({}, 422)})).rejects.toThrow('Check the stop selection and fuel settings.');
  });
});
