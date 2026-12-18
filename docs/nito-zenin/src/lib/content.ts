import fs from 'node:fs';
import path from 'node:path';

export type Page = {slug: string; title: string; description: string; group: string; order: number; body: string};

const DIR = path.join(process.cwd(), 'content');

function parse(file: string): Page {
  const raw = fs.readFileSync(path.join(DIR, file), 'utf8').replaceAll('\r\n','\n');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error(`missing frontmatter: ${file}`);
  const meta: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return {
    slug: file.replace(/\.md$/, ''),
    title: meta.title, description: meta.description, group: meta.group,
    order: Number(meta.order), body: m[2].trim().replace(/\]\(\/(?!\/)/g, `](${process.env.NEXT_PUBLIC_BASE_PATH || ''}/`),
  };
}

export function getPages(): Page[] {
  return ['trip-planner', 'routes', 'explorer', 'signals', 'forecasts', 'privacy', 'errors'].map(slug => parse(slug + '.md')).sort((a, b) => a.order - b.order);
}

export function getPage(slug: string): Page | undefined {
  return getPages().find((p) => p.slug === slug);
}

export const GROUPS = ['Getting started', 'Traffic map', 'Help'];
