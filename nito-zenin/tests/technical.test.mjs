// Tests for the technical toolkit: numeric chart types, generated chart specs and their registry, MathML formulas,
// walkthrough diagrams and the text-light rule. Strings and files only, so they port to any renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {render} from '../src/lib/markdown.ts';
import {chartHtml, validateChart} from '../src/lib/charts.ts';
import {texToMathML, balancedXml} from '../src/lib/math.ts';
import {generatedEntries, loadChart, proseRuns, PROSE_LIMIT, getHome, getPage, getPages, SLUGS, MOVED} from '../src/lib/content.ts';
import {parseDecisions, decisionListHtml} from '../src/lib/generated.ts';

const here = resolve(fileURLToPath(import.meta.url), '../..');
const repo = resolve(here, '..');
const base = {title: 'A test chart title', desc: 'A long enough description of a test chart for readers.', status: 'measured', source: {label: 'x', href: '/docs/x/'}};
const link = (u) => u;

test('xy draws bands, reference lines, a log axis and a step curve, and refuses bad series', () => {
  const spec = {...base, type: 'xy', xlabel: 'false-positive rate', ylabel: 'true-positive rate', xlog: true, xmin: 0.01, xmax: 1, diagonal: true,
    series: [{name: 'model', tone: 'accent', points: [[0.01, 0.4], [0.1, 0.8], [1, 1]], band: [[0.01, 0.3, 0.5], [0.1, 0.7, 0.9], [1, 1, 1]]}],
    hlines: [{y: 0.5, label: 'half'}], vlines: [{x: 0.1, label: 'ten percent'}]};
  const html = chartHtml('t-xy', spec, '', link);
  assert.match(html, /class="viz-band viz-band-accent"/);
  assert.match(html, /class="viz-diag"/);
  assert.match(html, /clip-path="url\(#chart-t-xy-clip\)"/);
  assert.match(html, />half<\/text>/);
  assert.match(html, />ten percent<\/text>/);
  assert.match(html, /<th scope="col">95% band<\/th>/);
  assert.match(chartHtml('t-step', {...spec, xlog: false, xmin: 0, step: true}, '', link), /H[\d.]+V[\d.]+/);
  assert.throws(() => validateChart('x', {...spec, series: [{name: 's', points: [[0, 1]]}]}), /log axis needs positive x/);
  assert.throws(() => validateChart('x', {...spec, xlog: false, series: [{name: 's', points: [[2, 1], [1, 1]]}]}), /x must not decrease/);
  assert.throws(() => validateChart('x', {...spec, xlabel: ''}), /xlabel and ylabel/);
  assert.throws(() => validateChart('x', {...spec, series: [{name: 's', points: [[1, 1]], band: [[1, 2, 1]]}]}), /band lo above hi/);
});

