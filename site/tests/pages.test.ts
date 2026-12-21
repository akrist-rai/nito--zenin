// The built site: every page prerendered, accessible, base-path safe, readable without script, and served under the
// strict CSP. Two scratch builds (no base, and BASE_PATH=/nito--zenin as on GitHub Pages) are made once for the file;
// they never touch build/ or src/lib/generated/.
import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {createHash} from 'node:crypto';
import http from 'node:http';
import {existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {createApp} from '../server/app';
import {auditBuild, cspFor, INLINE_SCRIPT_ALLOWLIST, inlineScriptHashes, inlineScripts} from '../server/csp';
import {repo, site} from './helpers';

type Built = {root: string; dir: string; pages: {slug: string; title: string; decisionIds: string[]}[]};
const BASE = '/nito--zenin';
const scratch = mkdtempSync(join(tmpdir(), 'nito-pages-'));
const work: string[] = [scratch];
afterAll(() => { for (const d of work) rmSync(d, {recursive: true, force: true}); });

function build(name: string, base: string): Built {
  const root = join(scratch, name);
  const env = {...process.env, BASE_PATH: base, NITO_GENERATED_DIR: join(root, 'generated'), NITO_BUILD_DIR: join(root, 'build'), NITO_KIT_DIR: join(scratch, '.svelte-kit-' + name), NUMBERS_SOURCE_ROOT: ''};
  const kit = join(site, '.svelte-kit-' + name);
  work.push(kit);
  const content = Bun.spawnSync([process.execPath, resolve(site, 'scripts/build-content.ts'), '--out', env.NITO_GENERATED_DIR], {cwd: site, env});
  if (content.exitCode !== 0) throw new Error('build-content failed: ' + content.stderr.toString());
  const r = Bun.spawnSync([process.execPath, resolve(site, 'scripts/build-site.ts')], {cwd: site, env: {...env, NITO_KIT_DIR: kit}});
  if (r.exitCode !== 0) throw new Error('site build failed:\n' + r.stdout.toString() + r.stderr.toString());
  const pages = JSON.parse(readFileSync(join(env.NITO_GENERATED_DIR, 'pages.json'), 'utf8'));
  return {root, dir: env.NITO_BUILD_DIR, pages};
}

let plain: Built;
let based: Built;
beforeAll(() => {
  plain = build('plain', '');
  based = build('based', BASE);
}, 240_000);

const htmlOf = (b: Built, slug: string) => readFileSync(join(b.dir, slug === 'index' ? 'index.html' : `docs/${slug}/index.html`), 'utf8');
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

describe('every page is prerendered', () => {
  test('home and /docs/<slug>/ exist for every slug, with exactly one h1', () => {
    expect(plain.pages.length).toBeGreaterThanOrEqual(27);
    for (const p of plain.pages) {
      const html = htmlOf(plain, p.slug);
      expect(count(html, /<h1[\s>]/g), p.slug).toBe(1);
      expect(html, p.slug).toContain(`<title>`);
      expect(html, p.slug).toMatch(/<html lang="en"/);
    }
    expect(existsSync(join(plain.dir, '404.html'))).toBe(true);
  });

  test('every image and every inline svg role=img has a text alternative', () => {
    for (const p of plain.pages) {
      const html = htmlOf(plain, p.slug);
      for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) expect(tag, p.slug).toMatch(/\salt="[^"]+"/);
      for (const [tag] of html.matchAll(/<svg\b[^>]*role="img"[^>]*>/g)) expect(tag, p.slug).toMatch(/aria-label="[^"]+"|aria-labelledby="[^"]+"/);
      for (const [tag] of html.matchAll(/<iframe\b[^>]*>/g)) expect(tag, p.slug).toMatch(/\stitle="[^"]+"/);
    }
  });

  test('no guide page except the decision log contains a <script> tag, and no __data.json is written', () => {
    for (const p of plain.pages.filter((x) => x.slug !== 'decision-log')) expect(htmlOf(plain, p.slug), p.slug).not.toMatch(/<script/i);
    const files: string[] = [];
    const walk = (d: string) => readdirSync(d, {withFileTypes: true}).forEach((e) => (e.isDirectory() ? walk(join(d, e.name)) : files.push(e.name)));
    walk(plain.dir);
    expect(files).not.toContain('__data.json');
  });
});

