import {expect, test} from 'bun:test';
import {existsSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {getPage, getPages, getHome} from '../src/lib/content';
import {render, type RenderOptions} from '../src/lib/markdown';
import {redact, decisionLogMarkdown, decisionListHtml, dataStatusMarkdown, parseDecisions, summaryLine, themesFor, THEMES, type DataStatus} from '../src/lib/generated';
import {legacy, repo, run, site} from './helpers';

const options: RenderOptions = {href: (u) => u, diagram: () => ''};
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
  expect(entries.map((e) => e.id)).toEqual(['D01', 'D02']);
  expect(entries.every((e) => e.themes.length >= 1)).toBe(true);
  const md = decisionLogMarkdown(SAMPLE);
  expect(md).toMatch(/^::decisionlog$/m);
  expect(md).toMatch(/## All decisions \{#index\}/);
  const html = render(md, {...options, decisions: () => decisionListHtml(SAMPLE, options)});
  expect(html).toMatch(/<tr class="dec" id="D01" data-themes="[a-z ]+">/);
  expect(html).toMatch(/<tr class="dec" id="D02"/);
  expect(html).toMatch(/<h2 id="index">All decisions<\/h2>/);
  expect(html).toMatch(/<a href="#D02">D02<\/a>\./); // D02 referenced in D01 becomes a link
  expect(html).toMatch(/<code>D01<\/code>/); // but not inside code
  expect(html.includes('D99</a>')).toBe(false); // and unknown ids are left alone
  expect(html).toMatch(/<th scope="col">Cost if wrong<\/th>/);
  expect(html).toMatch(/<input type="radio" name="dec-theme" id="dec-all" checked>/);
  expect(html).toMatch(/<details><summary>Full entry/);
  expect(summaryLine(entries[0].body)).toBe('Do a thing, see D02.');
  expect(() => render('::decisionlog', options)).toThrow(/only available/);
});

test('The public log hides account names and machine paths without editing the source', () => {
  expect(redact('Created `akrist-rai/nito-zenin-collector` with --private')).toBe('Created the private collector repository with --private');
  expect(redact('see /run/media/x/y/z.md now')).toBe('see (a local path) now');
  expect(redact('plain text')).toBe('plain text');
});

test('Decision numbers must be unique and ascending (two agents once both wrote D33)', () => {
  const dup = SAMPLE + '\n## D02 · 2026-12-22 · Again\n**Decision.** Duplicate.\n';
  expect(() => parseDecisions(dup)).toThrow(/D02 is a duplicate/);
  const back = SAMPLE.replace('## D02', '## D00');
  expect(() => parseDecisions(back)).toThrow(/D00 is out of order/);
  // The sync tool refuses the same file before copying it, and names the line.
  const dir = mkdtempSync(join(tmpdir(), 'declog-'));
  writeFileSync(join(dir, 'decision.md'), dup);
  const r = run('sync-decision-log.ts', [], {DECISION_LOG: join(dir, 'decision.md')});
  expect(r.status).toBe(1);
  expect(r.stderr).toMatch(/duplicate/);
  expect(r.stderr).toMatch(/line \d+/);
});

test('Themes come from a [tag] in the title, then the hand-made table, then keywords, then "process"', () => {
  const t = (id: string, title: string, body = '', table: Record<string, string[]> = {}) => themesFor(id, title, body, table);
  expect(t('D40', '[detector, site] New thing')).toEqual({themes: ['detector', 'site'], title: 'New thing'});
  expect(t('D01', 'Anything', '', {D01: ['data']}).themes).toEqual(['data']);
  expect(t('D41', 'Run the collector in the cloud').themes).toEqual(['data']);
  expect(t('D42', 'Something unrelated').themes).toEqual(['process']);
  const table = JSON.parse(readFileSync(resolve(site, 'content/data/decision-themes.json'), 'utf8')).themes as Record<string, string[]>;
  for (const [id, list] of Object.entries(table)) for (const theme of list) expect((THEMES as readonly string[]).includes(theme), id + ' ' + theme).toBe(true);
});

test('Decision log: a source without entries is an error, not an empty page', () => {
  expect(() => decisionLogMarkdown('# Decision log\n\nnothing')).toThrow(/no entries/);
});

