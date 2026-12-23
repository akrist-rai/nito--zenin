// Checks the built site the way GitHub Pages serves it: every internal link must stay inside BASE_PATH,
// lead to a file, and name a section that exists. Nothing may load from another site.
// usage: BASE_PATH=/nito--zenin node scripts/check-links.mjs
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = join(import.meta.dirname, '../build'), base = (process.env.BASE_PATH ?? '') + '/', here = 'http://site';
const html = readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.html')).map((f) => join(root, f));
const ids = new Map();
const sections = (file) => ids.get(file) ?? ids.set(file, new Set([...readFileSync(file, 'utf8').matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]))).get(file);
const isFile = (f) => existsSync(f) && statSync(f).isFile();
const problems = [];
let links = 0;
for (const file of html) {
  const name = relative(root, file).split(sep).join('/');
  const text = readFileSync(file, 'utf8').replace(/<script[^>]*>.*?<\/script>/gs, '');
  if (name !== '404.html' && !/<title>[^<]+<\/title>/.test(text)) problems.push(`${name}: no title`);
  for (const [, tag, value] of text.matchAll(/<(\w+)\b[^>]*?\s(?:href|src)="([^"]*)"/g)) {
    links++;
    const url = new URL(value.replaceAll('&amp;', '&'), here + base + name.replace(/index\.html$/, ''));
    if (['data:', 'mailto:'].includes(url.protocol)) continue;
    if (url.origin !== here) { if (tag !== 'a') problems.push(`${name}: loads ${value}`); continue; }
    if (!url.pathname.startsWith(base)) { problems.push(`${name}: ${value} leaves the site`); continue; }
    const path = join(root, decodeURIComponent(url.pathname.slice(base.length)));
    const target = [path, `${path}.html`, join(path, 'index.html')].find(isFile);
    if (!target) problems.push(`${name}: ${value} does not exist`);
    else if (url.hash && !sections(target).has(decodeURIComponent(url.hash.slice(1)))) problems.push(`${name}: ${value} names a section that does not exist`);
  }
}
if (html.length < 20 || links < 500) problems.push(`only ${html.length} pages and ${links} links were found`);
console.log(`${html.length} pages, ${links} links, ${problems.length} problems`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
