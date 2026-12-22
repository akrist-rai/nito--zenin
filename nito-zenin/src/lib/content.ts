// The content pipeline: reads content/*.md and the data files beside it and returns every guide page as HTML.
// Ported from nito-zenin/src/lib/content.ts. The behaviour is the old one (same SLUGS order, pinned-number registry,
// data-status chart binding, derived description, essay checklist). What changed:
//   - paths and options are passed in (loadPages(contentDir, options)) instead of read from process.cwd();
//   - BASE_PATH and PLANNER_URL replace the Next-only NEXT_PUBLIC_BASE_PATH and NEXT_PUBLIC_APP_URL;
//   - a page must have a ::tldr line (the old build accepted a frontmatter description instead);
//   - pages carry their headings, status tags, chart names and numeric decision ids for the Svelte routes.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {inline, renderMarkdown, type Heading, type RenderOptions} from './markdown';
import {dataStatusMarkdown, decisionListHtml, decisionLogMarkdown, parseDecisions, type DataStatus, type DecisionKind} from './generated';
import {chartHtml, chartNumbers, validateChart, type ChartSpec} from './charts';

export type Page = {
  slug: string; title: string; date: string; description: string; group: string; order: number; body: string; html: string; tldr: string; dateLabel: string;
  kind: 'page' | 'essay'; written: string; status: string; meta: string;
  /** Decision numbers this page cites (D12 is 12), and the same as the log writes them ("D12", "D07"). */
  decisions: number[]; decisionIds: string[];
  headings: Heading[]; tags: string[];
  /** Names of the ::chart specs on the page; the charts themselves are already drawn into html. */
  charts: string[];
};

export type LoadOptions = {
  /** The decision log to render. Default: <contentDir>/generated/decision.md (a generated, git-ignored copy of the repository's decision.md). */
  decisionFile?: string;
  /** Default: <contentDir>/../src/diagrams */
  diagramsDir?: string;
  /** Where images and linked assets live (checked by checkLinks). Default: <contentDir>/../static */
  staticDir?: string;
  base?: string;
  planner?: string;
};

export const SITE_ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const CONTENT_DIR = path.join(SITE_ROOT, 'content');
const BASE = process.env.BASE_PATH || '';
const PLANNER = process.env.PLANNER_URL?.replace(/\/+$/, '') || 'http://127.0.0.1:8787';

export const GROUPS = ['Start here', 'How it is built', 'Data', 'Serving', 'Evidence', 'Why', 'Reference'];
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

// The pinned-numbers registry: every number a chart or a metric card shows must be listed here with the file
// that reports it and the exact text it appears in (tests/visuals.test.ts checks each entry against its source).
// `source` is package-relative ("content/data/...", "web/coordination.py", "src/lib/...": checked in every run) or outside the
// package ("research/...", "controllers/...", "india/..."), which is read only from NUMBERS_SOURCE_ROOT.
export type PinnedEntry = {id: string; values: string[]; source: string; needles: string[]};
// Chart specs written by tools/export_technical_data.py from the repo's own code or the eval harness. Their numbers
// are pinned by the generated file itself; the registry lists each file with the command and inputs that made it.
export type GeneratedEntry = {chart: string; command: string; inputs: string[]; checks?: {source: string; needles: string[]}[]};

type Ctx = {
  dir: string; diagrams: string; staticDir: string; decisionFile: string; base: string; planner: string;
  options: RenderOptions; pinned?: Set<number>;
};

