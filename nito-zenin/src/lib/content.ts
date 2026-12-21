import fs from 'node:fs';
import path from 'node:path';
import {inline, render, type RenderOptions} from './markdown';
import {dataStatusMarkdown, decisionListHtml, decisionLogMarkdown, parseDecisions, type DataStatus} from './generated';
import {chartHtml, chartNumbers, validateChart, type ChartSpec} from './charts';

export type Page = {
  slug: string; title: string; date: string; description: string; group: string; order: number; body: string; html: string; tldr: string; dateLabel: string;
  kind: 'page' | 'essay'; written: string; status: string; decisions: string[]; meta: string;
};

const DIR = path.join(process.cwd(), 'content');
const DIAGRAMS = path.join(process.cwd(), 'src', 'diagrams');
const DECISIONS = path.join(DIR, 'generated', 'decision.md');
const DATA_STATUS = path.join(DIR, 'data', 'data-status.json');
const THEME_TABLE = path.join(DIR, 'data', 'decision-themes.json');
const KINDS = path.join(DIR, 'data', 'decision-kinds.json');
const CHARTS = path.join(DIR, 'data', 'charts');
const NUMBERS = path.join(DIR, 'data', 'numbers.json');
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
const PLANNER = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '') || 'http://127.0.0.1:8787';

const themeTable = (): Record<string, string[]> => JSON.parse(fs.readFileSync(THEME_TABLE, 'utf8')).themes;
const decisionSource = (): string => {
  if (!fs.existsSync(DECISIONS)) throw new Error('Missing content/generated/decision.md: run npm run sync');
  return fs.readFileSync(DECISIONS, 'utf8');
};

// The pinned-numbers registry: every number a chart or a metric card shows must be listed here with the file
// that reports it and the exact text it appears in (tests/visuals.test.mjs checks each entry against its source).
export type PinnedEntry = {id: string; values: string[]; source: string; needles: string[]; untracked?: boolean};
export const pinnedEntries = (): PinnedEntry[] => JSON.parse(fs.readFileSync(NUMBERS, 'utf8')).numbers;
// Chart specs written by tools/export_technical_data.py from the repo's own code or the eval harness. Their numbers
// are pinned by the generated file itself; the registry lists each file with the command and inputs that made it.
export type GeneratedEntry = {chart: string; command: string; inputs: string[]; checks?: {source: string; needles: string[]}[]};
export const generatedEntries = (): GeneratedEntry[] => JSON.parse(fs.readFileSync(NUMBERS, 'utf8')).generated ?? [];
let pinnedCache: Set<number> | null = null;
const pinned = () => (pinnedCache ??= new Set(pinnedEntries().flatMap((e) => e.values.map((v) => Number(v.split('=')[0].replace(/[,%+]/g, '').replace('−', '-'))))));
export const numbersIn = (text: string): number[] => [...text.matchAll(/[-−]?\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, '').replace('−', '-')));
export function checkNumber(value: string, where: string) {
  for (const n of numbersIn(value)) if (!pinned().has(n) && !pinned().has(Math.abs(n))) throw new Error(`${where}: the number ${n} is not in content/data/numbers.json (pin it to its source first)`);
}

// A chart spec may take its rows from the committed data-status record instead of typing them.
function bindChart(spec: ChartSpec): {spec: ChartSpec; bound: boolean} {
  if (!spec.from) return {spec, bound: false};
  if (spec.from !== 'data-status') throw new Error('Unknown chart data source: ' + spec.from);
  const d = JSON.parse(fs.readFileSync(DATA_STATUS, 'utf8')) as DataStatus;
  const name = (c: string) => c.charAt(0).toUpperCase() + c.slice(1);
  if (spec.field === 'usable_pairs') {
    return {bound: true, spec: {...spec, rows: d.cities.map((c) => ({label: name(c.city), value: c.usable_pairs, note: `tier ${c.tier}`})), target: {value: d.required_pairs, label: `${d.required_pairs} needed`}}};
  }
  if (spec.field === 'pairs_by_day_part') {
    return {bound: true, spec: {...spec, cols: d.day_parts.map((p) => p.replace(':00', '').replace(':00', '')), heat: d.cities.map((c) => ({label: name(c.city), values: c.pairs_by_day_part}))}};
  }
  throw new Error('Unknown data-status field: ' + spec.field);
}