describe('inline scripts, per file (BASE_PATH build)', () => {
  const htmlFiles = (dir: string, prefix = ''): string[] =>
    readdirSync(dir, {withFileTypes: true}).flatMap((e) => (e.isDirectory() ? htmlFiles(join(dir, e.name), prefix + e.name + '/') : /\.html?$/.test(e.name) ? [prefix + e.name] : []));

  test('the decision log has exactly one inline script, the architecture document its pinned count, every other file none', () => {
    const counts = Object.fromEntries(htmlFiles(based.dir).map((f) => [f, inlineScripts(readFileSync(join(based.dir, f), 'utf8')).length]));
    const expected: Record<string, number> = {};
    for (const f of Object.keys(counts)) expected[f] = INLINE_SCRIPT_ALLOWLIST[f]?.scripts ?? 0;
    expect(counts['docs/decision-log/index.html']).toBe(1);
    expect(counts['architecture/target-architecture.html']).toBe(INLINE_SCRIPT_ALLOWLIST['architecture/target-architecture.html'].scripts);
    expect(Object.keys(counts).length).toBeGreaterThanOrEqual(29);
    expect(counts).toEqual(expected);
    expect(Object.entries(counts).filter(([, n]) => n > 0).map(([f]) => f).sort()).toEqual(['architecture/target-architecture.html', 'docs/decision-log/index.html']);
  });

  test('the server audit of both real builds finds nothing to warn about', () => {
    expect(auditBuild(based.dir)).toEqual([]);
    expect(auditBuild(plain.dir)).toEqual([]);
  });
});

