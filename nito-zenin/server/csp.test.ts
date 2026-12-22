import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {createHash} from 'node:crypto';
import http from 'node:http';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from './app';
import {allowsInlineStyles, allowsTiles, auditBuild, BASE_CSP, cspFor, TILE_HOSTS, INLINE_SCRIPT_ALLOWLIST, inlineScriptHashes, inlineScripts, isFramedDocument} from './csp';

const sha = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;
const LOG = 'docs/decision-log/index.html';

describe('inlineScripts / inlineScriptHashes', () => {
  test('hashes the exact body of every executable inline script, once each', () => {
    const a = '{__sveltekit_x = {base: ""};\nimport("/_app/a.js")}';
    const b = 'console.log(1)';
    const html = `<head><script>${a}</script><script type="module">${b}</script><script>${b}</script></head>`;
    expect(inlineScripts(html)).toEqual([a, b, b]);
    expect(inlineScriptHashes(html)).toEqual([sha(a), sha(b)]);
  });

  test('ignores external scripts and data blocks, which are never executed', () => {
    const html = '<script src="/a.js"></script><script type="application/json">{"a":1}</script><script type="importmap">{}</script>';
    expect(inlineScripts(html)).toEqual([]);
    expect(inlineScriptHashes(html)).toEqual([]);
  });

  test('is not fooled by a script that only appears inside text or an attribute', () => {
    const html = '<p title="<script>alert(1)</script>">&lt;script&gt;x&lt;/script&gt;</p>';
    for (const h of inlineScriptHashes(html)) expect(h).toMatch(/^'sha256-[A-Za-z0-9+/]+=*'$/);
  });
});

describe('cspFor', () => {
  test('the base policy has no inline allowance at all and forbids framing', () => {
    expect(BASE_CSP).toContain("default-src 'self'");
    expect(BASE_CSP).toContain("script-src 'self'");
    expect(BASE_CSP).not.toMatch(/unsafe-inline|unsafe-eval|\*/);
    expect(BASE_CSP).toContain("frame-ancestors 'none'");
    expect(BASE_CSP).not.toContain("frame-ancestors 'self'");
  });

  test('hashes extend script-src, and a page with client code may also carry style attributes (nothing else)', () => {
    const h = sha('x');
    const csp = cspFor([h]);
    expect(csp).toContain(`script-src 'self' ${h};`);
    expect(csp).toBe(BASE_CSP.replace("script-src 'self'", `script-src 'self' ${h}`) + "; style-src-attr 'unsafe-inline'");
    expect(csp.match(/unsafe-inline/g)?.length).toBe(1);
    expect(csp).not.toMatch(/unsafe-eval|script-src[^;]*unsafe-inline|[^-]style-src /);
    expect(csp).toContain("frame-ancestors 'none'");
  });

  test('a page without client code stays on the base policy', () => {
    expect(cspFor([])).toBe(BASE_CSP);
    expect(cspFor()).toBe(BASE_CSP);
  });

  test("only a framed document gets frame-ancestors 'self'", () => {
    const csp = cspFor([], {framed: true});
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).not.toContain("frame-ancestors 'none'");
    expect(csp).toBe(BASE_CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'"));
    expect(isFramedDocument('architecture/target-architecture.html')).toBe(true);
    for (const p of ['index.html', LOG, 'docs/architecture/index.html', '404.html', 'architecture/other.html']) expect(isFramedDocument(p), p).toBe(false);
  });

  test('only the standalone architecture diagram may use inline styles, and scripts stay hashed there', () => {
    expect(allowsInlineStyles('architecture/target-architecture.html')).toBe(true);
    for (const p of ['index.html', 'docs/architecture/index.html', 'docs/x/architecture/index.html', '_app/immutable/a.js']) expect(allowsInlineStyles(p), p).toBe(false);
    const csp = cspFor([sha('x')], {inlineStyles: true});
    expect(csp).toContain("style-src 'self' 'unsafe-inline'; font-src 'self' data:");
    expect(csp).not.toContain('style-src-attr');
    expect(csp).toMatch(/script-src 'self' 'sha256-[^']+';/);
    expect(csp).not.toMatch(/script-src[^;]*unsafe-/);
  });
});

