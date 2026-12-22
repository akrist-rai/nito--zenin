// Loads every built page in headless Chrome at 390 and 1280 px and fails when any page scrolls sideways.
// Serves build/ with the real Koa app (CSP included); with --base it serves under that prefix the way GitHub Pages does,
// so a build made with BASE_PATH can be checked too.
//
//   bun run build && bun scripts/overflow.ts                                  # all pages, both widths
//   BASE_PATH=/nito--zenin bun run build && bun scripts/overflow.ts --base /nito--zenin
//   bun scripts/overflow.ts --shots /tmp/shots                                # also write full-page screenshots (light and dark)
//   bun scripts/overflow.ts --only 'docs/(math|glossary)' --widths 390
//
// With --base, /api/ answers a 404 HTML page like Pages does, and the lab page must show its in-browser fallback.
// It also fails when a same-origin file a page asks for (script, stylesheet, font, image) is missing.
// Options: --build <dir> (default build) --base <prefix> --widths 390,1280 --only <regex on the path> --shots <dir>
// (screenshots in both themes; the overflow check runs in both too) --python <url> (default: none, so the planner and lab show their offline state).
import http from 'node:http';
import {mkdirSync, readdirSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {createApp} from '../server/app';
import {launch} from './browser';

const root = resolve(import.meta.dir, '..');
const argv = process.argv.slice(2);
const opt = (name: string, fallback = '') => { const i = argv.indexOf('--' + name); return i >= 0 ? (argv[i + 1] ?? '') : fallback; };

const buildDir = resolve(root, opt('build', 'build'));
const base = opt('base');
const widths = opt('widths', '390,1280').split(',').map(Number);
const only = opt('only') ? new RegExp(opt('only')) : undefined;
const shots = opt('shots') ? resolve(opt('shots')) : '';
if (base && !/^\/[^/]+$/.test(base)) throw new Error('--base must look like /name');

/** Every page of the build: each folder with an index.html, as the address a visitor would use. */
function pages(dir = buildDir, prefix = ''): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, {withFileTypes: true})) {
    if (e.isDirectory()) { if (!e.name.startsWith('_app')) out.push(...pages(join(dir, e.name), prefix + e.name + '/')); }
    else if (e.name === 'index.html') out.push(prefix);
  }
  return out.sort();
}

const app = createApp({
  buildDir,
  pythonUrl: opt('python', 'http://127.0.0.1:1'),
  decisionFile: resolve(root, '../decision.md'),
  statusFile: resolve(root, 'content/data/data-status.json'),
  warn: () => {},
});
const callback = app.callback();
const server = http.createServer((req, res) => {
  if (base) {
    const url = req.url ?? '/';
    if (url !== base && !url.startsWith(base + '/') && !url.startsWith(base + '?')) { res.statusCode = 404; res.end('outside the base path'); return; }
    req.url = url.slice(base.length) || '/';
    // GitHub Pages has no API: an /api/ path gets its HTML 404 page, not a proxy error. The lab must still show its in-browser fallback.
    if (req.url.startsWith('/api/')) { res.statusCode = 404; res.setHeader('content-type', 'text/html; charset=utf-8'); res.end('<!DOCTYPE html><title>Page not found</title><h1>404</h1>'); return; }
  }
  callback(req, res);
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${(server.address() as {port: number}).port}`;

const MEASURE = `(() => {
  const W = innerWidth, bad = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (!r.width || r.right <= W + 1) continue;
    let p = el.parentElement, clipped = false;
    while (p && p !== document.body) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') { clipped = true; break; } p = p.parentElement; }
    if (!clipped) bad.push(el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.split(' ')[0] : '') + ' right=' + Math.round(r.right));
  }
  return {scrollWidth: document.documentElement.scrollWidth, innerWidth: W, offenders: bad.slice(0, 4)};
})()`;

const list = pages().filter((p) => !only || only.test(p));
if (!list.length) throw new Error('no page matches');
if (shots) mkdirSync(shots, {recursive: true});
const browser = await launch();
let failed = 0;
let measured = 0;
try {
  for (const dark of [false, true]) {
    for (const width of widths) {
      const page = await browser.page({width, height: 900, dark});
      for (const path of list) {
        await page.goto(`${origin}${base}/${path}`);
        const m = await page.eval<{scrollWidth: number; innerWidth: number; offenders: string[]}>(MEASURE);
        measured++;
        const label = `${dark ? 'dark ' : 'light'} ${String(width).padStart(4)} /${path}`;
        if (m.scrollWidth > m.innerWidth) { failed++; console.log(`FAIL ${label}: scrollWidth ${m.scrollWidth} > ${m.innerWidth}; ${m.offenders.join(', ')}`); }
        // A page that loads without its stylesheet, script or font (a wrong base path) is as broken as one that overflows.
        // Same-origin failures count, except /api/ (the Python service is deliberately down here); other hosts (map tiles) are ignored.
        const missing = page.failed.splice(0).filter((f) => f.includes(origin) && !f.includes('/api/'));
        if (missing.length) { failed++; console.log(`FAIL ${label}: ${[...new Set(missing)].slice(0, 4).join(', ')}`); }
        // Under --base (the Pages model) the lab's replay request gets a 404 page; the lab must fall back, not show an error.
        if (base && path === 'lab/') {
          await new Promise((r) => setTimeout(r, 1500));
          const text = await page.eval<string>('document.body.innerText');
          if (text.includes('Replay unavailable') || !/approximate/i.test(text)) { failed++; console.log(`FAIL ${label}: the lab did not fall back to the in-browser replay on a 404 API`); }
        }
        if (shots) await page.screenshot(join(shots, `${(path.replace(/\/$/, '') || 'home').replaceAll('/', '_')}-${width}-${dark ? 'dark' : 'light'}.png`));
      }
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`overflow: ${measured} page loads (${list.length} pages x ${widths.join('/')} px x light and dark)${base ? ` under ${base}` : ''}, ${failed} overflowing`);
process.exit(failed ? 1 : 0);
