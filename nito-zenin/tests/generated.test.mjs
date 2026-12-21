import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {getPage, getPages, getHome} from '../src/lib/content.ts';
import {render} from '../src/lib/markdown.ts';
import {decisionLogMarkdown, dataStatusMarkdown, parseDecisions} from '../src/lib/generated.ts';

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

test('Decision log: one anchored heading per entry, an index, and references linked', () => {
  const {entries} = parseDecisions(SAMPLE);
  assert.deepEqual(entries.map((e) => e.id), ['D01', 'D02']);
  const md = decisionLogMarkdown(SAMPLE);
  const html = render(md, options);
  assert.match(html, /<h2 id="D01">D01 · 2026-12-20 · First<\/h2>/);
  assert.match(html, /<h2 id="D02">D02 · 2026-12-21 08:50 · Second \| with a pipe<\/h2>/);
  assert.match(html, /<h2 id="index">All decisions<\/h2>/);
  assert.match(html, /<a href="#D02">D02<\/a>\./); // D02 referenced in D01 becomes a link
  assert.match(html, /<code>D01<\/code>/);       // but not inside code
  assert.ok(!html.includes('D99</a>'));            // and unknown ids are left alone
  assert.ok(!html.includes('---'));
  // labels start new paragraphs rather than running together
  assert.equal((html.match(/<p><strong>Decision\.<\/strong>/g) || []).length, 2);
});

test('Decision log: a source without entries is an error, not an empty page', () => {
  assert.throws(() => decisionLogMarkdown('# Decision log\n\nnothing'), /no entries/);
});

test('The Decision log page lists every entry of the copied source and is current when the source exists', () => {
  const page = getPage('decision-log');
  const copy = readFileSync(new URL('../content/generated/decision.md', import.meta.url), 'utf8');
  const {entries} = parseDecisions(copy);
  assert.ok(entries.length >= 17);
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
  const page = getPage('data-status');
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
  for (const slug of ['findings', 'evidence', 'route-lab']) {
    for (const needle of ['9.09%', '0.18%', '35 of 40']) assert.ok(text[slug].includes(needle), `${slug} lacks ${needle}`);
  }
  assert.ok(getHome().body.includes('9.09%') && getHome().body.includes('0.18%'));
  for (const p of all) {
    if (p.slug === 'decision-log') continue; // quotes the log verbatim, including old entries
    // The findings page may name the old figure, once, as history.
    if (p.slug !== 'findings') assert.doesNotMatch(p.body, /9\.1% (fewer|less|saving)/i, p.slug + ' still quotes the old headline');
    assert.doesNotMatch(p.body, /after one minute|within 60 s|81% (vs|against|versus)|\b81% of/i, p.slug + ' repeats the old detector framing');
  }
});

test('The softmax saving is shown as a temperature sweep, with the 0.18% placed in its flat region', () => {
  // Same values as TEMPERATURE_SWEEP in tests/test_site_numbers.py, which re-runs the replay.
  const cells = ['5.22%', '3.44%', '2.49%', '2.76%', '1.79%', '1.32%', '0.18%', '0.84%', '1.38%', '-0.05%', '0.87%', '1.84%', '0.06%', '1.04%', '2.34%', '0.16%', '1.13%'];
  const wins = ['40 of 40', '35 of 40', '15 of 40', '24 of 40', '32 of 40'];
  for (const slug of ['findings', 'route-lab']) {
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
  assert.match(page, /not merged|not in the Route lab/);
});

test('Forecasting evidence states its limits and uses only the figures that are not cut off', () => {
  const page = getPage('forecasting-evidence');
  for (const needle of ['13 calendar days', 'One training run', 'sealed test block', 'optimistic', '2.816', '0.135', '0.837', '0.839', '+0.75']) {
    assert.ok(page.body.includes(needle), 'forecasting page lacks ' + needle);
  }
  const imgs = [...page.html.matchAll(/<img src="([^"]+)" alt="([^"]*)"/g)];
  assert.equal(imgs.length, 7);
  for (const [, src, alt] of imgs) {
    assert.ok(alt.length > 40, 'alt text too short for ' + src);
    assert.ok(existsSync(new URL('../public' + src.replace(process.env.NEXT_PUBLIC_BASE_PATH || '', ''), import.meta.url)), src);
    assert.doesNotMatch(src, /d1_gate_roc_pr/); // its title is cut off
  }
});

test('Images need alt text and a local path', () => {
  assert.match(render('::image /a.png | An alt text | A caption', options), /<img src="\/a.png" alt="An alt text"/);
  assert.throws(() => render('::image /a.png', options), /needs a path, alt text and a caption/);
  assert.throws(() => render('::image https://example.org/a.png | alt | cap', options), /Invalid image source/);
});

test('The architecture page labels every flagship layer except the allocator as proposed', () => {
  const body = getPage('architecture').body;
  const rows = body.split('\n').filter((l) => /^\| (Data contract|Expert bank|Combiner|Corrections|Route layer|Splitter|Safety and evaluation) \|/.test(l));
  assert.equal(rows.length, 7);
  for (const row of rows) assert.match(row, /proposed, not built|the allocator exists/, row.slice(0, 40));
  assert.match(body, /All of it is proposed, not built/);
});

test('Every page states its status in words near its numbers: the lab and evidence pages use all five labels or the scope words', () => {
  const evidence = getPage('evidence').body;
  for (const t of ['measured', 'simulated', 'assumed', 'unproven', 'not-built']) assert.ok(evidence.includes(`{tag:${t}}`), t);
  assert.match(getPage('route-lab').body, /\{tag:simulated\}/);
  assert.match(getPage('architecture').body, /Proposed design, not built/);
});