test('The Decision log page lists every entry of the copied source and is current when the source exists', () => {
  const page = getPage('decision-log')!;
  const copy = readFileSync(resolve(site, 'content/generated/decision.md'), 'utf8');
  const {entries} = parseDecisions(copy);
  expect(entries.length).toBeGreaterThanOrEqual(38);
  for (const e of entries) expect(page.html.includes(`id="${e.id}"`), e.id).toBe(true);
  expect(page.dateLabel).toBe('Latest entry');
  // build and test scripts sync first, so a stale copy here means the sync step is broken.
  const source = process.env.DECISION_LOG || resolve(repo, 'decision.md');
  if (existsSync(source)) expect(readFileSync(source, 'utf8')).toBe(copy);
});

test('Data status renders from the committed JSON with its date and the 72-pair target', () => {
  const data = JSON.parse(readFileSync(resolve(site, 'content/data/data-status.json'), 'utf8')) as DataStatus;
  const md = dataStatusMarkdown(data);
  expect(md).toMatch(/\*\*\d{4}-\d{2}-\d{2} \d{2}:\d{2} IST\*\*/);
  for (const c of data.cities) expect(md.includes(c.city.charAt(0).toUpperCase() + c.city.slice(1))).toBe(true);
  expect(md).toMatch(/72 \(\d+% there\)/);
  expect(md).toMatch(/\*\*0\*\*/); // an uncovered day-part is shown in bold, not hidden
  expect(() => dataStatusMarkdown({...data, schema: 2})).toThrow(/schema/);
  const page = getPage('how-we-collect-city-data')!;
  expect(page.dateLabel).toBe('Data as of');
  expect(page.html.includes('id="day-parts"')).toBe(true);
});

test('Status labels are words, and an unknown label fails the build', () => {
  expect(render('x {tag:simulated} y', options)).toMatch(/<span class="tag tag-simulated">simulated<\/span>/);
  expect(render('{tag:not-built}', options)).toMatch(/>not built</);
  expect(() => render('{tag:proven}', options)).toThrow(/Unknown status tag/);
});

test('Headings may carry their own anchor, and frames only load local or https pages', () => {
  expect(render('## Why a thing {#thing}', options)).toMatch(/<h2 id="thing">Why a thing<\/h2>/);
  expect(render('::frame /a/b.html | Title', options)).toMatch(/<iframe src="\/a\/b.html" title="Title"/);
  expect(() => render('::frame javascript:x | Title', options)).toThrow(/Invalid frame/);
  expect(render('| A |\n|---|\n| b |', options)).toMatch(/<th scope="col">A<\/th>/);
});

test('Every page that quotes a coordination number gives both baselines, and the old detector framing is gone', () => {
  const all = [getHome(), ...getPages()];
  const text = Object.fromEntries(all.map((p) => [p.slug, p.body]));
  for (const slug of ['scoreboard', 'evidence', 'route-lab']) {
    for (const needle of ['9.09%', '0.18%', '35 of 40']) expect(text[slug].includes(needle), `${slug} lacks ${needle}`).toBe(true);
  }
  expect(getHome().body.includes('9.09%') && getHome().body.includes('0.18%')).toBe(true);
  for (const p of all) {
    if (p.slug === 'decision-log') continue; // quotes the log verbatim, including old entries
    // The findings page may name the old figure, once, as history.
    // The scoreboard may name the old figure, once, as history.
    if (p.slug !== 'scoreboard') expect(p.body, p.slug + ' still quotes the old headline').not.toMatch(/9\.1% (fewer|less|saving)/i);
    expect(p.body, p.slug + ' repeats the old detector framing').not.toMatch(/after one minute|within 60 s|81% (vs|against|versus)|\b81% of/i);
  }
});

