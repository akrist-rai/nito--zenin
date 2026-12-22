// Copies the repository-root decision.md into content/generated/ so the site renders it.
// Usage: bun scripts/sync-decision-log.ts [--check] [--content <dir>] [--decision <file>]
//   DECISION_LOG=/path/to/decision.md overrides the source (default: ../decision.md).
// The copy is git-ignored (generated); the build, the tests (tests/preload.ts) and `bun run check` all write it first.
// With no source file an existing copy is kept.
// Duplicate or descending decision numbers stop it before anything is copied, with the line number.
// --check exits 1 when the copy differs from the source (use it to see if the site is stale).
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {committedCopy, parseArgs, readDecisions} from './_shared';

export function sync(argv: string[]): number {
  const a = parseArgs(argv);
  const target = committedCopy(a.content);
  if (!existsSync(a.decision)) {
    console.warn(`sync-decision-log: ${a.decision} not found; keeping the existing copy, if any.`);
    return 0;
  }
  try {
    readDecisions(a.decision);
  } catch (e) {
    console.error(`sync-decision-log: ${(e as Error).message} (in ${a.decision})`);
    return 1;
  }
  const next = readFileSync(a.decision, 'utf8');
  const same = existsSync(target) && readFileSync(target, 'utf8') === next;
  if (a.check) {
    console.log(same ? 'decision log copy is current' : 'decision log copy is STALE: run bun run sync');
    return same ? 0 : 1;
  }
  if (!same) {
    mkdirSync(dirname(target), {recursive: true});
    writeFileSync(target, next);
    console.log(`sync-decision-log: updated ${target}`);
  }
  return 0;
}

if (import.meta.main) {
  try {
    process.exit(sync(process.argv.slice(2)));
  } catch (e) {
    console.error(`sync-decision-log: ${(e as Error).message}`);
    process.exit(1);
  }
}
