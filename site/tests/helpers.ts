// Shared paths and fixtures for the content tests.
//
// `site` is the Bun workspace root (today site/, after the swap nito-zenin/). `repo` is the repository root.
// Some files the old guide tests read live outside the workspace until the old stack is removed (the legacy
// simulator, the old shell, the Python planner pages); `legacy()` finds them in either place.
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter, join, resolve} from 'node:path';

export const site = resolve(import.meta.dir, '..');
export const repo = resolve(site, '..');
export const read = (p: string) => readFileSync(resolve(site, p), 'utf8');

// The directory that holds reference/, src/components/Shell.tsx, web/lab.html and AGENTS.md: the workspace
// itself once the old stack is replaced, the old nito-zenin/ folder until then.
export const legacyRoot = existsSync(resolve(site, 'reference/legacy')) ? site : resolve(repo, 'nito-zenin');
export const legacy = (p: string) => resolve(legacyRoot, p);
export const readLegacy = (p: string) => readFileSync(legacy(p), 'utf8');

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

// A scratch copy of content/ and the decision log that a test may break on purpose. src/diagrams and static/
// are linked, not copied.
export function fixture(): Fixture {
  const root = mkdtempSync(join(tmpdir(), 'nito-content-'));
  scratch.push(root);
  const content = join(root, 'content');
  cpSync(resolve(site, 'content'), content, {recursive: true});
  mkdirSync(join(root, 'src'), {recursive: true});
  symlinkSync(resolve(site, 'src/diagrams'), join(root, 'src/diagrams'));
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

// NUMBERS_SOURCE_ROOT is blanked unless the test sets it, so the ambient environment cannot change a result.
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
  if (!root) throw new Error(`NUMBERS_SOURCE_ROOT is set but ${rel} is in none of: ${roots.join(', ')}`);
  return resolve(root, rel);
}
/** Reads `rel` from NUMBERS_SOURCE_ROOT and hands it to `fn`; without the variable, logs that the check was skipped. */
export function withOutside(rel: string, fn: (text: string) => void): boolean {
  const f = outsideFile(rel);
  if (!f) { console.log(`skipped (set NUMBERS_SOURCE_ROOT): reads ${rel}`); return false; }
  fn(readFileSync(f, 'utf8'));
  return true;
}

export function run(script: string, args: string[], env: Record<string, string> = {}) {
  const r = Bun.spawnSync([process.execPath, resolve(site, 'scripts', script), ...args], {cwd: site, env: {...process.env, NUMBERS_SOURCE_ROOT: '', ...env}});
  return {status: r.exitCode, stdout: r.stdout.toString(), stderr: r.stderr.toString()};
}
