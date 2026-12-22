import {describe, expect, test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import type {FetchLike} from './planner-api.ts';
import {APPROX_MARKER, FALLBACK_NOTICE, REPLAY_TIMEOUT_MS, runLab, shareQuery} from './labrun.ts';
import {browserReplay} from './replay.ts';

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
    const hang = (_: unknown, init?: RequestInit) => new Promise<Response>((_ok, fail) => { const sg = init?.signal; if (sg?.aborted) fail(sg.reason); else sg?.addEventListener('abort', () => fail(sg.reason)); });
    const out = await runLab(settings, {apiBase: '', timeoutMs: 20, fetchImpl: hang as FetchLike});
    expect(out.source).toBe('browser');
    expect(out.notice).toBe(FALLBACK_NOTICE);
  });

  test('falls back on GitHub Pages: the API path answers a 404 HTML page', async () => {
    const page = () => new Response('<!DOCTYPE html><title>Page not found</title>', {status: 404, headers: {'content-type': 'text/html; charset=utf-8'}});
    const out = await runLab(settings, {apiBase: '/nito--zenin', fetchImpl: async () => page()});
    expect(out.source).toBe('browser');
    expect(out.notice).toBe(FALLBACK_NOTICE);
    expect(out.result.approximate).toBe(true);
  });

  test('falls back on a 405, and on a 200 reply that is not JSON (a catch-all page)', async () => {
    expect((await runLab(settings, {apiBase: '', fetchImpl: async () => new Response('', {status: 405})})).source).toBe('browser');
    const html = async () => new Response('<!DOCTYPE html><title>Home</title>', {status: 200, headers: {'content-type': 'text/html'}});
    const out = await runLab(settings, {apiBase: '', fetchImpl: html});
    expect(out.source).toBe('browser');
    expect(out.notice).toBe(FALLBACK_NOTICE);
    const bare = await runLab(settings, {apiBase: '', fetchImpl: async () => new Response('plain', {status: 200})});
    expect(bare.source).toBe('browser');
  });

  test('a JSON refusal (422, 400) is still an error', async () => {
    for (const status of [400, 422]) {
      await expect(runLab(settings, {apiBase: '', fetchImpl: async () => json({detail: 'bad seed'}, status)})).rejects.toThrow(/bad seed/);
    }
  });

  test('a rejected request is an error, not a reason to substitute another model', async () => {
    await expect(runLab(settings, {apiBase: '', fetchImpl: async () => json({detail: 'bad seed'}, 422)})).rejects.toThrow(/Replay unavailable|bad seed/);
  });

  test('a replay cancelled by the caller is cancelled, not replaced', async () => {
    const controller = new AbortController();
    const hang = (_: unknown, init?: RequestInit) => new Promise<Response>((_ok, fail) => { const sg = init?.signal; if (sg?.aborted) fail(sg.reason); else sg?.addEventListener('abort', () => fail(sg.reason)); });
    const pending = runLab(settings, {apiBase: '', signal: controller.signal, fetchImpl: hang as FetchLike});
    controller.abort();
    await expect(pending).rejects.toMatchObject({name: 'AbortError'});
  });
});

