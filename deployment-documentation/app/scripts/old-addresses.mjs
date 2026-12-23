// The previous documentation site had one file per page at the top level (coordination.html).
// Leave a small page at each of those addresses that forwards to the new one, section included.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const pages = JSON.parse(readFileSync(new URL('src/lib/pages.json', root), 'utf8'));
for (const { slug, name } of pages) {
  if (slug === 'docs') continue;
  const to = `docs/${slug}/`, file = new URL(`build/${slug}.html`, root);
  if (existsSync(file)) throw new Error(`build/${slug}.html already exists`);
  writeFileSync(file, `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${name} · Nito Zenin docs</title>
<link rel="canonical" href="${to}"><meta name="robots" content="noindex">
<script>location.replace('${to}' + location.hash)</script>
<noscript><meta http-equiv="refresh" content="0; url=${to}"></noscript>
</head><body><p>This page moved to <a href="${to}">${name}</a>.</p></body></html>
`);
}
