// static/ ships to the browser as it is, so every file in it must have a reader: a stylesheet, the page shell, a guide page, or the
// Python planner service. A file nobody reads is dead weight in every build (the old guide's figures, street artwork and night maps were).
import {expect, test} from 'bun:test';
import {readFileSync, readdirSync} from 'node:fs';
import {join, relative, resolve} from 'node:path';
import {site} from './helpers';

const walk = (dir: string): string[] =>
  readdirSync(dir, {withFileTypes: true}).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const text = (dir: string) => walk(resolve(site, dir)).filter((f) => /\.(css|svelte|ts|md|html)$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n');

test('every file in static/ is read by a stylesheet, the shell, a guide page or the Python service', () => {
  const readers = text('src') + '\n' + text('content') + '\n' + readFileSync(resolve(site, 'web/server.py'), 'utf8');
  const unread = walk(resolve(site, 'static'))
    .map((f) => relative(resolve(site, 'static'), f))
    .filter((rel) => {
      if (rel.startsWith('maps/')) return false; // read by web/server.py, checked below
      if (rel === 'fonts/LICENSES.md') return false; // the licences that travel with the font files
      return !readers.includes('/' + rel) && !readers.includes('%sveltekit.assets%/' + rel);
    });
  expect(unread).toEqual([]);
});

test('static/maps holds exactly what web/server.py reads: india.json and one day image per city in it', () => {
  const cities = Object.keys(JSON.parse(readFileSync(resolve(site, 'static/maps/india.json'), 'utf8'))).sort();
  expect(readdirSync(resolve(site, 'static/maps')).sort()).toEqual(['india.json', ...cities.map((c) => `${c}-day.webp`)].sort());
  const server = readFileSync(resolve(site, 'web/server.py'), 'utf8');
  expect(server).toContain('MAPS / f"{city}-day.webp"');
  expect(server).not.toMatch(/-night/);
});

test('the architecture diagram is linked from the program map and honours the site base path', async () => {
  const {loadPages} = await import('../src/lib/content');
  const withLink = loadPages(resolve(site, 'content')).filter((p) => p.html.includes('/architecture/target-architecture.html'));
  expect(withLink.map((p) => p.slug)).toEqual(['program-map']);
  expect(withLink[0].html).toMatch(/<a href="\/architecture\/target-architecture\.html"[^>]*>open the full architecture diagram<\/a>/);
  const based = loadPages(resolve(site, 'content'), {base: '/nito--zenin'}).find((p) => p.slug === 'program-map')!;
  expect(based.html).toMatch(/<a href="\/nito--zenin\/architecture\/target-architecture\.html"[^>]*>open the full architecture diagram<\/a>/);
  expect(based.html).not.toMatch(/href="\/architecture\//);
});
