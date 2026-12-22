// Fails (exit 1) on any content rule the build enforces; changes nothing.
// Usage: bun scripts/check-content.ts [--content <dir>] [--decision <file>] [--strict]
// Pinned-number sources inside the package (content/...) are always checked. Sources outside it are read only from NUMBERS_SOURCE_ROOT
// (one root or several, separated like PATH): skipped with a log line when it is unset, and every one must be reachable when it is set or
// --strict is given (then no entry may be skipped). CI=1 does NOT turn on
// strict mode: GitHub Actions sets it and those sources can never be reachable there.
// Fatal: figure or image without alt text, unknown status tag, unknown chart or chart type, chart spec problems
// (description under 40 characters, missing source, value outside its interval), a number in a metric card or
// chart that the registry does not pin, a page without a ::tldr, an internal link, anchor or image that does not
// exist, a cited decision that is not in the log, duplicate or descending decision numbers (with the line number),
// a stale copy of the decision log, a registry entry whose source lacks its quoted text.
import {parseArgs, runChecks} from './_shared';

try {
  const r = runChecks(parseArgs(process.argv.slice(2)), {requireFreshCopy: true});
  for (const n of r.notes) console.log('check-content: ' + n);
  if (r.problems.length) {
    for (const p of r.problems) console.error('check-content: ' + p);
    console.error(`check-content: ${r.problems.length} problem${r.problems.length === 1 ? '' : 's'}`);
    process.exit(1);
  }
  console.log(`check-content: ok: ${r.pages.length} pages, ${r.charts} charts drawn, ${r.decisions.length} decisions`);
} catch (e) {
  console.error('check-content: ' + (e as Error).message);
  process.exit(1);
}
