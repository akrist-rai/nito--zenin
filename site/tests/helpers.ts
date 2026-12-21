// Shared paths and fixtures for the content tests.
//
// `site` is the Bun workspace root (today site/, after the swap nito-zenin/). `repo` is the repository root.
// Some files the old guide tests read live outside the workspace until the old stack is removed (the legacy
// simulator, the old shell, the Python planner pages); `legacy()` finds them in either place.
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';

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
 * Makes the fixture's pinned-number registry independent of the real repository: every entry's source becomes a file
 * in the fixture that holds exactly its needles (absolute path, `untracked` removed), and one extra entry, "ghost",
 * is marked untracked with an absolute source path that is never created. Returns the ghost's path.
 */
export function hermeticRegistry(f: Fixture): string {
  const dir = join(f.root, 'sources');
  mkdirSync(dir, {recursive: true});
  const ghost = join(f.root, 'never-created', 'ghost-source.md');
  f.editFile('data/numbers.json', (text) => {
    const reg = JSON.parse(text);
    for (const e of reg.numbers) {
      const file = join(dir, e.id + '.txt');
      writeFileSync(file, e.needles.join('\n'));
      e.source = file;
      delete e.untracked;
    }
    reg.numbers.push({id: 'ghost', values: ['1'], source: ghost, needles: ['1'], untracked: true});
    return JSON.stringify(reg, null, 1);
  });
  return ghost;
}

export function run(script: string, args: string[], env: Record<string, string> = {}) {
  const r = Bun.spawnSync([process.execPath, resolve(site, 'scripts', script), ...args], {cwd: site, env: {...process.env, NUMBERS_SOURCE_ROOT: '', ...env}});
  return {status: r.exitCode, stdout: r.stdout.toString(), stderr: r.stderr.toString()};
}
