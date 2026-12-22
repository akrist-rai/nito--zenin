// Renders the guide at build time and writes the two files the Svelte site reads:
//   src/lib/generated/pages.json      every page: slug, title, tldr, status, decisions, html (charts and diagrams drawn
//                                      in), headings, tags, charts, ... (the markdown source `body` is left out)
//   src/lib/generated/moved.json      old page addresses and the page that now holds their content
//   src/lib/generated/decisions.json  the parsed decision log (D1 to the latest), from the repository-root decision.md
// Both are regenerable and git-ignored. Runs the same checks as check-content.ts first; any failure exits 1 and
// writes nothing. Usage: bun scripts/build-content.ts [--content <dir>] [--decision <file>] [--out <dir>]
import {mkdirSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {MOVED} from '../src/lib/content';
import {redact} from '../src/lib/generated';
import {parseArgs, runChecks} from './_shared';
import {sync} from './sync-decision-log';

try {
  const a = parseArgs(process.argv.slice(2));
  const status = sync(['--content', a.content, '--decision', a.decision]);
  if (status) process.exit(status);
  const r = runChecks(a, {requireFreshCopy: false});
  for (const n of r.notes) console.log('build-content: ' + n);
  if (r.problems.length) {
    for (const p of r.problems) console.error('build-content: ' + p);
    process.exit(1);
  }
  mkdirSync(a.out, {recursive: true});
  const pages = r.pages.map(({body: _body, ...page}) => page);
  writeFileSync(resolve(a.out, 'pages.json'), JSON.stringify(pages) + '\n');
  // Old addresses that now point at another page (each is built as a short static page that refreshes to its target).
  const moved = Object.entries(MOVED).map(([slug, target]) => ({slug, target, title: pages.find((p) => p.slug === target)?.title ?? target}));
  writeFileSync(resolve(a.out, 'moved.json'), JSON.stringify(moved) + '\n');
  // The log is written for the team: the same redaction the rendered log page uses (account names, machine paths)
  // is applied to every text field, because the Svelte routes import this file directly.
  const decisions = r.decisions.map((d) => ({...d, title: redact(d.title), decision: redact(d.decision), why: redact(d.why), considered: redact(d.considered), cost: redact(d.cost)}));
  writeFileSync(resolve(a.out, 'decisions.json'), JSON.stringify(decisions) + '\n');
  console.log(`build-content: wrote ${pages.length} pages and ${r.decisions.length} decisions to ${a.out}`);
} catch (e) {
  console.error('build-content: ' + (e as Error).message);
  process.exit(1);
}