describe('without AbortSignal.any (Safari before 17.4, Firefox before 124)', () => {
  const original = AbortSignal.any;
  const hang = (_: unknown, init?: RequestInit) => new Promise<Response>((_ok, fail) => { const sg = init?.signal; if (sg?.aborted) fail(sg.reason); else sg?.addEventListener('abort', () => fail(sg.reason)); });
  const without = async (fn: () => Promise<void>) => {
    // @ts-expect-error simulate an old browser
    AbortSignal.any = undefined;
    try { await fn(); } finally { AbortSignal.any = original; }
  };

  test('a 502 still reaches the in-browser fallback', () => without(async () => {
    const out = await runLab(settings, {apiBase: '', signal: new AbortController().signal, fetchImpl: async () => json({}, 502)});
    expect(out.source).toBe('browser');
    expect(out.notice).toBe(FALLBACK_NOTICE);
  }));

  test('a timeout still reaches it, with or without a caller signal', () => without(async () => {
    expect((await runLab(settings, {apiBase: '', timeoutMs: 20, fetchImpl: hang as FetchLike})).source).toBe('browser');
    expect((await runLab(settings, {apiBase: '', timeoutMs: 20, signal: new AbortController().signal, fetchImpl: hang as FetchLike})).source).toBe('browser');
  }));

  test('the service answer is used, and a cancelled run is still cancelled', () => without(async () => {
    expect((await runLab(settings, {apiBase: '', signal: new AbortController().signal, fetchImpl: async () => json(service)})).source).toBe('service');
    const c = new AbortController();
    const pending = runLab(settings, {apiBase: '', signal: c.signal, fetchImpl: hang as FetchLike});
    c.abort();
    await expect(pending).rejects.toMatchObject({name: 'AbortError'});
    const already = new AbortController();
    already.abort();
    await expect(runLab(settings, {apiBase: '', signal: already.signal, fetchImpl: hang as FetchLike})).rejects.toMatchObject({name: 'AbortError'});
  }));

  test('the timeout timer is cleared on every path', async () => {
    const real = globalThis.clearTimeout;
    const set = globalThis.setTimeout;
    const live = new Set<unknown>();
    // @ts-expect-error spy
    globalThis.setTimeout = (fn: () => void, ms?: number) => { const h = set(fn, ms); if (ms === REPLAY_TIMEOUT_MS) live.add(h); return h; };
    // @ts-expect-error spy
    globalThis.clearTimeout = (h: never) => { live.delete(h); return real(h); };
    try {
      await runLab(settings, {apiBase: '', fetchImpl: async () => json(service)});
      await runLab(settings, {apiBase: '', fetchImpl: async () => json({}, 502)});
      await runLab(settings, {apiBase: '', fetchImpl: async () => { throw new TypeError('x'); }});
      await runLab(settings, {apiBase: '', fetchImpl: async () => json({detail: 'no'}, 422)}).catch(() => {});
      expect(live.size).toBe(0);
    } finally {
      globalThis.setTimeout = set;
      globalThis.clearTimeout = real;
    }
  });
});

describe('the approximate marker', () => {
  test('the in-browser result is marked approximate; a service result is not', () => {
    const approx = browserReplay(7, 36, 'delay');
    expect(approx.approximate).toBe(true);
    expect(APPROX_MARKER).toMatch(/approximate/i);
    expect(APPROX_MARKER).toMatch(/in-browser/i);
    expect(APPROX_MARKER).toMatch(/not the (guide|service)|differ/i);
  });

  test('a fallback result is never written into the shareable link; a service result is', () => {
    const approx = browserReplay(7, 36, 'delay');
    expect(shareQuery(approx, 13)).toBeNull();
    const fromService = {...approx, approximate: undefined};
    expect(shareQuery(fromService, 13)).toBe('?event=delay&seed=7&demand=36&step=13');
  });
});

describe('the lab page shows the marker in the headline and beside the table', () => {
  const page = readFileSync(resolve(import.meta.dir, '../routes/lab/+page.svelte'), 'utf8');
  test('the headline, the table caption and the share link are wired to result.approximate', () => {
    const headline = page.slice(page.indexOf('<div class="headline">'), page.indexOf('</div>', page.indexOf('<div class="headline">')));
    expect(headline).toMatch(/\{#if result\.approximate\}[\s\S]*Approximate, in-browser/);
    const caption = page.match(/<caption>([\s\S]*?)<\/caption>/g)!.find((c) => c.includes('Travel time in vehicle-minutes'))!;
    expect(caption).toMatch(/\{#if result\.approximate\}[\s\S]*APPROX_MARKER/);
    expect(page).toMatch(/shareQuery\(result, step\)/);
    expect(page).not.toMatch(/replaceState\(`/);
    // editing a control clears the result and its notice together
    expect(page).toMatch(/onchange=\{\(\) => \{ if \(!running\) \{ result = null; notice = null; \} \}\}/);
  });
});
