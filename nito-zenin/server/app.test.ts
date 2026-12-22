import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import http from 'node:http';
import net from 'node:net';
import {chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {createApp} from './app';
import {parseDecisions} from './decisions';

const REPO = resolve(import.meta.dir, '../..');
const DECISION_FILE = join(REPO, 'decision.md');
const REAL_STATUS = resolve(import.meta.dir, '../content/data/data-status.json');

// ---------- harness ----------

type Running = {url: string; close: () => Promise<void>};

async function listen(app: ReturnType<typeof createApp>): Promise<Running> {
  const server = http.createServer(app.callback());
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const {port} = server.address() as {port: number};
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((ok) => { server.closeAllConnections?.(); server.close(() => ok()); }),
  };
}

async function freePort(): Promise<number> {
  const s = Bun.serve({port: 0, hostname: '127.0.0.1', fetch: () => new Response('x')});
  const port = s.port as number;
  await s.stop(true);
  return port;
}

// Raw TCP, because both fetch() and node's http client normalise "..", even as "%2e%2e",
// and we want the bytes to reach the server untouched.
async function raw(base: string, path: string): Promise<{status: number; text: string; headers: Record<string, string>}> {
  const port = Number(new URL(base).port);
  return await new Promise((ok, fail) => {
    const sock = net.connect(port, '127.0.0.1', () => sock.write(`GET ${path} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`));
    const chunks: Buffer[] = [];
    sock.on('data', (c) => chunks.push(Buffer.from(c)));
    sock.on('error', fail);
    sock.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      const [head, ...rest] = text.split('\r\n\r\n');
      const lines = head.split('\r\n');
      const headers: Record<string, string> = {};
      for (const l of lines.slice(1)) headers[l.slice(0, l.indexOf(':')).toLowerCase()] = l.slice(l.indexOf(':') + 1).trim();
      ok({status: Number(lines[0].split(' ')[1]), text: rest.join('\r\n\r\n'), headers});
    });
  });
}

// ---------- fixtures ----------

const root = mkdtempSync(join(tmpdir(), 'nito-site-test-'));
const buildDir = join(root, 'build');
const outside = join(root, 'outside');
const statusFile = join(root, 'status.json');
const SECRET = 'TOP-SECRET-OUTSIDE-THE-BUILD-DIR';

type Seen = {method: string; path: string; headers: Record<string, string>; body: string};
const seen: Seen[] = [];
let stub: ReturnType<typeof Bun.serve>;
let slowStub: ReturnType<typeof Bun.serve>;
let main: Running;
let slow: Running;
let down: Running;

