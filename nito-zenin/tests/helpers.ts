// Shared paths and fixtures for the content tests.
//
// `site` is the Bun workspace root (nito-zenin/). `repo` is the repository root, one level above it.
// Files outside the package (Python code, research notes) are read only through NUMBERS_SOURCE_ROOT, see outsideFile().
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter, join, resolve} from 'node:path';
import {trackedIn} from '../src/lib/content';

export const site = resolve(import.meta.dir, '..');
export const repo = resolve(site, '..');
export const read = (p: string) => readFileSync(resolve(site, p), 'utf8');

const scratch: string[] = [];
process.on('exit', () => { for (const d of scratch) rmSync(d, {recursive: true, force: true}); });

export type Fixture = {
  root: string;
  content: string;
  decision: string;
  out: string;
  page: (slug: string) => string;
  edit: (slug: string, fn: (text: string) => string) => void;
  editFile: (rel: string, fn: (text: string) => string) => void;
  args: string[];
};

// A scratch copy of content/ and the decision log that a test may break on purpose. src/diagrams, src/lib, web/ and static/
// are linked, not copied.
export function fixture(): Fixture {
  const root = mkdtempSync(join(tmpdir(), 'nito-content-'));
  scratch.push(root);
  const content = join(root, 'content');
  cpSync(resolve(site, 'content'), content, {recursive: true});
  mkdirSync(join(root, 'src'), {recursive: true});
  symlinkSync(resolve(site, 'src/diagrams'), join(root, 'src/diagrams'));
  // registry sources inside the package that are not content/: the planner's Python service and a Svelte component
  symlinkSync(resolve(site, 'src/lib'), join(root, 'src/lib'));
  symlinkSync(resolve(site, 'web'), join(root, 'web'));
  symlinkSync(resolve(site, 'static'), join(root, 'static'));
  const decision = join(root, 'decision.md');
  cpSync(resolve(repo, 'decision.md'), decision);
  const out = join(root, 'out');
  const page = (slug: string) => join(content, slug + '.md');
  const editFile = (rel: string, fn: (text: string) => string) => {
    const file = join(content, rel);
    writeFileSync(file, fn(readFileSync(file, 'utf8')));
  };
  return {
    root, content, decision, out, page,
    edit: (slug, fn) => editFile(slug + '.md', fn),
    editFile,
    args: ['--content', content, '--decision', decision, '--out', out],
  };
}

// NUMBERS_SOURCE_ROOT and NUMBERS_SKIP_UNTRACKED are blanked unless the test sets them, so the ambient environment cannot change a result.
/**
 * Makes the fixture's pinned-number registry independent of the real repository: every entry's source (and every
 * `checks` block of a generated chart) becomes a package file in the fixture, content/sources/<id>.txt, that holds exactly
 * its needles, and one extra entry, "ghost", has a source outside the package ("never-created/ghost-source.md") that no
 * root can reach. Returns the ghost's path.
 */
export function hermeticRegistry(f: Fixture): string {
  const dir = join(f.content, 'sources');
  mkdirSync(dir, {recursive: true});
  const ghost = 'never-created/ghost-source.md';
  f.editFile('data/numbers.json', (text) => {
    const reg = JSON.parse(text);
    for (const e of reg.numbers) {
      writeFileSync(join(dir, e.id + '.txt'), e.needles.join('\n'));
      e.source = `content/sources/${e.id}.txt`;
    }
    for (const g of reg.generated ?? []) {
      (g.checks ?? []).forEach((c: {source: string; needles: string[]}, i: number) => {
        writeFileSync(join(dir, `gen-${g.chart}-${i}.txt`), c.needles.join('\n'));
        c.source = `content/sources/gen-${g.chart}-${i}.txt`;
      });
      g.inputs = ['a description, not a path'];
    }
    reg.numbers.push({id: 'ghost', values: ['1'], source: ghost, needles: ['1']});
    return JSON.stringify(reg, null, 1);
  });
  return ghost;
}

/** NUMBERS_SKIP_UNTRACKED=1 (CI): sources that are unreachable and not tracked by git are skipped with a log line, not failed. */
export const skipUntracked = process.env.NUMBERS_SKIP_UNTRACKED === '1';
/** Options for checkRegistry that mirror the environment (the same ones scripts/check-content.ts uses). */
export const registryOptions = () => ({explicitRoot: sourceRoots().length > 0, skipUntracked});

/** The roots named by NUMBERS_SOURCE_ROOT (one, or several separated like PATH). Empty when it is unset. */
export const sourceRoots = (): string[] => (process.env.NUMBERS_SOURCE_ROOT ?? '').split(delimiter).filter(Boolean);
/**
 * The only way a test reads a file outside the package (the Python code, research notes, the planner pages): through
 * NUMBERS_SOURCE_ROOT. Returns undefined when the variable is unset, so the test can skip with a log line; when it is set
 * and the file is in none of its roots that is a failure, never a skip.
 */
export function outsideFile(rel: string): string | undefined {
  const roots = sourceRoots();
  if (!roots.length) return undefined;
  const root = roots.find((r) => existsSync(resolve(r, rel)));
  // CI (NUMBERS_SKIP_UNTRACKED=1): a file that git does not track is a research report only the author's checkout holds.
  if (!root && skipUntracked && !trackedIn(roots, rel)) return undefined;
  if (!root) throw new Error(`NUMBERS_SOURCE_ROOT is set but ${rel} is in none of: ${roots.join(', ')}`);
  return resolve(root, rel);
}
/** Reads `rel` from NUMBERS_SOURCE_ROOT and hands it to `fn`; without the variable, logs that the check was skipped. */
export function withOutside(rel: string, fn: (text: string) => void): boolean {
  const f = outsideFile(rel);
  if (!f) { console.log(`skipped (NUMBERS_SOURCE_ROOT unset, or ${rel} not tracked by git): reads ${rel}`); return false; }
  fn(readFileSync(f, 'utf8'));
  return true;
}

export function run(script: string, args: string[], env: Record<string, string> = {}) {
  const r = Bun.spawnSync([process.execPath, resolve(site, 'scripts', script), ...args], {cwd: site, env: {...process.env, NUMBERS_SOURCE_ROOT: '', NUMBERS_SKIP_UNTRACKED: '', ...env}});
  return {status: r.exitCode, stdout: r.stdout.toString(), stderr: r.stderr.toString()};
}
