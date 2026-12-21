import fs from 'node:fs';
import path from 'node:path';
import {inline, render, type RenderOptions} from './markdown';
import {dataStatusMarkdown, decisionListHtml, decisionLogMarkdown, parseDecisions, type DataStatus} from './generated';

export type Page = {
  slug: string; title: string; date: string; description: string; group: string; order: number; body: string; html: string; tldr: string; dateLabel: string;
  kind: 'page' | 'essay'; written: string; status: string; decisions: string[]; meta: string;
};

const DIR = path.join(process.cwd(), 'content');
const DIAGRAMS = path.join(process.cwd(), 'src', 'diagrams');
const DECISIONS = path.join(DIR, 'generated', 'decision.md');
const DATA_STATUS = path.join(DIR, 'data', 'data-status.json');
const THEME_TABLE = path.join(DIR, 'data', 'decision-themes.json');
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
const PLANNER = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '') || 'http://127.0.0.1:8787';

const themeTable = (): Record<string, string[]> => JSON.parse(fs.readFileSync(THEME_TABLE, 'utf8')).themes;
const decisionSource = (): string => {
  if (!fs.existsSync(DECISIONS)) throw new Error('Missing content/generated/decision.md: run npm run sync');
  return fs.readFileSync(DECISIONS, 'utf8');
};

const options: RenderOptions = {
  decisions: () => decisionListHtml(decisionSource(), options, themeTable()),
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
    const source = decisionSource();
    const {entries} = parseDecisions(source);
    return {body: body.replace(m[0], decisionLogMarkdown(source)), date: prettyDate(entries[entries.length - 1].when), label: 'Latest entry'};
  }
  const status = JSON.parse(fs.readFileSync(DATA_STATUS, 'utf8')) as DataStatus;
  return {body: body.replace(m[0], dataStatusMarkdown(status)), date: prettyDate(status.generated_at), label: 'Data as of'};
}

// The checklist every essay page must pass; each failure stops the build with the page name in the message.
export function checkEssay(slug: string, body: string, meta: Record<string, string>, decisions: string[]) {
  const fail = (what: string) => { throw new Error(`Essay ${slug}: ${what}`); };
  if (!meta.tldr && !meta.description) fail('needs a ::tldr line as its first line');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.written ?? '')) fail('needs "written: YYYY-MM-DD" in its frontmatter');
  if (!meta.status) fail('needs "status:" in its frontmatter (simulated, measured, proposed, not built, ...)');
  if (!decisions.length) fail('needs "decisions: D.., D.." in its frontmatter');
  if (!/^::figure /m.test(body)) fail('needs at least one ::figure (a drawn figure with alt text)');
  if (!/^:::callout claim\b/m.test(body)) fail('must end with a ":::callout claim" block ("What we are not claiming")');
  const last = body.lastIndexOf(':::callout claim');
  if (/^## /m.test(body.slice(last))) fail('the "What we are not claiming" callout must be the last section');
}

function decisionsCallout(ids: string[], titles: Map<string, string>, link: (id: string) => string): string {
  const items = ids.map((id) => `<li>${link(id)}: ${inline((titles.get(id) as string).replace(/^\[[a-z, ]+\]\s*/, ''), options)}</li>`);
  return `<div class="callout callout-pointer" role="note"><p class="callout-title">Decisions behind this page</p><ul>${items.join('')}</ul></div>`;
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
  let body = generated.body;
  // A leading "::tldr text" line is the summary paragraph; it is shown under the title, not in the body.
  if (body.startsWith('::tldr ')) {
    const end = body.indexOf('\n');
    meta.tldr = body.slice(7, end < 0 ? undefined : end).trim();
    body = end < 0 ? '' : body.slice(end + 1).trim();
    if (!meta.description) meta.description = meta.tldr.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  }
  if (generated.date) meta.date = generated.date;
  if (!meta.title || !meta.date || !(meta.description) || !GROUPS.includes(meta.group)
      || !/^\d+$/.test(meta.order) || !body) throw new Error('Incomplete article: ' + file);
  const slug = file.replace(/\.md$/, '');
  const kind = meta.kind === 'essay' ? 'essay' : 'page';
  const decisions = (meta.decisions ?? '').split(/[\s,]+/).filter(Boolean);
  if (kind === 'essay') checkEssay(slug, body, meta, decisions);
  const known = new Map(parseDecisions(decisionSource()).entries.map((e) => [e.id, e.title]));
  for (const id of decisions) if (!known.has(id)) throw new Error(`${file} cites ${id}, which is not in decision.md`);
  const link = (id: string) => `<a href="${options.href('/docs/decision-log/')}#${id}">${id}</a>`;
  const html = render(body, options) + (decisions.length ? decisionsCallout(decisions, known, link) : '');
  const parts = [meta.written ? `Written ${meta.written}` : `${generated.label ?? 'Last reviewed'} ${meta.date}`];
  if (meta.status) parts.push(`Status: ${inline(meta.status, options)}`);
  if (decisions.length) parts.push(`Evidence: ${decisions.map(link).join(', ')}`);
  return {
    slug, title: meta.title, date: meta.date, description: meta.description, group: meta.group, order: Number(meta.order),
    body, html, tldr: inline(meta.tldr ?? meta.description, options), dateLabel: generated.label ?? 'Last reviewed',
    kind, written: meta.written ?? '', status: meta.status ?? '', decisions, meta: parts.join(' · '),
  };
}

export const SLUGS = [
  'findings', 'evidence',
  'essays', 'why-not-one-model', 'why-the-first-number-was-too-good', 'catching-the-sudden-dodge', 'how-we-collect-city-data',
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

export const GROUPS = ['Start here', 'Essays', 'The idea and the evidence', 'Using the planner', 'Help'];