beforeAll(async () => {
  mkdirSync(join(buildDir, '_app/immutable/chunks'), {recursive: true});
  mkdirSync(join(buildDir, 'assets'), {recursive: true});
  mkdirSync(join(buildDir, 'docs/guide'), {recursive: true});
  mkdirSync(outside, {recursive: true});
  writeFileSync(join(buildDir, 'index.html'), '<!doctype html><title>home</title>');
  writeFileSync(join(buildDir, 'docs/guide/index.html'), '<!doctype html><title>guide</title>');
  writeFileSync(join(buildDir, 'about.html'), '<!doctype html><title>about</title>');
  writeFileSync(join(buildDir, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  writeFileSync(join(buildDir, '.hidden'), 'dotfile');
  writeFileSync(join(buildDir, '_app/immutable/chunks/app.AbCd1234.js'), 'console.log(1)');
  writeFileSync(join(buildDir, 'assets/index-DiwrgTda.js'), 'console.log(2)');
  writeFileSync(join(buildDir, 'data-2026-12-21.json'), '{}');
  writeFileSync(join(buildDir, 'logo-2024-final.png'), 'png');
  writeFileSync(join(buildDir, 'Roadmap-v2-Final.pdf'), 'pdf');
  writeFileSync(join(buildDir, 'assets/big.txt'), 'lorem ipsum '.repeat(500));
  writeFileSync(join(outside, 'secret.txt'), SECRET);
  writeFileSync(join(root, 'secret-sibling.txt'), SECRET);
  symlinkSync(outside, join(buildDir, 'escape-dir'));
  symlinkSync(join(outside, 'secret.txt'), join(buildDir, 'escape-file.txt'));
  writeFileSync(statusFile, JSON.stringify({schema: 1, cities: [{city: 'x', snapshots: 3}]}));

  stub = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(req) {
      const url = new URL(req.url);
      const headers: Record<string, string> = {};
      req.headers.forEach((v, k) => { headers[k] = v; });
      seen.push({method: req.method, path: url.pathname + url.search, headers, body: await req.text()});
      if (url.pathname === '/api/teapot') return new Response('{"teapot":true}', {status: 418, headers: {'content-type': 'application/json'}});
      if (url.pathname === '/api/hops') {
        return new Response('hops', {headers: {'content-type': 'text/plain', 'keep-alive': 'timeout=5', 'proxy-authenticate': 'Basic', te: 'trailers', 'x-custom': 'kept', 'set-cookie': 'sid=1', 'content-security-policy': 'default-src *'}});
      }
      if (url.pathname === '/api/cities/') return new Response(null, {status: 307, headers: {location: `http://127.0.0.1:${stub.port}/api/cities?x=1#top`}});
      if (url.pathname === '/api/rel') return new Response(null, {status: 302, headers: {location: '/api/cities'}});
      if (url.pathname === '/api/elsewhere') return new Response(null, {status: 302, headers: {location: 'https://elsewhere.example/api/cities'}});
      if (url.pathname === '/api/echo') return Response.json({method: req.method, path: url.pathname + url.search, body: seen[seen.length - 1].body});
      return Response.json({upstream: true, path: url.pathname});
    },
  });
  slowStub = Bun.serve({port: 0, hostname: '127.0.0.1', async fetch() { await Bun.sleep(3000); return new Response('late'); }});

  const base = {buildDir, decisionFile: DECISION_FILE, statusFile};
  main = await listen(createApp({...base, pythonUrl: `http://127.0.0.1:${stub.port}`}));
  slow = await listen(createApp({...base, pythonUrl: `http://127.0.0.1:${slowStub.port}`, proxyTimeoutMs: 150}));
  down = await listen(createApp({...base, pythonUrl: `http://127.0.0.1:${await freePort()}`}));
});

afterAll(async () => {
  await Promise.all([main?.close(), slow?.close(), down?.close()]);
  await stub?.stop(true);
  await slowStub?.stop(true);
  rmSync(root, {recursive: true, force: true});
});

const SECURITY = ['content-security-policy', 'x-content-type-options', 'referrer-policy', 'cross-origin-opener-policy'];

function expectSecurityHeaders(res: Response) {
  const csp = res.headers.get('content-security-policy') ?? '';
  expect(csp).toContain("default-src 'self'");
  expect(csp).not.toContain('unsafe-inline');
  expect(csp).not.toContain('unsafe-eval');
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  expect(res.headers.get('referrer-policy')).toBe('no-referrer');
  expect(res.headers.get('cross-origin-opener-policy')).toBe('same-origin');
}

// ---------- health ----------