describe('the planner and the lab (client code, a map, same-origin fetches)', () => {
  const h = sha('boot');
  test('the base policy states connect-src and loosens nothing', () => {
    expect(BASE_CSP).toContain("connect-src 'self'");
    expect(BASE_CSP).toContain("img-src 'self' data: blob:");
    expect(BASE_CSP).not.toMatch(/https?:|\*/);
  });

  test('only the planner map gets the one tile host in img-src, and that is the only difference', () => {
    expect(TILE_HOSTS).toEqual(['https://tile.openstreetmap.org']);
    const plain = cspFor([h]);
    const tiles = cspFor([h], {tiles: true});
    expect(tiles).toContain("img-src 'self' data: blob: https://tile.openstreetmap.org;");
    expect(tiles.replace(' https://tile.openstreetmap.org', '')).toBe(plain);
    expect(tiles).toContain("connect-src 'self'");
    expect(tiles).not.toMatch(/connect-src[^;]*https?:/);
    expect(tiles).not.toMatch(/script-src[^;]*unsafe-|default-src[^;]*https?:|unsafe-eval|\*/);
    expect(tiles.match(/unsafe-inline/g)?.length).toBe(1); // style-src-attr only, as for every page with client code
    expect(allowsTiles('planner/index.html')).toBe(true);
    for (const p of ['lab/index.html', 'index.html', LOG, 'planner/other.html', 'docs/planner/index.html']) expect(allowsTiles(p), p).toBe(false);
  });

  test('without a verified inline script there is no tile host either', () => {
    expect(cspFor([], {tiles: true})).toBe(BASE_CSP);
  });

  test('a page that is not the planner never gets the tile host, even with client code', () => {
    expect(cspFor([h])).not.toContain('tile.openstreetmap.org');
    expect(cspFor([h], {framed: true})).not.toContain('tile.openstreetmap.org');
  });
});

describe('the script allowlist fails closed', () => {
  test('lists only the decision log, the planner, the lab and the standalone architecture document, each with a reason and a pinned count', () => {
    expect(Object.keys(INLINE_SCRIPT_ALLOWLIST).sort()).toEqual(['architecture/target-architecture.html', LOG, 'lab/index.html', 'planner/index.html']);
    expect(INLINE_SCRIPT_ALLOWLIST[LOG].scripts).toBe(1);
    expect(INLINE_SCRIPT_ALLOWLIST['planner/index.html'].scripts).toBe(1);
    expect(INLINE_SCRIPT_ALLOWLIST['lab/index.html'].scripts).toBe(1);
    for (const [path, e] of Object.entries(INLINE_SCRIPT_ALLOWLIST)) {
      expect(e.reason.length, path).toBeGreaterThan(30);
      expect(e.scripts, path).toBeGreaterThan(0);
    }
  });

  test('auditBuild reports a non-allowlisted page, an allowlisted page with a different count, and nothing else', () => {
    const root = mkdtempSync(join(tmpdir(), 'nito-audit-'));
    try {
      mkdirSync(join(root, 'docs', 'decision-log'), {recursive: true});
      mkdirSync(join(root, 'docs', 'extra'), {recursive: true});
      writeFileSync(join(root, 'index.html'), '<p>no script</p><script src="/a.js"></script><script type="application/json">{}</script>');
      writeFileSync(join(root, LOG), '<script>a()</script>');
      writeFileSync(join(root, 'docs', 'extra', 'index.html'), '<script>evil()</script><script>evil2()</script>');
      expect(auditBuild(root)).toEqual([expect.stringMatching(/^docs\/extra\/index\.html: 2 inline scripts, not allowlisted/)]);
      writeFileSync(join(root, LOG), '<script>a()</script><script>b()</script>');
      expect(auditBuild(root).map((m) => m.split(':')[0]).sort()).toEqual([LOG, 'docs/extra/index.html']);
      expect(auditBuild(root).find((m) => m.startsWith(LOG))).toMatch(/expected 1/);
    } finally {
      rmSync(root, {recursive: true, force: true});
    }
  });
});

