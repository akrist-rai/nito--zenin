import {describe, expect, test} from 'bun:test';
import type {FetchLike} from './planner-api.ts';
import {FALLBACK_NOTICE, REPLAY_TIMEOUT_MS, runLab} from './labrun.ts';

const settings = {event: 'delay' as const, demand: 36, seed: 7};
const service = {scope: 'synthetic', seed: 7, demand: 36, event: 'delay', windows: [], policies: {}, from: 'python'};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});

describe('Route lab runner', () => {
  test('uses the Python service when it answers, with a 30 s timeout and no notice', async () => {
    const calls: {url: string; signal: AbortSignal | undefined}[] = [];
    const out = await runLab(settings, {apiBase: '', fetchImpl: async (url, init) => { calls.push({url: String(url), signal: init?.signal ?? undefined}); return json(service); }});
    expect(out.source).toBe('service');
    expect(out.notice).toBeNull();
    expect((out.result as unknown as {from: string}).from).toBe('python');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('/api/coordination/replay?event=delay&seed=7&demand=36');
    expect(calls[0].signal).toBeDefined();
    expect(REPLAY_TIMEOUT_MS).toBe(30_000);
  });

  test('falls back to the in-browser replay when /api/coordination/replay returns 502, and says so', async () => {
    const out = await runLab(settings, {apiBase: '/base', fetchImpl: async () => json({error: 'upstream unavailable'}, 502)});
    expect(out.source).toBe('browser');
    expect(out.notice).toBe(FALLBACK_NOTICE);
    expect(FALLBACK_NOTICE).toMatch(/in-browser/i);
    expect(FALLBACK_NOTICE).toMatch(/approximate/i);
    expect(out.result.approximate).toBe(true);
    expect(out.result.windows).toHaveLength(36);
    expect(Object.keys(out.result.policies)).toEqual(['fastest', 'logit', 'split', 'periodic', 'coordinated']);
  });

  test('also falls back on 503, 504, a refused connection and a timeout', async () => {
    for (const status of [503, 504]) {
      expect((await runLab(settings, {apiBase: '', fetchImpl: async () => json({}, status)})).source).toBe('browser');
    }
    expect((await runLab(settings, {apiBase: '', fetchImpl: async () => { throw new TypeError('fetch failed'); }})).source).toBe('browser');
    const hang = (_: unknown, init?: RequestInit) => new Promise<Response>((_ok, fail) => init?.signal?.addEventListener('abort', () => fail(init.signal!.reason)));
    const out = await runLab(settings, {apiBase: '', timeoutMs: 20, fetchImpl: hang as FetchLike});
    expect(out.source).toBe('browser');
    expect(out.notice).toBe(FALLBACK_NOTICE);
  });

  test('a rejected request is an error, not a reason to substitute another model', async () => {
    await expect(runLab(settings, {apiBase: '', fetchImpl: async () => json({detail: 'bad seed'}, 422)})).rejects.toThrow(/Replay unavailable|bad seed/);
  });

  test('a replay cancelled by the caller is cancelled, not replaced', async () => {
    const controller = new AbortController();
    const hang = (_: unknown, init?: RequestInit) => new Promise<Response>((_ok, fail) => init?.signal?.addEventListener('abort', () => fail(init.signal!.reason)));
    const pending = runLab(settings, {apiBase: '', signal: controller.signal, fetchImpl: hang as FetchLike});
    controller.abort();
    await expect(pending).rejects.toMatchObject({name: 'AbortError'});
  });
});