const makeCtx = (contentDir: string, o: LoadOptions = {}): Ctx => {
  const dir = path.resolve(contentDir);
  const ctx: Ctx = {
    dir, diagrams: o.diagramsDir ?? path.join(dir, '..', 'src', 'diagrams'), staticDir: o.staticDir ?? path.join(dir, '..', 'static'),
    decisionFile: o.decisionFile ?? path.join(dir, 'generated', 'decision.md'), base: o.base ?? BASE, planner: o.planner ?? PLANNER,
    options: undefined as unknown as RenderOptions,
  };
  ctx.options = {
    checkNumber: (value, where) => checkNumberIn(ctx, value, where),
    chart: (name, caption) => chartHtml(name, loadChartIn(ctx, name).spec, caption, ctx.options.href),
    decisions: () => decisionListHtml(decisionSource(ctx), ctx.options, themeTable(ctx), decisionKinds(ctx)),
    href: (url) => {
      if (url === '{{planner}}') return ctx.planner + '/planner/';
      if (url === '{{lab}}') return ctx.planner + '/lab/';
      return url.startsWith('/') && !url.startsWith('//') ? ctx.base + url : url;
    },
    diagramSvg: (name) => {
      const file = path.join(ctx.diagrams, name + '.svg');
      if (!fs.existsSync(file)) throw new Error(`Unknown diagram "${name}": no ${path.relative(ctx.dir, file)}`);
      return fs.readFileSync(file, 'utf8').trim();
    },
    diagram: (name, caption) => {
      const file = path.join(ctx.diagrams, name + '.svg');
      if (!fs.existsSync(file)) throw new Error(`Unknown diagram "${name}": no ${path.relative(ctx.dir, file)}`);
      const svg = fs.readFileSync(file, 'utf8').trim();
      return `<figure class="diagram">${svg}${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
    },
  };
  return ctx;
};

const readJson = (ctx: Ctx, ...parts: string[]) => JSON.parse(fs.readFileSync(path.join(ctx.dir, ...parts), 'utf8'));
const themeTable = (ctx: Ctx): Record<string, string[]> => readJson(ctx, 'data', 'decision-themes.json').themes;
const decisionSource = (ctx: Ctx): string => {
  if (!fs.existsSync(ctx.decisionFile)) throw new Error(`Missing ${ctx.decisionFile}: run bun run sync`);
  return fs.readFileSync(ctx.decisionFile, 'utf8');
};
const decisionKinds = (ctx: Ctx): Record<string, DecisionKind> => readJson(ctx, 'data', 'decision-kinds.json').kinds;
const dataStatus = (ctx: Ctx): DataStatus => readJson(ctx, 'data', 'data-status.json');

const generatedEntriesIn = (ctx: Ctx): GeneratedEntry[] => readJson(ctx, 'data', 'numbers.json').generated ?? [];
const pinnedEntriesIn = (ctx: Ctx): PinnedEntry[] => readJson(ctx, 'data', 'numbers.json').numbers;
const pinnedIn = (ctx: Ctx) => (ctx.pinned ??= new Set(pinnedEntriesIn(ctx).flatMap((e) => e.values.map((v) => Number(v.split('=')[0].replace(/[,%+]/g, '').replace('−', '-'))))));
export const numbersIn = (text: string): number[] => [...text.matchAll(/[-−]?\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, '').replace('−', '-')));
function checkNumberIn(ctx: Ctx, value: string, where: string) {
  const pinned = pinnedIn(ctx);
  for (const n of numbersIn(value)) if (!pinned.has(n) && !pinned.has(Math.abs(n))) throw new Error(`${where}: the number ${n} is not in content/data/numbers.json (pin it to its source first)`);
}

// A chart spec may take its rows from the committed data-status record instead of typing them.
function bindChart(ctx: Ctx, spec: ChartSpec): {spec: ChartSpec; bound: boolean} {
  if (!spec.from) return {spec, bound: false};
  if (spec.from !== 'data-status') throw new Error('Unknown chart data source: ' + spec.from);
  const d = dataStatus(ctx);
  const name = (c: string) => c.charAt(0).toUpperCase() + c.slice(1);
  if (spec.field === 'usable_pairs') {
    return {bound: true, spec: {...spec, rows: d.cities.map((c) => ({label: name(c.city), value: c.usable_pairs, note: `tier ${c.tier}`})), target: {value: d.required_pairs, label: `${d.required_pairs} needed`}}};
  }
  if (spec.field === 'pairs_by_day_part') {
    return {bound: true, spec: {...spec, cols: d.day_parts.map((p) => p.replace(':00', '').replace(':00', '')), heat: d.cities.map((c) => ({label: name(c.city), values: c.pairs_by_day_part}))}};
  }
  throw new Error('Unknown data-status field: ' + spec.field);
}

function loadChartIn(ctx: Ctx, name: string): {spec: ChartSpec; bound: boolean} {
  const file = path.join(ctx.dir, 'data', 'charts', name + '.json');
  if (!fs.existsSync(file)) throw new Error(`Unknown chart "${name}": no content/data/charts/${name}.json`);
  const b = bindChart(ctx, JSON.parse(fs.readFileSync(file, 'utf8')));
  validateChart(name, b.spec);
  if (b.spec.provenance) {
    // A generated spec is pinned by its provenance: the registry must list it with the command that made it.
    const g = generatedEntriesIn(ctx).find((e) => e.chart === name);
    if (!g || g.command !== b.spec.provenance.generated_by) throw new Error(`Chart ${name}: generated spec is not listed in numbers.json "generated" with its command`);
    return {spec: b.spec, bound: true};
  }
  if (!b.bound) for (const n of chartNumbers(b.spec)) checkNumberIn(ctx, String(n), `Chart ${name}`);
  return b;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const prettyDate = (iso: string) => {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) throw new Error('Bad date: ' + iso);
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
};

// Replaces a "::generated <name>" line with Markdown built from a source file. Returns the review date it implies.
function generate(ctx: Ctx, body: string): {body: string; date?: string; label?: string} {
  const m = body.match(/^::generated (decisions|data-status)\s*$/m);
  if (!m) return {body};
  if (m[1] === 'decisions') {
    const source = decisionSource(ctx);
    const {entries} = parseDecisions(source);
    return {body: body.replace(m[0], decisionLogMarkdown(source)), date: prettyDate(entries[entries.length - 1].when), label: 'Latest entry'};
  }
  const status = dataStatus(ctx);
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

function decisionsCallout(ctx: Ctx, ids: string[], titles: Map<string, string>, link: (id: string) => string): string {
  const items = ids.map((id) => `<li>${link(id)}: ${inline((titles.get(id) as string).replace(/^\[[a-z, ]+\]\s*/, ''), ctx.options)}</li>`);
  return `<div class="callout callout-pointer" role="note"><p class="callout-title">Decisions behind this page</p><ul>${items.join('')}</ul></div>`;
}

function parse(ctx: Ctx, file: string): Page {
  const raw = fs.readFileSync(path.join(ctx.dir, file), 'utf8').replaceAll('\r\n', '\n');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error(`missing frontmatter: ${file}`);
  const meta: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  const generated = generate(ctx, m[2].trim());
  let body = generated.body;
  // A leading "::tldr text" line is the summary paragraph; it is shown under the title, not in the body.
  // Every page needs one: the build stops without it (the old build fell back to a frontmatter description).
  if (!body.startsWith('::tldr ')) throw new Error(`${file}: needs a ::tldr line as the first line of the page`);
  const end = body.indexOf('\n');
  meta.tldr = body.slice(7, end < 0 ? undefined : end).trim();
  body = end < 0 ? '' : body.slice(end + 1).trim();
  if (!meta.description) meta.description = meta.tldr.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s*\{tag:[a-z-]+\}/g, '');
  if (generated.date) meta.date = generated.date;
  if (!meta.title || !meta.date || !(meta.description) || !GROUPS.includes(meta.group)
      || !/^\d+$/.test(meta.order) || !body) throw new Error('Incomplete article: ' + file);
  const slug = file.replace(/\.md$/, '');
  const kind = meta.kind === 'essay' ? 'essay' : 'page';
  const decisionIds = (meta.decisions ?? '').split(/[\s,]+/).filter(Boolean);
  if (kind === 'essay') checkEssay(slug, body, meta, decisionIds);
  const known = new Map(parseDecisions(decisionSource(ctx)).entries.map((e) => [e.id, e.title]));
  for (const id of decisionIds) if (!known.has(id)) throw new Error(`${file} cites ${id}, which is not in decision.md`);
  const link = (id: string) => `<a href="${ctx.options.href('/docs/decision-log/')}#${id}">${id}</a>`;
  const rendered = renderMarkdown(body, ctx.options);
  const html = rendered.html + (decisionIds.length ? decisionsCallout(ctx, decisionIds, known, link) : '');
  const tldr = inline(meta.tldr, ctx.options);
  const tags = [...new Set([...rendered.tags, ...[...tldr.matchAll(/class="tag tag-([a-z-]+)"/g)].map((t) => t[1])])];
  const parts = [meta.written ? `Written ${meta.written}` : `${generated.label ?? 'Last reviewed'} ${meta.date}`];
  if (meta.status) parts.push(`Status: ${inline(meta.status, ctx.options)}`);
  if (decisionIds.length) parts.push(`Evidence: ${decisionIds.map(link).join(', ')}`);
  return {
    slug, title: meta.title, date: meta.date, description: meta.description, group: meta.group, order: Number(meta.order),
    body, html, tldr, dateLabel: generated.label ?? 'Last reviewed',
    kind, written: meta.written ?? '', status: meta.status ?? '', meta: parts.join(' · '),
    decisions: decisionIds.map((id) => Number(id.slice(1))), decisionIds,
    headings: rendered.headings, tags, charts: [...body.matchAll(/^::chart ([\w-]+)/gm)].map((c) => c[1]),
  };
}

/** Every page of the guide, the home page ("index") first, then the SLUGS in reading order. */
export function loadPages(contentDir: string = CONTENT_DIR, options: LoadOptions = {}): Page[] {
  const ctx = makeCtx(contentDir, options);
  return ['index', ...SLUGS].map((slug) => parse(ctx, slug + '.md')).sort((a, b) => a.order - b.order);
}

// ---- Link and asset checks ----

/** Problems with the links, anchors and images of the given pages (an empty list when all are fine). */
export function checkLinks(pages: Page[], contentDir: string = CONTENT_DIR, options: LoadOptions = {}): string[] {
  const ctx = makeCtx(contentDir, options);
  const bySlug = new Map(pages.map((p) => [p.slug === 'index' ? '' : p.slug, p]));
  const problems: string[] = [];
  const staticExists = (p: string) => {
    const file = path.join(ctx.staticDir, p);
    return fs.existsSync(file) && (fs.statSync(file).isFile() || fs.existsSync(path.join(file, 'index.html')));
  };
  for (const page of pages) {
    const markup = page.tldr + page.html;
    const where = `${page.slug}.md`;
    for (const [, raw] of markup.matchAll(/\b(?:href|src)="([^"]*)"/g)) {
      const url = raw.replaceAll('&amp;', '&');
      if (/^(?:https?:|mailto:|data:)/.test(url)) continue;
      if (!url.startsWith('#') && !url.startsWith(ctx.base + '/')) { problems.push(`${where}: link ${url} does not start with the site base`); continue; }
      const own = page.slug === 'index' ? '/' : `/docs/${page.slug}/`;
      const [rawPath, id] = (url.startsWith('#') ? own + url : url.slice(ctx.base.length)).replace(/\?[^#]*/, '').split('#');
      const doc = rawPath.match(/^\/docs\/([\w-]+)\/$/);
      const target = rawPath === '/' ? bySlug.get('') : doc ? bySlug.get(doc[1]) : undefined;
      if (rawPath === '/' || doc) {
        if (!target || (doc && doc[1] === 'index')) problems.push(`${where}: link ${url} points to a page that does not exist`);
        else if (id && !target.html.includes(`id="${id}"`)) problems.push(`${where}: link ${url} points to a missing anchor #${id} on ${rawPath}`);
      } else if (!staticExists(decodeURIComponent(rawPath))) problems.push(`${where}: ${url} is not a page and not a file in static/`);
    }
  }
  return [...new Set(problems)];
}

