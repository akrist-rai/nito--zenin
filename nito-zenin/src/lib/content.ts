import fs from 'node:fs';
import path from 'node:path';
import {inline, render, type RenderOptions} from './markdown';

export type Page = {slug: string; title: string; date: string; description: string; group: string; order: number; body: string; html: string; tldr: string};

const DIR = path.join(process.cwd(), 'content');
const DIAGRAMS = path.join(process.cwd(), 'src', 'diagrams');
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
const PLANNER = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '') || 'http://127.0.0.1:8787';

const options: RenderOptions = {
  href: (url) => {
    if (url === '{{planner}}') return PLANNER + '/';
    if (url === '{{lab}}') return PLANNER + '/lab.html';
    return url.startsWith('/') && !url.startsWith('//') ? BASE + url : url;
  },
  diagram: (name, caption) => {
    const svg = fs.readFileSync(path.join(DIAGRAMS, name + '.svg'), 'utf8').trim();
    return `<figure class="diagram">${svg}${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
  },
};

function parse(file: string): Page {
  const raw = fs.readFileSync(path.join(DIR, file), 'utf8').replaceAll('\r\n', '\n');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error(`missing frontmatter: ${file}`);
  const meta: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  const body = m[2].trim();
  if (!meta.title || !meta.date || !meta.description || !GROUPS.includes(meta.group)
      || !/^\d+$/.test(meta.order) || !body) throw new Error('Incomplete article: ' + file);
  return {
    slug: file.replace(/\.md$/, ''),
    title: meta.title, date: meta.date, description: meta.description, group: meta.group, order: Number(meta.order),
    body, html: render(body, options), tldr: inline(meta.description, options),
  };
}

export const SLUGS = ['trip-planner', 'routes', 'route-lab', 'explorer', 'signals', 'forecasts', 'privacy', 'errors'];

export function getPages(): Page[] {
  return SLUGS.map((slug) => parse(slug + '.md')).sort((a, b) => a.order - b.order);
}

export function getPage(slug: string): Page | undefined {
  return SLUGS.includes(slug) ? parse(slug + '.md') : undefined;
}

export function getHome(): Page {
  return parse('index.md');
}

export const GROUPS = ['Getting started', 'Traffic map', 'Help'];