describe('the server sends a page-specific script-src for built HTML', () => {
  const root = mkdtempSync(join(tmpdir(), 'nito-csp-'));
  const body = 'document.title = "x"';
  const warnings: string[] = [];
  let url = '';
  let server: http.Server;
  beforeAll(async () => {
    mkdirSync(join(root, 'docs', 'decision-log'), {recursive: true});
    mkdirSync(join(root, 'docs', 'sneaky'), {recursive: true});
    writeFileSync(join(root, 'index.html'), '<html><body>plain</body></html>');
    writeFileSync(join(root, LOG), `<html><head><script>${body}</script></head></html>`);
    writeFileSync(join(root, 'docs', 'sneaky', 'index.html'), '<html><head><script>steal()</script></head></html>');
    writeFileSync(join(root, 'app.js'), 'export {}');
    const app = createApp({buildDir: root, pythonUrl: 'http://127.0.0.1:1', decisionFile: join(root, 'd.md'), statusFile: join(root, 's.json'), warn: (m) => warnings.push(m)});
    server = http.createServer(app.callback());
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    url = `http://127.0.0.1:${(server.address() as {port: number}).port}`;
  });
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((ok) => server.close(() => ok()));
    rmSync(root, {recursive: true, force: true});
  });

  test('the allowlisted decision-log page gets exactly its hash', async () => {
    const res = await fetch(`${url}/docs/decision-log/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-security-policy')).toBe(cspFor([sha(body)]));
  });

  test('an inline script in a page that is not allowlisted gets no hash, and the server warned at start', async () => {
    const res = await fetch(`${url}/docs/sneaky/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-security-policy')).toBe(BASE_CSP);
    expect(res.headers.get('content-security-policy')).not.toContain('sha256');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/^csp: docs\/sneaky\/index\.html: 1 inline script, not allowlisted/);
  });

  test('a page without inline script, and non-HTML files, get the base policy (framing forbidden)', async () => {
    for (const p of ['/', '/app.js']) {
      const csp = (await fetch(`${url}${p}`)).headers.get('content-security-policy');
      expect(csp, p).toBe(BASE_CSP);
      expect(csp, p).toContain("frame-ancestors 'none'");
    }
  });

  test('an edit that adds a second script to the allowlisted page is no longer hashed (no restart needed)', async () => {
    await Bun.sleep(20);
    writeFileSync(join(root, LOG), `<script>${body}</script><script>injected()</script>`);
    const res = await fetch(`${url}/docs/decision-log/`);
    expect(res.headers.get('content-security-policy')).toBe(BASE_CSP);
  });

  test('an edit that changes the allowlisted script is picked up', async () => {
    const next = 'document.title = "y"';
    await Bun.sleep(20);
    writeFileSync(join(root, LOG), `<html><head><script>${next}</script></head></html>`);
    const res = await fetch(`${url}/docs/decision-log/`);
    expect(res.headers.get('content-security-policy')).toBe(cspFor([sha(next)]));
  });

  test('the architecture document gets inline styles, framing by this site and its hashes only when its script count matches', async () => {
    mkdirSync(join(root, 'architecture'), {recursive: true});
    const n = INLINE_SCRIPT_ALLOWLIST['architecture/target-architecture.html'].scripts;
    const scripts = Array.from({length: n}, (_, i) => `<script>var a${i}=1</script>`).join('');
    writeFileSync(join(root, 'architecture', 'target-architecture.html'), `<style>a{}</style>${scripts}`);
    const res = await fetch(`${url}/architecture/target-architecture.html`);
    const csp = res.headers.get('content-security-policy')!;
    expect(csp).toBe(cspFor(Array.from({length: n}, (_, i) => sha(`var a${i}=1`)), {inlineStyles: true, framed: true}));
    expect(csp).toContain("frame-ancestors 'self'");
    writeFileSync(join(root, 'architecture', 'target-architecture.html'), `<style>a{}</style>${scripts}<script>extra()</script>`);
    await Bun.sleep(20);
    const bad = (await fetch(`${url}/architecture/target-architecture.html`)).headers.get('content-security-policy')!;
    expect(bad).not.toContain('sha256');
    expect(bad).toContain("frame-ancestors 'self'");
  });

  test('the 404 page is never hashed: it has no allowlist entry', async () => {
    writeFileSync(join(root, '404.html'), '<script>var e=1</script>');
    const res = await fetch(`${url}/nope`);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-security-policy')).toBe(BASE_CSP);
  });
});

describe('the server sends the planner and lab policies', () => {
  const root = mkdtempSync(join(tmpdir(), 'nito-csp-apps-'));
  const planner = 'window.boot("planner")', lab = 'window.boot("lab")';
  let url = '';
  let server: http.Server;
  beforeAll(async () => {
    for (const d of ['planner', 'lab', 'other']) mkdirSync(join(root, d), {recursive: true});
    writeFileSync(join(root, 'planner', 'index.html'), `<html><head><script>${planner}</script></head></html>`);
    writeFileSync(join(root, 'lab', 'index.html'), `<html><head><script>${lab}</script></head></html>`);
    writeFileSync(join(root, 'other', 'index.html'), `<html><head><script>${planner}</script></head></html>`);
    const app = createApp({buildDir: root, pythonUrl: 'http://127.0.0.1:1', decisionFile: join(root, 'd.md'), statusFile: join(root, 's.json'), warn: () => {}});
    server = http.createServer(app.callback());
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    url = `http://127.0.0.1:${(server.address() as {port: number}).port}`;
  });
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((ok) => server.close(() => ok()));
    rmSync(root, {recursive: true, force: true});
  });

  test('/planner/ gets its own hash and the tile host; /lab/ gets its hash and no tile host', async () => {
    const p = (await fetch(`${url}/planner/`)).headers.get('content-security-policy');
    expect(p).toBe(cspFor([sha(planner)], {tiles: true}));
    expect(p).toContain('https://tile.openstreetmap.org');
    const l = (await fetch(`${url}/lab/`)).headers.get('content-security-policy');
    expect(l).toBe(cspFor([sha(lab)]));
    expect(l).not.toContain('tile.openstreetmap.org');
    expect(l).toContain("connect-src 'self'");
  });

  test('the same script anywhere else is not hashed and gets no tile host', async () => {
    const o = (await fetch(`${url}/other/`)).headers.get('content-security-policy');
    expect(o).toBe(BASE_CSP);
    expect(o).not.toContain('sha256');
    expect(o).not.toContain('tile.openstreetmap.org');
  });

  test('a second inline script in the planner page is dropped (fails closed) and the tile host goes with the hash', async () => {
    await Bun.sleep(20);
    writeFileSync(join(root, 'planner', 'index.html'), `<script>${planner}</script><script>injected()</script>`);
    const p = (await fetch(`${url}/planner/`)).headers.get('content-security-policy');
    expect(p).not.toContain('sha256');
    expect(p).not.toContain('tile.openstreetmap.org');
    expect(p).toBe(BASE_CSP);
  });
});