/** A source inside this package (content/, src/ or web/, the Python planner service): read next to the package, never through NUMBERS_SOURCE_ROOT. The repository root's own web/ is a different, older copy and is not reachable by this name. */
export const isPackageSource = (source: string) => /^(content|src|web)\//.test(source);

/**
 * Whether git tracks `source` in any of `roots`. Throws (never guesses) when git cannot answer: git missing, or a root that is not a
 * repository. The path goes to git as a literal pathspec, so a `*`, `?` or `[` in it is never a pattern. `git ls-files --error-unmatch` exits 0 for a tracked path and 1 for an untracked one; anything else is an error.
 */
export function gitState(roots: string[], source: string): 'tracked' | 'untracked' {
  if (!roots.length) throw new Error('no root to ask git about');
  for (const r of roots) {
    const res = spawnSync('git', ['-C', r, 'ls-files', '--error-unmatch', '--', `:(literal)${source}`], {encoding: 'utf8'});
    if (res.error) throw new Error(`git is not available (${res.error.message})`);
    if (res.status === 0) return 'tracked';
    if (res.status !== 1) throw new Error(`git failed in ${r} (exit ${res.status}): ${String(res.stderr).trim().split('\n')[0]}`);
  }
  return 'untracked';
}

/** numbers.json "untracked": {path: reason}. The only sources CI may skip, and only while git also says they are untracked. */
export function untrackedAllowlist(contentDir: string): Map<string, string> {
  const raw = (readJson(makeCtx(contentDir), 'data', 'numbers.json').untracked ?? {}) as Record<string, unknown>;
  const out = new Map<string, string>();
  for (const [file, reason] of Object.entries(raw)) {
    if (typeof reason !== 'string' || reason.trim().length < 10) throw new Error(`numbers.json untracked["${file}"] needs a reason of at least 10 characters`);
    out.set(file, reason.trim());
  }
  return out;
}