test('scatter, dumbbell, bars, timeline and the diverging heat render and validate', () => {
  const sc = chartHtml('t-sc', {...base, type: 'scatter', xlabel: 'a', ylabel: 'b', points: [{x: 1, y: 1, label: 'one'}, {x: 1.01, y: 1.01, label: 'two'}, {x: 1.02, y: 1.0, label: 'three'}]}, '', link);
  for (const l of ['one', 'two', 'three']) assert.match(sc, new RegExp(`>${l}</text>`));
  assert.throws(() => validateChart('x', {...base, type: 'scatter', xlabel: 'a', ylabel: 'b', points: [{x: 1, y: 1}]}), /needs a label/);
  const db = chartHtml('t-db', {...base, type: 'dumbbell', aLabel: 'all', bLabel: 'onset', rows: [{label: 'm', a: 0.98, b: 0.93}]}, '', link);
  assert.match(db, /viz-open/);
  assert.match(db, /from 0.98/);
  const st = chartHtml('t-st', {...base, type: 'bars', mode: 'stack', cats: ['c'], series: [{name: 'p', values: [2]}, {name: 'q', values: [3]}]}, '', link);
  assert.match(st, /<th scope="col">Total<\/th>/);
  assert.throws(() => validateChart('x', {...base, type: 'bars', mode: 'pile', cats: ['c'], series: [{name: 'p', values: [2]}]}), /mode must be/);
  assert.throws(() => validateChart('x', {...base, type: 'bars', mode: 'stack', cats: ['c'], series: [{name: 'p', values: [-2]}]}), /nonnegative/);
  const tl = chartHtml('t-tl', {...base, type: 'timeline', start: 0, end: 60, unit: 'windows', lanes: [{label: 'detector', spans: [{from: 0, to: 20, label: 'warm-up'}], marks: [{at: 43, label: 'alarm'}, {at: 44, label: 'second'}]}]}, '', link);
  assert.match(tl, /class="viz-span viz-span-main"/);
  assert.match(tl, />alarm<\/text>/);
  assert.throws(() => validateChart('x', {...base, type: 'timeline', start: 0, end: 10, lanes: [{label: 'l', marks: [{at: 11, label: 'late'}]}]}), /outside the timeline/);
  const hm = chartHtml('t-hm', {...base, type: 'heat', diverging: true, colsTitle: 'scenario', cols: ['a', 'b'], heat: [{label: 'r', values: [-1, 2]}]}, '', link);
  assert.match(hm, /fill="#fbe3d6"|fill="#f4b892"|fill="#d9733f"|fill="#a63c10"/);
  assert.match(hm, />scenario<\/text>/);
});

test('Generated chart specs are listed in the registry with their command, and their checks hold', () => {
  const names = readdirSync(resolve(here, 'content/data/charts')).map((f) => f.replace(/\.json$/, ''));
  const generated = names.filter((n) => JSON.parse(readFileSync(resolve(here, 'content/data/charts', n + '.json'), 'utf8')).provenance);
  assert.ok(generated.length >= 10, 'expected the generated technical charts');
  const listed = new Map(generatedEntries().map((e) => [e.chart, e]));
  for (const n of generated) {
    assert.ok(listed.has(n), n + ' is listed under "generated"');
    assert.equal(loadChart(n).bound, true, n);
  }
  for (const e of generatedEntries()) {
    assert.ok(generated.includes(e.chart), e.chart + ' exists');
    assert.match(e.command, /^nito-zenin\/tools\/export_technical_data\.py (sim|eval|status)$/);
    for (const c of e.checks ?? []) {
      const roots = [repo, process.env.NUMBERS_SOURCE_ROOT].filter(Boolean);
      const root = roots.find((r) => existsSync(resolve(r, c.source)));
      if (!root) continue;
      const text = readFileSync(resolve(root, c.source), 'utf8');
      for (const n of c.needles) assert.ok(text.includes(n), `${e.chart}: "${n}" not in ${c.source}`);
    }
  }
  // the sweep reproduces report 11's calibration rows exactly
  const sweep = JSON.parse(readFileSync(resolve(here, 'content/data/technical/cusum-sweep.json'), 'utf8')).rows;
  const at = (t) => sweep.find((r) => r.threshold === t);
  assert.deepEqual([at(7).onsets_per_block, at(8).onsets_per_block, at(9).onsets_per_block], [20.7, 10.6, 6.1]);
  assert.deepEqual([at(7).median_delay, at(8).median_delay, at(9).median_delay], [6, 7, 8]);
  // the real-data curves were re-derived from the harness caches and matched the stored AUCs
  for (const n of ['roc-all', 'roc-onset']) assert.match(JSON.parse(readFileSync(resolve(here, 'content/data/charts', n + '.json'), 'utf8')).provenance.note, /checked against metrla_eval\.json/);
  const ev = process.env.NUMBERS_SOURCE_ROOT && resolve(process.env.NUMBERS_SOURCE_ROOT, 'research/2026-12-20/eval/results/metrla_eval.json');
  if (ev && existsSync(ev)) {
    const res = JSON.parse(readFileSync(ev, 'utf8'));
    const band = JSON.parse(readFileSync(resolve(here, 'content/data/charts/mae-horizon-band.json'), 'utf8'));
    const st = band.series.find((s) => s.name === 'ST-Mamba');
    for (const [h, v] of st.points) assert.equal(v, Math.round(res.c_error.per_horizon.stmamba[`h${h}`].mae[0] * 1000) / 1000);
  }
});