describe('the header, footer and previous/next links', () => {
  test('the header lists the guide in the old order and marks the current page', () => {
    const html = htmlOf(plain, 'scoreboard');
    const nav = html.match(/<nav aria-label="Primary">([\s\S]*?)<\/nav>/)![1];
    const links = [...nav.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
    expect(links).toEqual([
      ['/docs/big-picture/', 'big picture'], ['/docs/scoreboard/', 'scoreboard'], ['/docs/findings/', 'findings'], ['/docs/evidence/', 'evidence'],
      ['/docs/essays/', 'essays'], ['/docs/route-lab/', 'route lab'], ['/docs/decision-log/', 'decisions'], ['/docs/trip-planner/', 'planner'],
    ]);
    expect(nav).toMatch(/<a href="\/docs\/scoreboard\/" aria-current="page">/);
  });

  test('the footer says what the status chips mean and names no account', () => {
    const html = htmlOf(plain, 'findings');
    const footer = html.match(/<footer[\s\S]*?<\/footer>/)![0];
    expect(footer).toContain('Every number is tagged measured, simulated, assumed, unproven or not built.');
    expect(footer).not.toMatch(/akrist|github\.com/i);
    // The "All pages" index is derived from pages.json: every page appears once, grouped.
    for (const p of plain.pages.filter((x) => x.slug !== 'index')) expect(footer, p.slug).toContain(`href="/docs/${p.slug}/"`);
  });

  test('previous and next follow the reading order and the first page follows the home page', () => {
    const order = plain.pages.filter((p) => p.slug !== 'index');
    const mid = order[3];
    const html = htmlOf(plain, mid.slug);
    expect(html).toContain(`href="/docs/${order[2].slug}/"`);
    expect(html).toMatch(new RegExp(`class="post-nav"[\\s\\S]*href="/docs/${order[4].slug}/"`));
    expect(htmlOf(plain, 'index')).toMatch(new RegExp(`class="post-nav"[\\s\\S]*href="/docs/${order[0].slug}/"`));
  });
});

describe('the base path', () => {
  test('no href, src or action starts with "/" unless it starts with the base (BASE_PATH=/nito--zenin)', () => {
    const bad: string[] = [];
    for (const p of based.pages) {
      const html = htmlOf(based, p.slug);
      for (const [, url] of html.matchAll(/\b(?:href|src|action)="([^"]*)"/g)) {
        if (url.startsWith('/') && !url.startsWith('//') && url !== BASE && !url.startsWith(BASE + '/')) bad.push(`${p.slug}: ${url}`);
      }
      // The bootstrap script (decision log) must also load from under the base.
      for (const [, url] of html.matchAll(/import\("([^"]+)"\)/g)) if (!url.startsWith(BASE + '/')) bad.push(`${p.slug}: import ${url}`);
    }
    expect(bad).toEqual([]);
  });

  test('stylesheets and fonts are found under the base', () => {
    const css = readdirSync(join(based.dir, '_app/immutable/assets')).filter((f) => f.endsWith('.css'));
    expect(css.length).toBeGreaterThan(0);
    const text = css.map((f) => readFileSync(join(based.dir, '_app/immutable/assets', f), 'utf8')).join('\n');
    expect(text).toMatch(new RegExp(`url\\(${BASE}/fonts/patrick-hand-latin-400-normal\\.woff2\\)`));
    expect(text).not.toMatch(/url\(\/fonts\//);
    expect(existsSync(join(based.dir, 'fonts/patrick-hand-latin-400-normal.woff2'))).toBe(true);
    expect(existsSync(join(based.dir, 'fonts/LICENSES.md'))).toBe(true);
  });

  test('without a base the same output uses root-relative paths', () => {
    expect(htmlOf(plain, 'index')).toMatch(/href="\/_app\/immutable\/assets\/[^"]+\.css"/);
  });
});

describe('the decision log', () => {
  const log = readFileSync(join(repo, 'decision.md'), 'utf8');
  const ids = [...log.matchAll(/^## (D\d{2,}) ·/gm)].map((m) => m[1]);

  test('lists every decision in decision.md with a working #D<nn> anchor', () => {
    expect(ids.length).toBeGreaterThanOrEqual(50);
    const html = htmlOf(plain, 'decision-log');
    for (const id of ids) {
      expect(html, id).toContain(`<tr class="dec" id="${id}"`);
      expect(html, id).toContain(`href="#${id}"`);
    }
    expect(count(html, /<tr class="dec"/g)).toBe(ids.length);
  });

  test('the whole table is in the HTML (readable without script) and no row is hidden', () => {
    const html = htmlOf(plain, 'decision-log');
    expect(html).not.toMatch(/<tr class="dec"[^>]*\bhidden/);
    expect(html).toContain('Cost if wrong');
    expect(html).toMatch(/<details><summary>Full entry/);
  });

  test('the theme filters are real buttons, hidden until script runs', () => {
    const html = htmlOf(plain, 'decision-log');
    const buttons = [...html.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]);
    expect(buttons.length).toBeGreaterThanOrEqual(4);
    for (const b of buttons) expect(b).toMatch(/type="button"/);
    expect(buttons[0]).toMatch(/aria-pressed="true"/);
    expect(html).toMatch(/<fieldset class="dec-filter"[^>]*\bhidden/);
    expect(html).toMatch(/All \(\d+\)/);
  });

  test('other pages cite decisions with links that reach those anchors', () => {
    const cited = plain.pages.filter((p) => p.decisionIds.length);
    expect(cited.length).toBeGreaterThan(5);
    for (const p of cited) for (const id of p.decisionIds) expect(htmlOf(plain, p.slug), `${p.slug} ${id}`).toContain(`/docs/decision-log/#${id}"`);
  });
});

describe('served by the Koa app under the strict CSP', () => {
  let server: http.Server;
  let url = '';
  beforeAll(async () => {
    const app = createApp({buildDir: plain.dir, pythonUrl: 'http://127.0.0.1:1', decisionFile: join(repo, 'decision.md'), statusFile: join(plain.root, 'none.json')});
    server = http.createServer(app.callback());
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    url = `http://127.0.0.1:${(server.address() as {port: number}).port}`;
  });
  afterAll(async () => { server.closeAllConnections(); await new Promise<void>((ok) => server.close(() => ok())); });

  test('the decision log gets exactly the hashes of its inline scripts; a doc page needs none', async () => {
    const res = await fetch(`${url}/docs/decision-log/`);
    const html = await res.text();
    const hashes = inlineScriptHashes(html);
    expect(hashes.length).toBeGreaterThanOrEqual(1);
    const csp = res.headers.get('content-security-policy')!;
    expect(csp).toBe(cspFor(hashes));
    for (const h of hashes) expect(csp).toContain(h);
    expect(csp).not.toMatch(/unsafe-eval|script-src[^;]*unsafe-inline/);
    // Recompute independently of the server code.
    for (const [, body] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) expect(csp).toContain(`'sha256-${createHash('sha256').update(body).digest('base64')}'`);

    const doc = await fetch(`${url}/docs/scoreboard/`);
    expect(doc.headers.get('content-security-policy')).toBe(cspFor([]));
    expect(doc.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  test("the standalone architecture document may be framed by this site; no guide page may", async () => {
    const arch = await fetch(`${url}/architecture/target-architecture.html`);
    const csp = arch.headers.get('content-security-policy')!;
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toMatch(/script-src 'self' 'sha256-[^']+' 'sha256-[^']+';/);
    for (const p of plain.pages) {
      const res = await fetch(`${url}${p.slug === 'index' ? '/' : `/docs/${p.slug}/`}`);
      expect(res.headers.get('content-security-policy'), p.slug).toContain("frame-ancestors 'none'");
    }
  });

  test('no built page uses an inline style, an inline event handler or a javascript: url', () => {
    for (const p of plain.pages) {
      const html = htmlOf(plain, p.slug);
      expect(html, p.slug).not.toMatch(/\sstyle="/);
      expect(html, p.slug).not.toMatch(/<style[\s>]/);
      expect(html, p.slug).not.toMatch(/\son[a-z]+="/);
      expect(html, p.slug).not.toMatch(/href="javascript:/i);
    }
  });

  test('the 404 page is served with status 404', async () => {
    const res = await fetch(`${url}/docs/nope/`);
    expect(res.status).toBe(404);
    expect(await res.text()).toContain('Page not found');
  });

  test('assets are served with the right cache policy', async () => {
    const html = htmlOf(plain, 'index');
    const css = html.match(/href="(\/_app\/immutable\/assets\/[^"]+\.css)"/)![1];
    const res = await fetch(url + css);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('immutable');
    expect(statSize(join(plain.dir, css))).toBeGreaterThan(5000);
  });
});

const statSize = (f: string) => statSync(f).size;