/**
 * Decides what to do with a source that no root holds, when NUMBERS_SOURCE_ROOT is set and CI asked to skip untracked reports.
 * Skippable only if the source is in the allowlist AND git says it is untracked. A path that is not allowlisted (a typo, a rename, a
 * deletion), an allowlisted path that git tracks, and any git error are all problems, whatever git would say otherwise.
 */
export function judgeMissing(roots: string[], source: string, allow: Map<string, string>): {skip: string} | {problem: string} {
  const reason = allow.get(source);
  if (reason === undefined) return {problem: `${source} is not reachable and is not in the "untracked" allowlist of numbers.json (a typo, a rename or a deleted file, not an author-local report)`};
  try {
    return gitState(roots, source) === 'untracked'
      ? {skip: reason}
      : {problem: `${source} is tracked by git but missing from the checkout, although numbers.json lists it as untracked`};
  } catch (e) {
    return {problem: `${source} is not reachable and git could not say whether it is tracked (${(e as Error).message})`};
  }
}

/**
 * Checks every registry entry, and every `checks` block of a generated chart, against its source file.
 *   Package sources ("content/...", "src/...", "web/..."): looked up next to the content folder, always checked, a missing file is a problem.
 *   Outside sources ("research/...", "controllers/...", "india/...", "tests/..."): looked up only under `roots` (NUMBERS_SOURCE_ROOT, the
 *   main checkout). Unreachable: skipped with a log line by default, a problem under --strict, and a problem whenever
 *   NUMBERS_SOURCE_ROOT was given (explicitRoot), because then the caller expects every source to be reachable.
 *   CI sets skipUntracked (NUMBERS_SKIP_UNTRACKED=1) next to NUMBERS_SOURCE_ROOT: a source is then skipped (and named in the log) only if
 *   numbers.json lists it under "untracked" with a reason AND git says no root tracks it, see judgeMissing(). Everything else that is
 *   missing is a problem, as is a git error. The full run, with the main checkout as the root and no skipUntracked, is the gate.
 * A generated chart's `inputs` that name files are held to the same rule: with a root given (or --strict) a missing
 * input is a problem, so a chart can no longer pass because its source silently was not there.
 */