describe('health', () => {
  test('health returns ok', async () => {
    const res = await fetch(`${main.url}/api/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ok: true});
  });

  test('health is answered locally and rejects other methods', async () => {
    const before = seen.length;
    const res = await fetch(`${main.url}/api/health`, {method: 'POST', body: 'x'});
    expect(res.status).toBe(405);
    expect(seen.length).toBe(before); // never reached the upstream
  });
});

// ---------- static ----------

describe('static files', () => {
  test('serves index.html and assets from the build dir with long cache on hashed files and no-cache on html', async () => {
    const home = await fetch(`${main.url}/`);
    expect(home.status).toBe(200);
    expect(home.headers.get('content-type')).toContain('text/html');
    expect(home.headers.get('cache-control')).toBe('no-cache');
    expect(await home.text()).toContain('<title>home</title>');

    for (const p of ['/about', '/about.html', '/docs/guide', '/docs/guide/']) {
      const r = await fetch(`${main.url}${p}`);
      expect(r.status).toBe(200);
      expect(r.headers.get('cache-control')).toBe('no-cache');
    }

    for (const p of ['/_app/immutable/chunks/app.AbCd1234.js']) {
      const r = await fetch(`${main.url}${p}`);
      expect(r.status).toBe(200);
      expect(r.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
      expect(r.headers.get('content-type')).toContain('javascript');
    }

    // date- or version-stamped names are not hashes: never cached for a year
    for (const p of ['/data-2026-12-21.json', '/logo-2024-final.png', '/Roadmap-v2-Final.pdf', '/assets/index-DiwrgTda.js']) {
      const r = await fetch(`${main.url}${p}`);
      expect(r.status, p).toBe(200);
      const cc = r.headers.get('cache-control') ?? '';
      expect(cc, p).not.toContain('immutable');
      expect(cc, p).not.toContain('31536000');
      expect(cc, p).toBe('public, max-age=3600');
    }

    const plain = await fetch(`${main.url}/favicon.svg`);
    expect(plain.status).toBe(200);
    expect(plain.headers.get('cache-control')).not.toContain('immutable');
  });

  test('the old planner and lab URLs redirect permanently to the new routes, keeping the query', async () => {
    for (const [from, to] of [['/index.html', '/planner/'], ['/lab.html', '/lab/'], ['/lab.html?event=shift&seed=3&demand=40&step=9', '/lab/?event=shift&seed=3&demand=40&step=9'], ['/index.html?x=1', '/planner/?x=1']]) {
      for (const method of ['GET', 'HEAD']) {
        const r = await fetch(`${main.url}${from}`, {method, redirect: 'manual'});
        expect(r.status, `${method} ${from}`).toBe(301);
        expect(r.headers.get('location'), from).toBe(to);
        expect(r.headers.get('content-security-policy')).toContain("default-src 'self'");
      }
    }
    const before = seen.length;
    const post = await fetch(`${main.url}/index.html`, {method: 'POST', body: 'x'});
    expect(post.status).toBe(405);
    expect(seen.length).toBe(before);
    // nothing else is redirected: index.html under a directory is an ordinary file
    expect((await fetch(`${main.url}/docs/guide/index.html`, {redirect: 'manual'})).status).toBe(200);
  });

  test('HEAD is supported and POST outside /api is refused without touching the upstream', async () => {
    const head = await fetch(`${main.url}/`, {method: 'HEAD'});
    expect(head.status).toBe(200);
    const before = seen.length;
    const post = await fetch(`${main.url}/index.html`, {method: 'POST', body: 'x'});
    expect(post.status).toBe(405);
    expect(seen.length).toBe(before);
  });

  test('responses are gzip-compressed when the client accepts it', async () => {
    const res = await fetch(`${main.url}/assets/big.txt`, {headers: {'accept-encoding': 'gzip'}});
    expect(res.status).toBe(200);
    expect((await res.text()).startsWith('lorem ipsum')).toBe(true);
    expect(res.headers.get('content-encoding')).toBe('gzip');
  });

  test('unknown paths and dotfiles are 404', async () => {
    for (const p of ['/nope', '/nope.js', '/.hidden', '/docs/guide/missing.html']) {
      const r = await fetch(`${main.url}${p}`);
      expect(r.status).toBe(404);
    }
  });
});

describe('static traversal (review focus: never read outside build/)', () => {
  const attempts = [
    '/%2e%2e%2fsecret-sibling.txt',
    '/%2e%2e/secret-sibling.txt',
    '/..%2fsecret-sibling.txt',
    '/%2E%2E%2Fsecret-sibling.txt',
    '/assets/%2e%2e%2f%2e%2e%2fsecret-sibling.txt',
    '/..\\secret-sibling.txt',
    '/..%5csecret-sibling.txt',
    '/%2e%2e%5csecret-sibling.txt',
    '/assets/..%5c..%5csecret-sibling.txt',
    '/../secret-sibling.txt',
    '/assets/../../secret-sibling.txt',
    '/%252e%252e%252fsecret-sibling.txt',
    '/index.html%00.txt',
    '/%00',
    '/..%00/secret-sibling.txt',
    '/%c0%ae%c0%ae/secret-sibling.txt',
    '/%',
    '/%zz',
  ];

  for (const path of attempts) {
    test(`404 for ${path}`, async () => {
      const r = await raw(main.url, path);
      expect(r.text).not.toContain(SECRET);
      expect([400, 404]).toContain(r.status);
      expect(r.status).toBe(404);
    });
  }

  test('symlinks that escape the build dir are not followed (file and directory)', async () => {
    for (const p of ['/escape-file.txt', '/escape-dir/secret.txt']) {
      const r = await fetch(`${main.url}${p}`);
      expect(r.status).toBe(404);
      expect(await r.text()).not.toContain(SECRET);
    }
  });
});

// ---------- security headers ----------

describe('security headers', () => {
  test('security headers present on every response', async () => {
    const cases: Array<[string, RequestInit?]> = [
      ['/'],
      ['/assets/index-DiwrgTda.js'],
      ['/nope'],
      ['/api/health'],
      ['/api/decisions'],
      ['/api/data-status'],
      ['/api/teapot'],
      ['/api/hops'],
      ['/api/health', {method: 'POST', body: 'x'}],
      ['/api/x', {method: 'DELETE'}],
    ];
    for (const [path, init] of cases) {
      const res = await fetch(`${main.url}${path}`, init);
      for (const name of SECURITY) expect(res.headers.get(name), `${path} ${name}`).toBeTruthy();
      expectSecurityHeaders(res);
    }
    for (const p of ['/%2e%2e%2fsecret-sibling.txt', '/api/%2e%2e/admin']) {
      const r = await raw(main.url, p);
      for (const name of SECURITY) expect(r.headers[name], `${p} ${name}`).toBeTruthy();
    }
    expectSecurityHeaders(await fetch(`${down.url}/api/cities`)); // 502
    expectSecurityHeaders(await fetch(`${slow.url}/api/cities`)); // 504
    expectSecurityHeaders(await fetch(`${main.url}/api/x`, {method: 'POST', body: 'y'.repeat(70000)})); // 413
  });
});

// ---------- decisions ----------

describe('decisions', () => {
  test("decisions endpoint parses the repo's decision.md: count equals the number of '## D' headings, first n is 1", async () => {
    const source = await Bun.file(DECISION_FILE).text();
    const headings = source.split('\n').filter((l) => l.startsWith('## D')).length;
    expect(headings).toBeGreaterThanOrEqual(45);

    const res = await fetch(`${main.url}/api/decisions`);
    expect(res.status).toBe(200);
    const list = (await res.json()) as Array<Record<string, unknown>>;
    expect(list.length).toBe(headings);
    expect(list[0].n).toBe(1);
    expect(list[0].title).toBe('Research before changing code');
    expect(list[0].date).toBe('2026-12-20');
    expect(String(list[0].decision)).toStartWith('Run eight read-only research agents');
    expect(String(list[0].why)).toContain('little independent checking');
    expect(String(list[0].considered)).toContain('refactor');
    expect(String(list[0].cost)).toContain('A day of reading');
    expect(Object.keys(list[0]).sort()).toEqual(['considered', 'cost', 'date', 'decision', 'n', 'title', 'why']);

    const d08 = list.find((d) => d.n === 8)!;
    expect(d08.date).toBe('2026-12-20 21:42');
    // numbers are unique and ascending, as the log promises
    const ns = list.map((d) => d.n as number);
    expect([...ns].sort((a, b) => a - b)).toEqual(ns);
    expect(new Set(ns).size).toBe(ns.length);
    // every entry has the four fields the page shows
    for (const d of list) {
      expect(String(d.decision).length, `D${d.n} decision`).toBeGreaterThan(0);
      expect(String(d.why).length, `D${d.n} why`).toBeGreaterThan(0);
    }
  });

  test('duplicate decision number throws with the line number', () => {
    const md = ['# Log', '', '## D01 · 2026-12-20 · First', '**Decision.** a', '', '## D02 · 2026-12-20 · Second', '**Decision.** b', '', '## D02 · 2026-12-21 · Again', '**Decision.** c'].join('\n');
    expect(() => parseDecisions(md)).toThrow(/line 9/);
    expect(() => parseDecisions(md)).toThrow(/D02/);
    expect(() => parseDecisions(md)).toThrow(/duplicate/i);
  });

  test('a descending decision number throws with the line number', () => {
    const md = ['## D03 · 2026-12-20 · Three', '**Decision.** a', '## D01 · 2026-12-20 · One', '**Decision.** b'].join('\n');
    expect(() => parseDecisions(md)).toThrow(/line 3/);
    expect(() => parseDecisions(md)).toThrow(/descending|ascending/i);
  });

  test('a malformed decision heading throws with the line number', () => {
    expect(() => parseDecisions('## D01 · not a date · x\n')).toThrow(/line 1/);
    expect(() => parseDecisions('## D01 2026-12-20 x\n')).toThrow(/line 1/);
  });

  test('missing sections are empty strings, other labels and fenced headings are ignored, gaps are allowed', () => {
    const md = [
      'intro text',
      '## D01 · 2026-12-20 · Only a decision',
      '**Decision.** Do the thing.',
      'It continues here.',
      '',
      '## D05 · 2026-12-21 08:45 · [site] Tagged **title**',
      '**Why.** Because.',
      '**Evidence.** `research/x`',
      '**Cost if wrong.** Little.',
      '```',
      '## D99 · 2026-12-21 · inside a fence',
      '```',
    ].join('\n');
    const list = parseDecisions(md);
    expect(list.map((d) => d.n)).toEqual([1, 5]);
    expect(list[0]).toEqual({n: 1, date: '2026-12-20', title: 'Only a decision', decision: 'Do the thing.\nIt continues here.', why: '', considered: '', cost: ''});
    expect(list[1].title).toBe('[site] Tagged **title**');
    expect(list[1].date).toBe('2026-12-21 08:45');
    expect(list[1].decision).toBe('');
    expect(list[1].why).toBe('Because.');
    expect(list[1].cost).toStartWith('Little.');
    expect(list[1].cost).toContain('inside a fence'); // fenced text stays in its paragraph; it is not an entry
  });

  test('the endpoint redacts private repository names and local paths, as the rendered log does', async () => {
    const account = ['akrist', 'rai'].join('-'); // built at run time: no literal account name in the test
    const home = '/' + 'home';
    const media = '/' + ['run', 'media'].join('/');
    const file = join(root, 'private-decision.md');
    writeFileSync(file, [
      `## D01 · 2026-12-20 · Uses ${account}/some-private-repo`,
      `**Decision.** Pushed to \`${account}/some-private-repo\` from ${home}/someone/work/notes.md.`,
      `**Why.** See ${account}/other.`,
      `**Cost if wrong.** Read ${media}/disk/data.`,
      '',
    ].join('\n'));
    const app = await listen(createApp({buildDir, decisionFile: file, statusFile, pythonUrl: 'http://127.0.0.1:9'}));
    try {
      const body = await (await fetch(`${app.url}/api/decisions`)).text();
      expect(body).not.toContain(account);
      expect(body).not.toContain('some-private-repo');
      expect(body).not.toContain(home + '/');
      expect(body).not.toContain(media);
      expect(body).toContain('a private repository');
      expect(body).toContain('(a local path)');
    } finally {
      await app.close();
    }
  });

  test('an invalid decision.md makes the endpoint a 500 JSON error naming the line, not a crash', async () => {
    const bad = join(root, 'bad-decision.md');
    writeFileSync(bad, '## D01 · 2026-12-20 · a\n**Decision.** x\n## D01 · 2026-12-20 · b\n');
    const app = await listen(createApp({buildDir, decisionFile: bad, statusFile, pythonUrl: 'http://127.0.0.1:9'}));
    try {
      const res = await fetch(`${app.url}/api/decisions`);
      expect(res.status).toBe(500);
      const body = (await res.json()) as {error: string};
      expect(body.error).toMatch(/line 3/);
      expect(body.error).not.toContain(root); // no filesystem paths in responses
    } finally {
      await app.close();
    }
  });
});