export function loadChart(name: string): {spec: ChartSpec; bound: boolean} {
  const file = path.join(CHARTS, name + '.json');
  if (!fs.existsSync(file)) throw new Error(`Unknown chart "${name}": no content/data/charts/${name}.json`);
  const b = bindChart(JSON.parse(fs.readFileSync(file, 'utf8')));
  validateChart(name, b.spec);
  if (b.spec.provenance) {
    const g = generatedEntries().find((e) => e.chart === name);
    if (!g || g.command !== b.spec.provenance.generated_by) throw new Error(`Chart ${name}: generated spec is not listed in numbers.json "generated" with its command`);
    return {spec: b.spec, bound: true};
  }
  if (!b.bound) for (const n of chartNumbers(b.spec)) checkNumber(String(n), `Chart ${name}`);
  return b;
}

const options: RenderOptions = {
  checkNumber,
  chart: (name, caption) => chartHtml(name, loadChart(name).spec, caption, options.href),
  decisions: () => decisionListHtml(decisionSource(), options, themeTable(), JSON.parse(fs.readFileSync(KINDS, 'utf8')).kinds),
  href: (url) => {
    if (url === '{{planner}}') return PLANNER + '/';
    if (url === '{{lab}}') return PLANNER + '/lab.html';
    return url.startsWith('/') && !url.startsWith('//') ? BASE + url : url;
  },
  diagramSvg: (name) => {
    const file = path.join(DIAGRAMS, name + '.svg');
    if (!fs.existsSync(file)) throw new Error(`Unknown diagram "${name}": no src/diagrams/${name}.svg`);
    return fs.readFileSync(file, 'utf8').trim();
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
    if (!meta.description) meta.description = meta.tldr.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s*\{tag:[a-z-]+\}/g, '');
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
  'big-picture', 'scoreboard',
  'program-map', 'request-lifecycle', 'allocator', 'detector', 'model-ladder', 'herding',
  'how-we-collect-city-data', 'data-schema',
  'api-reference', 'route-lab', 'inference-cost',
  'evidence', 'reproduce',
  'why-we-built-it', 'roadmap', 'decision-log',
  'math', 'glossary', 'privacy',
];

// Pages that were merged into others when the guide was reorganised around the program's structure (D55).
// Each old URL still builds: a short page that points to, and refreshes to, the page that now holds its content.
export const MOVED: Record<string, string> = {
  findings: 'scoreboard', 'why-the-first-number-was-too-good': 'scoreboard',
  essays: 'why-we-built-it', 'why-not-one-model': 'allocator', 'catching-the-sudden-dodge': 'detector',
  'forecasting-evidence': 'model-ladder', 'data-status': 'how-we-collect-city-data', architecture: 'program-map',
  'trip-planner': 'route-lab', routes: 'route-lab', explorer: 'route-lab', signals: 'route-lab', forecasts: 'route-lab',
  errors: 'route-lab',
};


export function getPages(): Page[] {
  return SLUGS.map((slug) => parse(slug + '.md')).sort((a, b) => a.order - b.order);
}

export function getPage(slug: string): Page | undefined {
  return SLUGS.includes(slug) ? parse(slug + '.md') : undefined;
}

export function getHome(): Page {
  return parse('index.md');
}

export const GROUPS = ['Start here', 'How it is built', 'Data', 'Serving', 'Evidence', 'Why', 'Reference'];

// The text-light rule: words of consecutive prose (paragraphs and lists) between two visual blocks. Tests keep every
// run at or under PROSE_LIMIT words, so the text explains the figures instead of replacing them.
export const PROSE_LIMIT = 120;
const VISUAL = /^<(figure|div class="(metrics-wrap|compare-wrap|steps-wrap|callout|aside|diagram|declog)|table|svg|pre|details)/;
export function proseRuns(html: string): number[] {
  const runs: number[] = [];
  let cur = 0;
  // a code block keeps its newlines; fold it onto one line so its contents are not counted as prose
  const lines = html.replace(/<pre[\s\S]*?<\/pre>/g, (m) => m.replace(/\n/g, ' ')).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const b = lines[i].trim();
    if (!b) continue;
    const m = b.match(VISUAL);
    if (m || /^<h[23]\b/.test(b)) {
      if (cur) runs.push(cur);
      cur = 0;
      // a visual block whose rendered body spans several lines (a callout with paragraphs): skip to its end
      const tag = m ? (b.match(/^<([a-z]+)/) as RegExpMatchArray)[1] : '';
      const count = (s: string) => (s.match(new RegExp(`<${tag}\\b`, 'g')) || []).length - (s.match(new RegExp(`</${tag}>`, 'g')) || []).length;
      let depth = tag ? count(b) : 0;
      while (depth > 0 && i + 1 < lines.length) depth += count(lines[++i]);
      continue;
    }
    const text = b.replace(/<math\b[\s\S]*?<\/math>/g, ' x ').replace(/<[^>]+>/g, ' ');
    cur += (text.match(/[A-Za-z0-9][\w'’.,%-]*/g) || []).length;
  }
  if (cur) runs.push(cur);
  return runs;
}