export function checkRegistry(contentDir: string, roots: string[], opts: {explicitRoot?: boolean; strict?: boolean; skipUntracked?: boolean} = {}): {checked: number; skipped: string[]; problems: string[]} {
  const ctx = makeCtx(contentDir);
  const pkg = path.dirname(ctx.dir);
  const skipped: string[] = [], problems: string[] = [];
  let checked = 0;
  const allow = untrackedAllowlist(contentDir);
  const skipping = !!opts.explicitRoot && !!opts.skipUntracked && !opts.strict;
  // returns the file to read, or undefined (already reported or skipped)
  const locate = (who: string, source: string): string | undefined => {
    if (isPackageSource(source)) {
      const f = path.resolve(pkg, source);
      if (fs.existsSync(f)) return f;
      problems.push(`numbers.json ${who}: ${source} is missing from the package`);
      return undefined;
    }
    const root = roots.find((r) => fs.existsSync(path.resolve(r, source)));
    if (root) return path.resolve(root, source);
    if (skipping) {
      const j = judgeMissing(roots, source, allow);
      if ('skip' in j) skipped.push(`${who}: ${source} (untracked: ${j.skip})`);
      else problems.push(`numbers.json ${who}: ${j.problem}`);
    } else if (opts.explicitRoot) problems.push(`numbers.json ${who}: ${source} is not reachable under ${roots.join(' or ')} (NUMBERS_SOURCE_ROOT is set, so every source must be)`);
    else if (opts.strict) problems.push(`numbers.json ${who}: ${source} is not reachable and strict mode does not allow skipping it (set NUMBERS_SOURCE_ROOT to the main checkout)`);
    else skipped.push(`${who} (${source})`);
    return undefined;
  };
  for (const e of pinnedEntriesIn(ctx)) {
    const file = locate(e.id, e.source);
    if (!file) continue;
    checked++;
    const text = fs.readFileSync(file, 'utf8');
    for (const n of e.needles) if (!text.includes(n)) problems.push(`numbers.json ${e.id}: "${n}" not found in ${e.source}`);
    for (const v of e.values) {
      const shown = v.split('=')[0].replace(/^\+/, '');
      if (!v.includes('=') && !e.needles.some((n) => n.includes(shown))) problems.push(`numbers.json ${e.id}: ${v} is not inside any needle`);
    }
  }
  for (const g of generatedEntriesIn(ctx)) {
    for (const c of g.checks ?? []) {
      const file = locate(`generated ${g.chart}`, c.source);
      if (!file) continue;
      checked++;
      const text = fs.readFileSync(file, 'utf8');
      for (const n of c.needles) if (!text.includes(n)) problems.push(`numbers.json generated ${g.chart}: "${n}" not found in ${c.source}`);
    }
    for (const input of g.inputs) {
      if (!/^[\w./-]+\.(py|json|md)$/.test(input) || isPackageSource(input)) continue; // a description, not a path
      if (roots.some((r) => fs.existsSync(path.resolve(r, input)))) continue;
      if (skipping) {
        const j = judgeMissing(roots, input, allow);
        if ('skip' in j) skipped.push(`generated ${g.chart} input: ${input} (untracked: ${j.skip})`);
        else problems.push(`numbers.json generated ${g.chart}: input ${j.problem}`);
      } else if (opts.explicitRoot || opts.strict) problems.push(`numbers.json generated ${g.chart}: input ${input} is not reachable under ${roots.join(' or ') || 'NUMBERS_SOURCE_ROOT'}, so the chart cannot be traced to its source`);
      else skipped.push(`generated ${g.chart} input (${input})`);
    }
  }
  // An allowlist that outlives its sources would excuse a future typo: every entry must still be a source or an input.
  const named = new Set<string>([...pinnedEntriesIn(ctx).map((e) => e.source), ...generatedEntriesIn(ctx).flatMap((g) => [...(g.checks ?? []).map((c) => c.source), ...g.inputs])]);
  for (const file of allow.keys()) if (!named.has(file)) problems.push(`numbers.json untracked["${file}"] is not the source or input of any entry; remove it`);
  return {checked, skipped: [...new Set(skipped)], problems};
}

// ---- Default site (the committed content/) ----

let defaults: {ctx: Ctx; pages: Page[]} | undefined;
const site = () => (defaults ??= (() => {
  const ctx = makeCtx(CONTENT_DIR);
  return {ctx, pages: ['index', ...SLUGS].map((slug) => parse(ctx, slug + '.md')).sort((a, b) => a.order - b.order)};
})());

export const generatedEntries = (): GeneratedEntry[] => generatedEntriesIn(site().ctx);
export const pinnedEntries = (): PinnedEntry[] => pinnedEntriesIn(site().ctx);
export const checkNumber = (value: string, where: string): void => checkNumberIn(site().ctx, value, where);
export const loadChart = (name: string): {spec: ChartSpec; bound: boolean} => loadChartIn(site().ctx, name);

export function getPages(): Page[] {
  return site().pages.filter((p) => p.slug !== 'index');
}

export function getPage(slug: string): Page | undefined {
  return SLUGS.includes(slug) ? site().pages.find((p) => p.slug === slug) : undefined;
}

export function getHome(): Page {
  return site().pages.find((p) => p.slug === 'index') as Page;
}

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
