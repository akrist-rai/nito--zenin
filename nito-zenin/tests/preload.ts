// `bun test` run directly skips the package's `pretest` hook, and the generated files (src/lib/generated/*.json) are
// git-ignored, so a fresh checkout has none. This preload builds them when they are missing or older than their inputs
// (content/, decision.md), and writes content/generated/decision.md, so `bun test` works the first time and after a content edit.
import {existsSync, readdirSync, statSync} from 'node:fs';
import {join, resolve} from 'node:path';

const root = resolve(import.meta.dir, '..');
const generated = ['pages.json', 'moved.json', 'decisions.json'].map((f) => join(root, 'src/lib/generated', f));
// The copy of the decision log that the build renders is generated too (git-ignored); build-content.ts writes it before anything reads it.
const decisionCopy = join(root, 'content/generated/decision.md');

const newest = (dir: string): number => {
  let t = 0;
  for (const e of readdirSync(dir, {withFileTypes: true})) {
    const p = join(dir, e.name);
    t = Math.max(t, e.isDirectory() ? newest(p) : statSync(p).mtimeMs);
  }
  return t;
};
// Inputs: the markdown and data, the diagrams, the renderer (src/lib/*.ts, not the generated folder) and the decision log.
const lib = readdirSync(join(root, 'src/lib'), {withFileTypes: true}).filter((e) => e.isFile()).map((e) => statSync(join(root, 'src/lib', e.name)).mtimeMs);
const decision = resolve(root, '../decision.md');
const inputs = Math.max(newest(join(root, 'content')), newest(join(root, 'src/diagrams')), ...lib, existsSync(decision) ? statSync(decision).mtimeMs : 0);
const missing = [...generated, decisionCopy].some((f) => !existsSync(f));
const stale = !missing && generated.some((f) => statSync(f).mtimeMs < inputs);

if (missing || stale) {
  // The generated pages bake in BASE_PATH, so a test run builds them for the plain site whatever the environment says.
  const {BASE_PATH: _base, ...env} = process.env;
  const r = Bun.spawnSync([process.execPath, join(root, 'scripts/build-content.ts')], {cwd: root, env, stdout: 'inherit', stderr: 'inherit'});
  if (r.exitCode !== 0) throw new Error('tests/preload.ts: bun scripts/build-content.ts failed; fix the content first (bun run check)');
}
