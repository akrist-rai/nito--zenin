// Shared by build-content.ts, check-content.ts and sync-decision-log.ts.
import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {parseDecisions, type Decision} from '../server/decisions';
import {checkLinks, checkRegistry, CONTENT_DIR, loadPages, MOVED, SITE_ROOT, SLUGS, type Page} from '../src/lib/content';

export const REPO_ROOT = resolve(SITE_ROOT, '..');

export type Args = {content: string; decision: string; out: string; check: boolean; strict: boolean};

/** --content <dir> --decision <file> --out <dir> --check --strict. Strict (no registry entry may be skipped) is on only with the explicit flag, never because CI is set: GitHub Actions sets CI=1 and the untracked research sources can never be reachable there. DECISION_LOG overrides the default decision file. */
export function parseArgs(argv: string[]): Args {
  const args: Args = {
    content: CONTENT_DIR,
    decision: resolve(process.env.DECISION_LOG || resolve(REPO_ROOT, 'decision.md')),
    out: resolve(SITE_ROOT, 'src/lib/generated'),
    check: false,
    strict: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') args.check = true;
    else if (a === '--strict') args.strict = true;
    else if (a === '--content' || a === '--decision' || a === '--out') {
      const v = argv[++i];
      if (!v) throw new Error(`${a} needs a value`);
      args[a.slice(2) as 'content' | 'decision' | 'out'] = resolve(v);
    } else throw new Error(`Unknown argument ${a}`);
  }
  return args;
}

export const committedCopy = (content: string) => resolve(content, 'generated', 'decision.md');

/** Parses decision.md with the server's parser; its errors name the line. */
export function readDecisions(file: string): Decision[] {
  return parseDecisions(readFileSync(file, 'utf8'));
}

export type Checked = {pages: Page[]; decisions: Decision[]; problems: string[]; notes: string[]; charts: number};

/**
 * Loads every page (which stops at the first fatal content error: unknown status tag, figure without alt text,
 * unknown chart or chart type, unpinned number, missing ::tldr, unknown decision) and then collects the softer
 * problems: dead internal links and anchors, missing images, a stale decision copy, registry entries whose
 * source does not contain their needles.
 */
export function runChecks(a: Args, opts: {requireFreshCopy: boolean}): Checked {
  const notes: string[] = [];
  const problems: string[] = [];
  const copy = committedCopy(a.content);
  const haveSource = existsSync(a.decision);
  let decisions: Decision[];
  if (haveSource) {
    decisions = readDecisions(a.decision);
    if (opts.requireFreshCopy && (!existsSync(copy) || readFileSync(copy, 'utf8') !== readFileSync(a.decision, 'utf8'))) {
      problems.push(`content/generated/decision.md is stale: run bun run sync (source ${a.decision})`);
    }
  } else {
    notes.push(`decision.md not found at ${a.decision}; using the committed copy ${copy}`);
    decisions = readDecisions(copy);
  }
  const decisionFile = haveSource ? a.decision : copy;
  const pages = loadPages(a.content, {decisionFile});
  problems.push(...checkLinks(pages, a.content, {decisionFile}));
  // Every old address keeps working: a moved slug must not also be a page, and must point at a page.
  for (const [from, to] of Object.entries(MOVED)) {
    if (SLUGS.includes(from) || from === 'index') problems.push(`MOVED: "${from}" is a page, so it cannot also be a moved address`);
    if (!SLUGS.includes(to)) problems.push(`MOVED: "${from}" points to "${to}", which is not a page`);
  }
  const explicit = process.env.NUMBERS_SOURCE_ROOT || undefined;
  const roots = [REPO_ROOT, explicit].filter((r): r is string => !!r);
  const reg = checkRegistry(a.content, roots, {explicitRoot: !!explicit, strict: a.strict});
  problems.push(...reg.problems);
  notes.push(`pinned numbers: ${reg.checked} registry entries checked against their source`
    + (reg.skipped.length ? `; ${reg.skipped.length} untracked entries skipped because their source is not reachable (set NUMBERS_SOURCE_ROOT to the main checkout to check them): ${reg.skipped.join(', ')}` : ''));
  return {pages, decisions, problems, notes, charts: pages.reduce((n, p) => n + p.charts.length, 0)};
}