// ---------- data status ----------

describe('data status', () => {
  test('returns the JSON snapshot', async () => {
    const res = await fetch(`${main.url}/api/data-status`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({schema: 1, cities: [{city: 'x', snapshots: 3}]});
  });

  test('re-reads the file when it changes', async () => {
    const f = join(root, 'status-changing.json');
    writeFileSync(f, '{"v":1}');
    const app = await listen(createApp({buildDir, decisionFile: DECISION_FILE, statusFile: f, pythonUrl: 'http://127.0.0.1:9'}));
    try {
      expect(await (await fetch(`${app.url}/api/data-status`)).json()).toEqual({v: 1});
      await Bun.sleep(20);
      writeFileSync(f, '{"v":2,"pad":"xxxxxxxx"}');
      expect(await (await fetch(`${app.url}/api/data-status`)).json()).toEqual({v: 2, pad: 'xxxxxxxx'});
    } finally {
      await app.close();
    }
  });

  test('the repo snapshot the Data status page uses is the default format and parses', async () => {
    const real = await listen(createApp({buildDir, decisionFile: DECISION_FILE, statusFile: REAL_STATUS, pythonUrl: 'http://127.0.0.1:9'}));
    try {
      const body = (await (await fetch(`${real.url}/api/data-status`)).json()) as {schema: number; cities: unknown[]};
      expect(body.schema).toBe(1);
      expect(body.cities.length).toBeGreaterThan(0);
    } finally {
      await real.close();
    }
  });

  test('missing snapshot is a 503 JSON error without a path', async () => {
    const app = await listen(createApp({buildDir, decisionFile: DECISION_FILE, statusFile: join(root, 'nope.json'), pythonUrl: 'http://127.0.0.1:9'}));
    try {
      const res = await fetch(`${app.url}/api/data-status`);
      expect(res.status).toBe(503);
      expect(JSON.stringify(await res.json())).not.toContain(root);
    } finally {
      await app.close();
    }
  });
});

// ---------- proxy ----------

describe('proxy', () => {
  test('proxy forwards GET and POST /api/x to a stub upstream and returns its body, status and content-type', async () => {
    seen.length = 0;
    const get = await fetch(`${main.url}/api/cities?a=1&b=two`);
    expect(get.status).toBe(200);
    expect(get.headers.get('content-type')).toContain('application/json');
    expect(await get.json()).toEqual({upstream: true, path: '/api/cities'});
    expect(seen[0].method).toBe('GET');
    expect(seen[0].path).toBe('/api/cities?a=1&b=two');

    const post = await fetch(`${main.url}/api/echo`, {method: 'POST', headers: {'content-type': 'application/json'}, body: '{"origin":"A"}'});
    expect(post.status).toBe(200);
    expect(await post.json()).toEqual({method: 'POST', path: '/api/echo', body: '{"origin":"A"}'});
    expect(seen[1].headers['content-type']).toBe('application/json');

    const teapot = await fetch(`${main.url}/api/teapot`);
    expect(teapot.status).toBe(418); // status passes through untouched
    expect(teapot.headers.get('content-type')).toContain('application/json');
    expect(await teapot.json()).toEqual({teapot: true});

    const nested = await fetch(`${main.url}/api/bengaluru/plan`, {method: 'POST', body: '{}', headers: {'content-type': 'application/json'}});
    expect((await nested.json() as {path: string}).path).toBe('/api/bengaluru/plan');

    const head = await fetch(`${main.url}/api/cities`, {method: 'HEAD'});
    expect(head.status).toBe(200);
    expect(seen[seen.length - 1].method).toBe('HEAD');
  });

  test('passes X-Nito-Refresh, never forwards cookies or Authorization', async () => {
    seen.length = 0;
    await fetch(`${main.url}/api/x`, {headers: {cookie: 'sid=abc', authorization: 'Bearer secret', 'proxy-authorization': 'Basic zzz', 'x-nito-refresh': '1', 'x-forwarded-for': '9.9.9.9'}});
    expect(seen.length).toBe(1);
    const h = seen[0].headers;
    expect(h['x-nito-refresh']).toBe('1');
    expect(h['cookie']).toBeUndefined();
    expect(h['authorization']).toBeUndefined();
    expect(h['proxy-authorization']).toBeUndefined();
    expect(h['x-forwarded-for']).toBeUndefined();
  });

  test('strips hop-by-hop response headers, cookies, and cannot override the security headers', async () => {
    const res = await fetch(`${main.url}/api/hops`);
    expect(await res.text()).toBe('hops');
    expect(res.headers.get('keep-alive')).toBeNull();
    expect(res.headers.get('proxy-authenticate')).toBeNull();
    expect(res.headers.get('te')).toBeNull();
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('x-custom')).toBe('kept');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(res.headers.get('content-security-policy')).not.toContain('*');
  });

  test("an upstream 3xx never exposes the service's address: same-service Location becomes a path, any other Location is dropped", async () => {
    const abs = await fetch(`${main.url}/api/cities/`, {redirect: 'manual'});
    expect(abs.status).toBe(307);
    expect(abs.headers.get('location')).toBe('/api/cities?x=1#top');
    const rel = await fetch(`${main.url}/api/rel`, {redirect: 'manual'});
    expect(rel.status).toBe(302);
    expect(rel.headers.get('location')).toBe('/api/cities');
    const away = await fetch(`${main.url}/api/elsewhere`, {redirect: 'manual'});
    expect(away.status).toBe(302);
    expect(away.headers.get('location')).toBeNull();
    for (const r of [abs, rel, away]) expect([...r.headers.values()].join('\n')).not.toContain(String(stub.port));
  });

  test('proxy returns 502 JSON when upstream is down and 504 after the timeout', async () => {
    const t0 = Date.now();
    const downRes = await fetch(`${down.url}/api/cities`);
    expect(downRes.status).toBe(502);
    expect(downRes.headers.get('content-type')).toContain('application/json');
    expect(await downRes.json()).toEqual({error: 'upstream unavailable'});
    expect(Date.now() - t0).toBeLessThan(2000); // a clear failure, not a hang

    const t1 = Date.now();
    const slowRes = await fetch(`${slow.url}/api/cities`);
    expect(slowRes.status).toBe(504);
    expect(slowRes.headers.get('content-type')).toContain('application/json');
    expect(await slowRes.json()).toEqual({error: 'upstream timeout'});
    const took = Date.now() - t1;
    expect(took).toBeGreaterThanOrEqual(100);
    expect(took).toBeLessThan(2000);

    const postDown = await fetch(`${down.url}/api/x/plan`, {method: 'POST', body: '{}'});
    expect(postDown.status).toBe(502);
  });

  test('proxy rejects a path outside /api and an oversized body (413)', async () => {
    seen.length = 0;
    // outside /api: never proxied (served by the static handler, so 404 here)
    for (const p of ['/apix/cities', '/cities', '/api']) {
      const r = await fetch(`${main.url}${p}`);
      expect(r.status).toBe(404);
    }
    // traversal and smuggled separators inside /api are refused before any upstream call
    for (const p of ['/api/%2e%2e/admin', '/api/a%2fb', '/api/a%5cb', '/api/a%00b', '/api/%2E%2E%2Fadmin', '/api//evil.example/x']) {
      const r = await raw(main.url, p);
      expect(r.status, p).toBe(400);
    }
    // methods other than GET/POST/HEAD
    for (const method of ['PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
      const r = await fetch(`${main.url}/api/x`, {method});
      expect(r.status, method).toBe(405);
      expect(r.headers.get('allow')).toBe('GET, POST, HEAD');
    }
    expect(seen.length).toBe(0);

    // body limit: declared length, and a chunked body with no length
    const declared = await fetch(`${main.url}/api/x`, {method: 'POST', body: 'y'.repeat(64 * 1024 + 1)});
    expect(declared.status).toBe(413);
    const chunk = new Uint8Array(16 * 1024).fill(97);
    const streamed = await fetch(`${main.url}/api/x`, {
      method: 'POST',
      body: new ReadableStream({
        start(c) { for (let i = 0; i < 5; i++) c.enqueue(chunk); c.close(); },
      }),
      duplex: 'half',
    } as RequestInit);
    expect(streamed.status).toBe(413);
    expect(seen.length).toBe(0);

    // exactly at the limit is accepted
    const ok = await fetch(`${main.url}/api/echo`, {method: 'POST', body: 'y'.repeat(64 * 1024)});
    expect(ok.status).toBe(200);
  });
});

// ---------- the start-up audit of the build folder ----------

describe('start-up audit of the build folder', () => {
  const make = (dir: string, warn: (m: string) => void) => createApp({buildDir: dir, decisionFile: DECISION_FILE, statusFile, pythonUrl: 'http://127.0.0.1:9', warn});

  test('a build folder that does not exist yet is tolerated, with one warning that says what to run', () => {
    const warnings: string[] = [];
    expect(() => make(join(root, 'never-built'), (m) => warnings.push(m))).not.toThrow();
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('bun run build');
  });

  test('until the folder exists the site answers 503, then serves it without a restart', async () => {
    const dir = join(root, 'built-later');
    const app = await listen(make(dir, () => {}));
    try {
      const before = await fetch(`${app.url}/`);
      expect(before.status).toBe(503);
      expect(JSON.stringify(await before.json())).not.toContain(root);
      mkdirSync(dir);
      writeFileSync(join(dir, 'index.html'), '<!doctype html><title>built</title>');
      const after = await fetch(`${app.url}/`);
      expect(after.status).toBe(200);
      expect(await after.text()).toContain('built');
    } finally {
      await app.close();
    }
  });

  test('any other error is not swallowed: a build "folder" that is a file fails at start', () => {
    const file = join(root, 'a-file-not-a-folder');
    writeFileSync(file, 'x');
    expect(() => make(file, () => {})).toThrow(/ENOTDIR/);
  });

  test('a folder with an unreadable subfolder fails at start (not silently skipped)', () => {
    if (process.getuid?.() === 0) return; // root can read anything
    const dir = join(root, 'half-readable');
    mkdirSync(join(dir, 'locked'), {recursive: true});
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>x</title>');
    chmodSync(join(dir, 'locked'), 0o000);
    try {
      expect(() => make(dir, () => {})).toThrow(/EACCES/);
    } finally {
      chmodSync(join(dir, 'locked'), 0o755);
    }
  });
});