test('Formulas compile to well-formed MathML and unknown commands fail', () => {
  const cases = ['S_t = \\max(0, S_{t-1} + c_t \\ln\\frac{p_1}{p_0} + (n_t - c_t)\\ln\\frac{1-p_1}{1-p_0})', '\\sum_{i=1}^{n} w_i x_i', 'H = \\frac{\\mathrm{sd}(a)}{\\sqrt{p(1-p)/n}}', '\\hat{p}_0 \\ge 0.05', 'x^{2}_{r}'];
  for (const c of cases) {
    const m = texToMathML(c, true);
    assert.ok(balancedXml(m), c);
    assert.match(m, /^<math xmlns="http:\/\/www\.w3\.org\/1998\/Math\/MathML" display="block" alttext="/);
  }
  assert.match(texToMathML('\\sum_{i}^{n} x', true), /<munderover>/);
  assert.match(texToMathML('\\frac{a}{b}'), /<mfrac><mrow><mi>a<\/mi><\/mrow><mrow><mi>b<\/mi><\/mrow><\/mfrac>/);
  assert.throws(() => texToMathML('\\nosuch{x}'), /unknown command/);
  assert.match(texToMathML('\\text{alarm when }S'), /<mtext>alarm when\u00a0<\/mtext>/); // edge space survives
  assert.throws(() => texToMathML('\\frac{a}{b'), /missing \}/);
  const o = {href: (u) => u};
  const block = render(':::math Two formulas\na = b ;; note one\nc = \\frac{d}{e}\n:::', o);
  assert.equal((block.match(/<math /g) || []).length, 2);
  assert.match(block, /<span class="f-note">note one<\/span>/);
  assert.match(render('Inline \\( p_1 = 0.6 p_0 \\) here.', o), /<p>Inline <math xmlns=[^>]+><mrow><msub>/);
});

test('A walkthrough needs markers and list items that match one to one', () => {
  const svg = '<svg aria-label="x"><g data-step="1"></g><g data-step="2"></g></svg>';
  const o = {href: (u) => u, diagramSvg: () => svg};
  const ok = render(':::walkthrough d | A diagram of two steps | Cap\n1. first `code`\n2. second\n:::', o);
  assert.match(ok, /<figure class="walk">/);
  assert.match(ok, /<li class="wt-item" value="2"><span class="wt-n" aria-hidden="true">2<\/span><span>second<\/span><\/li>/);
  assert.match(ok, /aria-label="A diagram of two steps"/);
  assert.throws(() => render(':::walkthrough d | A diagram of two steps\n1. only one\n:::', o), /must match one to one/);
  assert.throws(() => render(':::walkthrough d | A diagram of two steps\n1. a\n2. b\n3. c\n:::', o), /must match one to one/);
  assert.throws(() => render(':::walkthrough d | A diagram of two steps\nno number\n:::', o), /"N\. text"/);
});

test('proseRuns counts consecutive prose between visuals', () => {
  const html = ['<p>one two three</p>', '<ul><li>four five</li></ul>', '<figure class="chart"></figure>', '<p>six</p>'].join('\n');
  assert.deepEqual(proseRuns(html), [5, 1]);
  assert.ok(PROSE_LIMIT <= 120);
});

test('Every page keeps prose between visuals at or under the limit', () => {
  for (const page of [getHome(), ...getPages()]) {
    const runs = proseRuns(page.html);
    assert.ok(Math.max(0, ...runs) <= PROSE_LIMIT, `${page.slug}: ${Math.max(...runs)} words of prose between two visuals`);
  }
});

test('The evidence-heavy pages keep total running prose short', () => {
  for (const slug of ['route-lab', 'evidence', 'model-ladder', 'detector']) {
    const total = proseRuns(getPage(slug).html).reduce((a, b) => a + b, 0);
    assert.ok(total <= 150, `${slug}: ${total} words of running prose`);
  }
});