test('The softmax saving is shown as a temperature sweep, with the 0.18% placed in its flat region', () => {
  // Same values as TEMPERATURE_SWEEP in tests/test_site_numbers.py, which re-runs the replay.
  const cells = ['5.22%', '3.44%', '2.49%', '2.76%', '1.79%', '1.32%', '0.18%', '0.84%', '1.38%', '-0.05%', '0.87%', '1.84%', '0.06%', '1.04%', '2.34%', '0.16%', '1.13%'];
  const wins = ['40 of 40', '35 of 40', '15 of 40', '24 of 40', '32 of 40'];
  for (const slug of ['scoreboard', 'route-lab']) {
    const body = getPage(slug)!.body;
    for (const c of [...cells, ...wins]) expect(body.includes(c), `${slug} sweep lacks ${c}`).toBe(true);
    expect(body, slug + ' lacks the flat-region statement').toMatch(/essentially tied/);
    expect(body, slug + ' lacks the sensitivity statement').toMatch(/large only if riders are very sensitive/);
    expect(body, slug + ' may overclaim a trend').toMatch(/no trend|does not support a trend/);
  }
  for (const needle of ['-0.05%', '5.22%', 'essentially tied']) expect(getPage('evidence')!.body.includes(needle), 'evidence lacks ' + needle).toBe(true);
  expect(getHome().body.includes('essentially tied')).toBe(true);
  // The Route lab page (Svelte source; tests/pages.test.ts checks the same needles in the built /lab/ page).
  const lab = readFileSync(resolve(site, 'src/routes/lab/+page.svelte'), 'utf8');
  for (const needle of ['assumed 30 s', 'essentially tied', '-0.05%', '5.22%']) expect(lab.includes(needle), 'lab page lacks ' + needle).toBe(true);
  // No page may still say a sweep was not run.
  for (const p of [getHome(), ...getPages()]) {
    if (p.slug !== 'decision-log') expect(p.body, p.slug).not.toMatch(/not run a sensitivity sweep|have not tried other temperatures|no sensitivity sweep/i);
  }
});

test('Detector figures on the site match the final comparison note and say what they are', () => {
  const page = getPage('detector')!.body;
  for (const needle of ['34.5%', '75.5%', '10.6', '13.9', '20.7', '1,931', 'threshold of 7', 'failed out of sample', '{tag:simulated}', 'binomial', 'false-alarm rate']) {
    expect(page.includes(needle), 'detector page lacks ' + needle).toBe(true);
  }
  const evidence = getPage('evidence')!.body;
  for (const needle of ['34.5%', '10.6', '13.9', '75.5%', 'failed out of sample']) expect(evidence.includes(needle), 'evidence lacks ' + needle).toBe(true);
  // The lab does not run the new detector, and the page must say so.
  expect(page).toMatch(/still use ShareMonitor|does not show the new detector/);
});

test('The forecaster page states its limits and draws its curves from the evaluation caches, not from cut-off plots', () => {
  const page = getPage('model-ladder')!;
  for (const needle of ['13 calendar days', 'One training run', 'sealed test block', 'optimistic', '2.816', '0.135', '0.837', '0.839', '+0.75', '2.53 mph', '1.5%', '0.0012']) {
    expect(page.body.includes(needle), 'forecaster page lacks ' + needle).toBe(true);
  }
  expect(page.body).toMatch(/sealed test block has not been opened/);
  expect((page.html.match(/<img /g) || []).length, 'curves are drawn charts, not copied images').toBe(0);
  for (const chart of ['roc-all', 'roc-onset', 'pr-all', 'pr-onset', 'reliability', 'mae-horizon-band', 'auc-dumbbell', 'gate-features']) {
    expect(page.body.includes(`::chart ${chart} |`), chart).toBe(true);
  }
});

test('Images need alt text and a local path', () => {
  expect(render('::image /a.png | An alt text | A caption', options)).toMatch(/<img src="\/a.png" alt="An alt text"/);
  expect(() => render('::image /a.png', options)).toThrow(/needs a path, alt text and a caption/);
  expect(() => render('::image https://example.org/a.png | alt | cap', options)).toThrow(/Invalid image source/);
});

test('The program map labels every flagship layer except the allocator as proposed', () => {
  const body = getPage('program-map')!.body;
  const rows = body.split('\n').filter((l) => /^\| (Data contract|Expert bank|Combiner|Corrections|Route layer|Splitter|Safety and evaluation) \|/.test(l));
  expect(rows.length).toBe(7);
  for (const row of rows) expect(row, row.slice(0, 40)).toMatch(/proposed, not built|the allocator exists/);
  expect(body).toMatch(/All of it is proposed, not built/);
});

test('Every page states its status in words near its numbers: the lab and evidence pages use all five labels or the scope words', () => {
  const evidence = getPage('evidence')!.body;
  for (const t of ['measured', 'simulated', 'assumed', 'unproven', 'not-built']) expect(evidence.includes(`{tag:${t}}`), t).toBe(true);
  expect(getPage('route-lab')!.body).toMatch(/\{tag:simulated\}/);
  expect(getPage('program-map')!.body).toMatch(/\{tag:not-built\}/);
});
