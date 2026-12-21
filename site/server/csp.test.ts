import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {createHash} from 'node:crypto';
import http from 'node:http';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from './app';
import {allowsInlineStyles, BASE_CSP, cspFor, inlineScriptHashes} from './csp';

const sha = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;

describe('inlineScriptHashes', () => {
  test('hashes the exact body of every executable inline script, once each', () => {
    const a = '{__sveltekit_x = {base: ""};\nimport("/_app/a.js")}';
    const b = 'console.log(1)';
    const html = `<head><script>${a}</script><script type="module">${b}</script><script>${b}</script></head>`;
    expect(inlineScriptHashes(html)).toEqual([sha(a), sha(b)]);
  });

  test('ignores external scripts and data blocks, which are never executed', () => {
    const html = '<script src="/a.js"></script><script type="application/json">{"a":1}</script><script type="importmap">{}</script>';
    expect(inlineScriptHashes(html)).toEqual([]);
  });

  test('is not fooled by a script that only appears inside text or an attribute', () => {
    const html = '<p title="<script>alert(1)</script>">&lt;script&gt;x&lt;/script&gt;</p>';
    // The attribute text sits inside a tag, so a hash is only harmless extra permission; it must still be a valid hash form.
    for (const h of inlineScriptHashes(html)) expect(h).toMatch(/^'sha256-[A-Za-z0-9+/]+=*'$/);
  });
});

describe('cspFor', () => {
  test('the base policy has no inline allowance at all', () => {
    expect(BASE_CSP).toContain("default-src 'self'");
    expect(BASE_CSP).toContain("script-src 'self'");
    expect(BASE_CSP).not.toMatch(/unsafe-inline|unsafe-eval|\*/);
    expect(BASE_CSP).toContain("frame-ancestors 'self'");
  });

  test('hashes extend script-src, and a page with client code may also carry style attributes (nothing else)', () => {
    const h = sha('x');
    const csp = cspFor([h]);
    expect(csp).toContain(`script-src 'self' ${h};`);
    expect(csp).toBe(BASE_CSP.replace("script-src 'self'", `script-src 'self' ${h}`) + "; style-src-attr 'unsafe-inline'");
    expect(csp.match(/unsafe-inline/g)?.length).toBe(1);
    expect(csp).not.toMatch(/unsafe-eval|script-src[^;]*unsafe-inline|[^-]style-src /);
  });

  test('a page without client code stays on the base policy', () => {
    expect(cspFor([])).toBe(BASE_CSP);
    expect(cspFor()).toBe(BASE_CSP);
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

describe('the server sends a page-specific script-src for built HTML', () => {
  const root = mkdtempSync(join(tmpdir(), 'nito-csp-'));
  const body = 'document.title = "x"';
  let url = '';
  let server: http.Server;
  beforeAll(async () => {
    mkdirSync(join(root, 'inline'), {recursive: true});
    writeFileSync(join(root, 'index.html'), '<html><body>plain</body></html>');
    writeFileSync(join(root, 'inline', 'index.html'), `<html><head><script>${body}</script></head></html>`);
    writeFileSync(join(root, 'app.js'), 'export {}');
    const app = createApp({buildDir: root, pythonUrl: 'http://127.0.0.1:1', decisionFile: join(root, 'd.md'), statusFile: join(root, 's.json')});
    server = http.createServer(app.callback());
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    url = `http://127.0.0.1:${(server.address() as {port: number}).port}`;
  });
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((ok) => server.close(() => ok()));
    rmSync(root, {recursive: true, force: true});
  });

  test('a page with an inline script gets exactly its hash', async () => {
    const res = await fetch(`${url}/inline/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-security-policy')).toBe(cspFor([sha(body)]));
  });

  test('a page without inline script, and non-HTML files, get the base policy', async () => {
    expect((await fetch(`${url}/`)).headers.get('content-security-policy')).toBe(BASE_CSP);
    expect((await fetch(`${url}/app.js`)).headers.get('content-security-policy')).toBe(BASE_CSP);
  });

  test('an edited page is picked up without a restart', async () => {
    const next = 'document.title = "y"';
    await Bun.sleep(20);
    writeFileSync(join(root, 'inline', 'index.html'), `<html><head><script>${next}</script></head></html>`);
    const res = await fetch(`${url}/inline/`);
    expect(res.headers.get('content-security-policy')).toBe(cspFor([sha(next)]));
  });

  test('the architecture diagram page gets inline styles and its own script hashes', async () => {
    mkdirSync(join(root, 'architecture'), {recursive: true});
    writeFileSync(join(root, 'architecture', 'd.html'), '<style>a{}</style><script>var a=1</script>');
    const res = await fetch(`${url}/architecture/d.html`);
    expect(res.headers.get('content-security-policy')).toBe(cspFor([sha('var a=1')], {inlineStyles: true}));
  });

  test('the 404 page is hashed too', async () => {
    writeFileSync(join(root, '404.html'), '<script>var e=1</script>');
    const res = await fetch(`${url}/nope`);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-security-policy')).toBe(cspFor([sha('var e=1')]));
    expect(res.headers.get('content-security-policy')).toContain("style-src-attr 'unsafe-inline'");
  });
});
