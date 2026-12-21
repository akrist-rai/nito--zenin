import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {getPage, getPages, getHome} from '../src/lib/content.ts';
import {render} from '../src/lib/markdown.ts';
import {redact, decisionLogMarkdown, decisionListHtml, dataStatusMarkdown, parseDecisions, summaryLine, themesFor, THEMES} from '../src/lib/generated.ts';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

const options = {href: (u) => u, diagram: () => ''};
const SAMPLE = `# Decision log

Intro paragraph.

---

## D01 · 2026-12-20 · First
**Decision.** Do a thing, see D02.
**Why.** Because.

## D02 · 2026-12-21 08:50 · Second | with a pipe
**Decision.** Reverses D01. Not D99, and not \`D01\` in code.
`;

test('Decision log: one anchored row per entry, a one-line summary, themes, filters and references linked', () => {
  const {entries} = parseDecisions(SAMPLE);
  assert.deepEqual(entries.map((e) => e.id), ['D01', 'D02']);
  assert.ok(entries.every((e) => e.themes.length >= 1));
  const md = decisionLogMarkdown(SAMPLE);
  assert.match(md, /^::decisionlog$/m);
  assert.match(md, /## All decisions \{#index\}/);
  const html = render(md, {...options, decisions: () => decisionListHtml(SAMPLE, options)});
  assert.match(html, /<tr class="dec" id="D01" data-themes="[a-z ]+">/);
  assert.match(html, /<tr class="dec" id="D02"/);
  assert.match(html, /<h2 id="index">All decisions<\/h2>/);
  assert.match(html, /<a href="#D02">D02<\/a>\./); // D02 referenced in D01 becomes a link
  assert.match(html, /<code>D01<\/code>/);       // but not inside code
  assert.ok(!html.includes('D99</a>'));            // and unknown ids are left alone
  assert.match(html, /<th scope="col">Cost if wrong<\/th>/);
  assert.match(html, /<input type="radio" name="dec-theme" id="dec-all" checked>/);
  assert.match(html, /<details><summary>Full entry/);
  assert.equal(summaryLine(entries[0].body), 'Do a thing, see D02.');
  assert.throws(() => render('::decisionlog', options), /only available/);
});

test('The public log hides account names and machine paths without editing the source', () => {
  assert.equal(redact('Created `akrist-rai/nito-zenin-collector` with --private'), 'Created the private collector repository with --private');
  assert.equal(redact('see /run/media/x/y/z.md now'), 'see (a local path) now');
  assert.equal(redact('plain text'), 'plain text');
});

test('Decision numbers must be unique and ascending (two agents once both wrote D33)', () => {
  const dup = SAMPLE + '\n## D02 · 2026-12-22 · Again\n**Decision.** Duplicate.\n';
  assert.throws(() => parseDecisions(dup), /D02 is a duplicate/);
  const back = SAMPLE.replace('## D02', '## D00');
  assert.throws(() => parseDecisions(back), /D00 is out of order/);
  // The sync tool refuses the same file before copying it.
  const dir = mkdtempSync(join(tmpdir(), 'declog-'));
  writeFileSync(join(dir, 'decision.md'), dup);
  const run = spawnSync(process.execPath, ['tools/sync-decision-log.mjs'], {env: {...process.env, DECISION_LOG: join(dir, 'decision.md')}, encoding: 'utf8'});
  assert.equal(run.status, 1);
  assert.match(run.stderr, /duplicate/);
});

test('Themes come from a [tag] in the title, then the hand-made table, then keywords, then "process"', () => {
  const t = (id, title, body = '', table = {}) => themesFor(id, title, body, table);
  assert.deepEqual(t('D40', '[detector, site] New thing'), {themes: ['detector', 'site'], title: 'New thing'});
  assert.deepEqual(t('D01', 'Anything', '', {D01: ['data']}).themes, ['data']);
  assert.deepEqual(t('D41', 'Run the collector in the cloud').themes, ['data']);
  assert.deepEqual(t('D42', 'Something unrelated').themes, ['process']);
  const table = JSON.parse(readFileSync(new URL('../content/data/decision-themes.json', import.meta.url), 'utf8')).themes;
  for (const [id, list] of Object.entries(table)) for (const theme of list) assert.ok(THEMES.includes(theme), id + ' ' + theme);
});

test('Decision log: a source without entries is an error, not an empty page', () => {
  assert.throws(() => decisionLogMarkdown('# Decision log\n\nnothing'), /no entries/);
});

test('The Decision log page lists every entry of the copied source and is current when the source exists', () => {
  const page = getPage('decision-log');
  const copy = readFileSync(new URL('../content/generated/decision.md', import.meta.url), 'utf8');
  const {entries} = parseDecisions(copy);
  assert.ok(entries.length >= 38);
  for (const e of entries) assert.ok(page.html.includes(`id="${e.id}"`), e.id);
  assert.equal(page.dateLabel, 'Latest entry');
  // build and test scripts sync first, so a stale copy here means the sync step is broken.
  const source = process.env.DECISION_LOG || new URL('../../decision.md', import.meta.url);
  if (existsSync(source)) assert.equal(readFileSync(source, 'utf8'), copy);
});

test('Data status renders from the committed JSON with its date and the 72-pair target', () => {
  const data = JSON.parse(readFileSync(new URL('../content/data/data-status.json', import.meta.url), 'utf8'));
  const md = dataStatusMarkdown(data);
  assert.match(md, /\*\*\d{4}-\d{2}-\d{2} \d{2}:\d{2} IST\*\*/);
  for (const c of data.cities) assert.ok(md.includes(c.city.charAt(0).toUpperCase() + c.city.slice(1)));
  assert.match(md, /72 \(\d+% there\)/);
  assert.match(md, /\*\*0\*\*/); // an uncovered day-part is shown in bold, not hidden
  assert.throws(() => dataStatusMarkdown({...data, schema: 2}), /schema/);
  const page = getPage('how-we-collect-city-data');
  assert.equal(page.dateLabel, 'Data as of');
  assert.ok(page.html.includes('id="day-parts"'));
});

test('Status labels are words, and an unknown label fails the build', () => {
  assert.match(render('x {tag:simulated} y', options), /<span class="tag tag-simulated">simulated<\/span>/);
  assert.match(render('{tag:not-built}', options), />not built</);
  assert.throws(() => render('{tag:proven}', options), /Unknown status tag/);
});

test('Headings may carry their own anchor, and frames only load local or https pages', () => {
  assert.match(render('## Why a thing {#thing}', options), /<h2 id="thing">Why a thing<\/h2>/);
  assert.match(render('::frame /a/b.html | Title', options), /<iframe src="\/a\/b.html" title="Title"/);
  assert.throws(() => render('::frame javascript:x | Title', options), /Invalid frame/);
  assert.match(render('| A |\n|---|\n| b |', options), /<th scope="col">A<\/th>/);
});

test('Every page that quotes a coordination number gives both baselines, and the old detector framing is gone', () => {
  const all = [getHome(), ...getPages()];
  const text = Object.fromEntries(all.map((p) => [p.slug, p.body]));
  for (const slug of ['scoreboard', 'evidence', 'route-lab']) {
    for (const needle of ['9.09%', '0.18%', '35 of 40']) assert.ok(text[slug].includes(needle), `${slug} lacks ${needle}`);
  }
  assert.ok(getHome().body.includes('9.09%') && getHome().body.includes('0.18%'));
  for (const p of all) {
    if (p.slug === 'decision-log') continue; // quotes the log verbatim, including old entries
    // The scoreboard may name the old figure, once, as history.
    if (p.slug !== 'scoreboard') assert.doesNotMatch(p.body, /9\.1% (fewer|less|saving)/i, p.slug + ' still quotes the old headline');
    assert.doesNotMatch(p.body, /after one minute|within 60 s|81% (vs|against|versus)|\b81% of/i, p.slug + ' repeats the old detector framing');
  }
});

test('The softmax saving is shown as a temperature sweep, with the 0.18% placed in its flat region', () => {
  // Same values as TEMPERATURE_SWEEP in tests/test_site_numbers.py, which re-runs the replay.
  const cells = ['5.22%', '3.44%', '2.49%', '2.76%', '1.79%', '1.32%', '0.18%', '0.84%', '1.38%', '-0.05%', '0.87%', '1.84%', '0.06%', '1.04%', '2.34%', '0.16%', '1.13%'];
  const wins = ['40 of 40', '35 of 40', '15 of 40', '24 of 40', '32 of 40'];
  for (const slug of ['scoreboard', 'route-lab']) {
    const body = getPage(slug).body;
    for (const c of [...cells, ...wins]) assert.ok(body.includes(c), `${slug} sweep lacks ${c}`);
    assert.match(body, /essentially tied/, slug + ' lacks the flat-region statement');
    assert.match(body, /large only if riders are very sensitive/, slug + ' lacks the sensitivity statement');
    assert.match(body, /no trend|does not support a trend/, slug + ' may overclaim a trend');
  }
  for (const needle of ['-0.05%', '5.22%', 'essentially tied']) assert.ok(getPage('evidence').body.includes(needle), 'evidence lacks ' + needle);
  assert.ok(getHome().body.includes('essentially tied'));
  const lab = readFileSync(new URL('../web/lab.html', import.meta.url), 'utf8');
  for (const needle of ['assumed 30 s', 'essentially tied', '-0.05%', '5.22%']) assert.ok(lab.includes(needle), 'lab.html lacks ' + needle);
  // No page may still say a sweep was not run.
  for (const p of [getHome(), ...getPages()]) {
    if (p.slug !== 'decision-log') assert.doesNotMatch(p.body, /not run a sensitivity sweep|have not tried other temperatures|no sensitivity sweep/i, p.slug);
  }
});

test('Detector figures on the site match the final comparison note and say what they are', () => {
  const page = getPage('detector').body;
  for (const needle of ['34.5%', '75.5%', '10.6', '13.9', '20.7', '1,931', 'threshold of 7', 'failed out of sample', '{tag:simulated}', 'binomial', 'false-alarm rate']) {
    assert.ok(page.includes(needle), 'detector page lacks ' + needle);
  }
  const evidence = getPage('evidence').body;
  for (const needle of ['34.5%', '10.6', '13.9', '75.5%', 'failed out of sample']) assert.ok(evidence.includes(needle), 'evidence lacks ' + needle);
  // The lab does not run the new detector, and the page must say so.
  assert.match(page, /still use ShareMonitor|does not show the new detector/);
});

test('The forecaster page states its limits and draws its curves from the evaluation caches, not from cut-off plots', () => {
  const page = getPage('model-ladder');
  for (const needle of ['13 calendar days', 'One training run', 'sealed test block', 'optimistic', '2.816', '0.135', '0.837', '0.839', '+0.75', '2.53 mph', '1.5%', '0.0012']) {
    assert.ok(page.body.includes(needle), 'forecaster page lacks ' + needle);
  }
  assert.match(page.body, /sealed test block has not been opened/);
  assert.equal((page.html.match(/<img /g) || []).length, 0, 'curves are drawn charts, not copied images');
  for (const chart of ['roc-all', 'roc-onset', 'pr-all', 'pr-onset', 'reliability', 'mae-horizon-band', 'auc-dumbbell', 'gate-features']) {
    assert.ok(page.body.includes(`::chart ${chart} |`), chart);
  }
});

test('Images need alt text and a local path', () => {
  assert.match(render('::image /a.png | An alt text | A caption', options), /<img src="\/a.png" alt="An alt text"/);
  assert.throws(() => render('::image /a.png', options), /needs a path, alt text and a caption/);
  assert.throws(() => render('::image https://example.org/a.png | alt | cap', options), /Invalid image source/);
});

test('The program map labels every flagship layer except the allocator as proposed', () => {
  const body = getPage('program-map').body;
  const rows = body.split('\n').filter((l) => /^\| (Data contract|Expert bank|Combiner|Corrections|Route layer|Splitter|Safety and evaluation) \|/.test(l));
  assert.equal(rows.length, 7);
  for (const row of rows) assert.match(row, /proposed, not built|the allocator exists/, row.slice(0, 40));
  assert.match(body, /All of it is proposed, not built/);
});

test('Every page states its status in words near its numbers: the lab and evidence pages use all five labels or the scope words', () => {
  const evidence = getPage('evidence').body;
  for (const t of ['measured', 'simulated', 'assumed', 'unproven', 'not-built']) assert.ok(evidence.includes(`{tag:${t}}`), t);
  assert.match(getPage('route-lab').body, /\{tag:simulated\}/);
  assert.match(getPage('program-map').body, /\{tag:not-built\}/);
});