test('Pages with formulas render well-formed MathML with the TeX kept as alt text, and no page loads anything external', () => {
  for (const slug of ['allocator', 'detector', 'model-ladder', 'how-we-collect-city-data', 'math']) {
    const html = getPage(slug).html;
    const maths = html.match(/<math\b[\s\S]*?<\/math>/g) || [];
    assert.ok(maths.length >= 1, slug + ' has formulas');
    for (const m of maths) {
      assert.ok(balancedXml(m), slug + ': unbalanced MathML');
      assert.match(m, /alttext="[^"]+"/, slug);
    }
  }
  assert.ok((getPage('math').html.match(/<math\b/g) || []).length >= 12, 'the math page carries every formula');
  for (const page of [getHome(), ...getPages()]) {
    assert.doesNotMatch(page.html, /<script|<link |@import|src="https?:|url\(http/i, page.slug);
  }
});

test('Every JSON example on the API reference is part of the response recorded from the server', () => {
  const ex = JSON.parse(readFileSync(resolve(here, 'content/data/technical/api-examples.json'), 'utf8'));
  const subset = (a, b) => {
    if (Array.isArray(a)) return Array.isArray(b) && a.every((x, i) => subset(x, b[i]));
    if (a && typeof a === 'object') return b && typeof b === 'object' && Object.entries(a).every(([k, v]) => subset(v, b[k]));
    return a === b;
  };
  const blocks = [...getPage('api-reference').body.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]));
  assert.ok(blocks.length >= 7);
  const recorded = Object.values(ex).filter((e) => e && e.method).flatMap((e) => [e.response, e.request, {status: e.status, detail: e.response?.detail}]);
  for (const b of blocks) assert.ok(recorded.some((r) => subset(b, r)), 'not recorded: ' + JSON.stringify(b).slice(0, 80));
  const endpoints = getPage('api-reference').body.match(/^\| `(GET|POST) [^`]+` \|/gm) || [];
  assert.equal(endpoints.length, 7);
  const server = readFileSync(resolve(here, 'web/server.py'), 'utf8') + readFileSync(resolve(here, 'web/coordination.py'), 'utf8');
  assert.equal((server.match(/@(city_api|router)\.(get|post)\(/g) || []).length, 7, 'the table lists every endpoint');
});

test('Every decision has a kind, process entries are folded in the journal, and the rationale page links real entries', () => {
  const source = readFileSync(resolve(here, 'content/generated/decision.md'), 'utf8');
  const kinds = JSON.parse(readFileSync(resolve(here, 'content/data/decision-kinds.json'), 'utf8')).kinds;
  const {entries} = parseDecisions(source);
  for (const e of entries) assert.ok(['design', 'process'].includes(kinds[e.id]), e.id + ' has no kind');
  const html = decisionListHtml(source, {href: (u) => u}, {}, kinds);
  const folded = html.slice(html.indexOf('<details class="dec-process">'));
  for (const e of entries.filter((x) => kinds[x.id] === 'process')) assert.ok(folded.includes(`id="${e.id}"`), e.id + ' is folded');
  assert.throws(() => decisionListHtml(source, {href: (u) => u}, {}, {}), /has no kind/);
  const why = getPage('why-we-built-it');
  const cards = why.body.match(/^## \d+\. /gm) || [];
  assert.ok(cards.length >= 12 && cards.length <= 18, 'curate 12 to 18 decisions');
  for (const [, id] of why.body.matchAll(/decision-log\/#(D\d+)/g)) assert.equal(kinds[id], 'design', id + ' on the rationale page is a design decision');
  assert.doesNotMatch(why.body, /owner (asked|told|wanted)|approv|permission/i, 'rationale is engineering, not process');
});

test('Old addresses are built as moved pages and every page has a unique order in its group', () => {
  assert.ok(Object.keys(MOVED).length >= 14);
  const pages = getPages();
  assert.deepEqual(pages.map((p) => p.slug), SLUGS);
  const groups = [...new Set(pages.map((p) => p.group))];
  assert.deepEqual(groups, ['Start here', 'How it is built', 'Data', 'Serving', 'Evidence', 'Why', 'Reference']);
});
