import fs from 'node:fs';
import path from 'node:path';
import {inline, render, type RenderOptions} from './markdown';
import {dataStatusMarkdown, decisionLogMarkdown, parseDecisions, type DataStatus} from './generated';

export type Page = {slug: string; title: string; date: string; description: string; group: string; order: number; body: string; html: string; tldr: string; dateLabel: string};

const DIR = path.join(process.cwd(), 'content');
const DIAGRAMS = path.join(process.cwd(), 'src', 'diagrams');
const DECISIONS = path.join(DIR, 'generated', 'decision.md');
const DATA_STATUS = path.join(DIR, 'data', 'data-status.json');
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

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const prettyDate = (iso: string) => {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) throw new Error('Bad date: ' + iso);
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
};

// Replaces a "::generated <name>" line with Markdown built from a source file. Returns the review date it implies.
function generate(body: string, file: string): {body: string; date?: string; label?: string} {
  const m = body.match(/^::generated (decisions|data-status)\s*$/m);
  if (!m) return {body};
  if (m[1] === 'decisions') {
    if (!fs.existsSync(DECISIONS)) throw new Error('Missing content/generated/decision.md: run npm run sync (' + file + ')');
    const source = fs.readFileSync(DECISIONS, 'utf8');
    const {entries} = parseDecisions(source);
    return {body: body.replace(m[0], decisionLogMarkdown(source)), date: prettyDate(entries[entries.length - 1].when), label: 'Latest entry'};
  }
  const status = JSON.parse(fs.readFileSync(DATA_STATUS, 'utf8')) as DataStatus;
  return {body: body.replace(m[0], dataStatusMarkdown(status)), date: prettyDate(status.generated_at), label: 'Data as of'};
}

function parse(file: string): Page {
  const raw = fs.readFileSync(path.join(DIR, file), 'utf8').replaceAll('\r\n', '\n');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error(`missing frontmatter: ${file}`);
  const meta: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  const generated = generate(m[2].trim(), file);
  const body = generated.body;
  if (generated.date) meta.date = generated.date;
  if (!meta.title || !meta.date || !meta.description || !GROUPS.includes(meta.group)
      || !/^\d+$/.test(meta.order) || !body) throw new Error('Incomplete article: ' + file);
  return {
    slug: file.replace(/\.md$/, ''),
    title: meta.title, date: meta.date, description: meta.description, group: meta.group, order: Number(meta.order),
    body, html: render(body, options), tldr: inline(meta.description, options), dateLabel: generated.label ?? 'Last reviewed',
  };
}

export const SLUGS = [
  'findings', 'evidence',
  'route-lab', 'detector', 'forecasting-evidence', 'data-status', 'architecture', 'decision-log',
  'trip-planner', 'routes', 'explorer', 'signals', 'forecasts',
  'privacy', 'errors', 'glossary',
];

export function getPages(): Page[] {
  return SLUGS.map((slug) => parse(slug + '.md')).sort((a, b) => a.order - b.order);
}

export function getPage(slug: string): Page | undefined {
  return SLUGS.includes(slug) ? parse(slug + '.md') : undefined;
}

export function getHome(): Page {
  return parse('index.md');
}

export const GROUPS = ['Start here', 'The idea and the evidence', 'Using the planner', 'Help'];
