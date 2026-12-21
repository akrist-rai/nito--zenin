// Copies the repository-root decision.md into content/generated/ so the site renders it.
// Usage: node tools/sync-decision-log.mjs [--check]
//   DECISION_LOG=/path/to/decision.md overrides the source (default: ../decision.md).
// With no source file the committed copy is kept, so a checkout without decision.md still builds.
// --check exits 1 when the copy differs from the source (use it to see if the site is stale).
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(process.env.DECISION_LOG || resolve(root, '..', 'decision.md'));
const target = resolve(root, 'content', 'generated', 'decision.md');

if (!existsSync(source)) {
  console.warn(`sync-decision-log: ${source} not found; keeping the committed copy.`);
  process.exit(0);
}
const next = readFileSync(source, 'utf8');
// Decision numbers must be unique and ascending (two agents once both wrote D33). Fail before copying.
let previous = 0;
for (const [, id] of next.matchAll(/^## D(\d{2,}) ·/gm)) {
  if (Number(id) <= previous) {
    console.error(`sync-decision-log: D${id} is ${Number(id) === previous ? 'a duplicate' : 'out of order'} in ${source}; numbers must be unique and ascending.`);
    process.exit(1);
  }
  previous = Number(id);
}
const same = existsSync(target) && readFileSync(target, 'utf8') === next;
if (process.argv.includes('--check')) {
  console.log(same ? 'decision log copy is current' : 'decision log copy is STALE: run npm run sync');
  process.exit(same ? 0 : 1);
}
if (!same) {
  mkdirSync(dirname(target), {recursive: true});
  writeFileSync(target, next);
  console.log('sync-decision-log: updated content/generated/decision.md');
}
