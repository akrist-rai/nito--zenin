// The previous documentation site had one file per page at the top level (coordination.html), and pages have been removed since.
// Leave a small page at each of those addresses that forwards to the right place, section included.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const pages = JSON.parse(readFileSync(new URL('src/lib/pages.json', root), 'utf8'));
const removed = ['brand', 'brand-color-type', 'brand-graphics', 'brand-voice'];
// pages of the documentation before 25 December 2026, and where their subject lives now
const moved = {
  overview: 'choke-points', 'data-pipeline': 'data', architecture: 'model', benchmarks: 'models', applications: 'limits', comparison: 'limits',
  forecasting: 'st-mamba', coordination: 'maths-price', stack: 'code', 'serving-api': 'api', deployment: 'code', reference: 'code',
  'maths-forecast': 'st-mamba', routes: 'maths-price', run: 'code', training: 'maths-learning'
};

function forward(from, to, name) {
  const file = new URL(`build/${from}`, root);
  if (existsSync(file)) throw new Error(`build/${from} already exists`);
  mkdirSync(new URL('./', file), { recursive: true });
  writeFileSync(file, `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${name} · Nito Zenin docs</title>
<link rel="canonical" href="${to}"><meta name="robots" content="noindex">
<script>location.replace('${to}' + location.hash)</script>
<noscript><meta http-equiv="refresh" content="0; url=${to}"></noscript>
</head><body><p>This page moved to <a href="${to}">${name}</a>.</p></body></html>
`);
}

for (const { slug, name } of pages) if (slug !== 'docs') forward(`${slug}.html`, `docs/${slug}/`, name);
for (const slug of removed) {
  forward(`${slug}.html`, 'docs/', 'Docs home');
  forward(`docs/${slug}/index.html`, '../', 'Docs home');
}
for (const [slug, to] of Object.entries(moved)) {
  const { name } = pages.find((p) => p.slug === to);
  forward(`${slug}.html`, `docs/${to}/`, name);
  forward(`docs/${slug}/index.html`, `../${to}/`, name);
}
