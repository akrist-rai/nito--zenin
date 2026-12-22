// Tests for the technical toolkit: numeric chart types, generated chart specs and their registry, MathML formulas,
// walkthrough diagrams and the text-light rule. Strings and files only, so they port to any renderer.
// Ported from nito-zenin/tests/technical.test.mjs with the same assertions.
import {expect, test} from 'bun:test';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {render, type RenderOptions} from '../src/lib/markdown';
import {chartHtml, validateChart, type ChartSpec} from '../src/lib/charts';
import {texToMathML, balancedXml} from '../src/lib/math';
import {generatedEntries, loadChart, proseRuns, PROSE_LIMIT, getHome, getPage, getPages, SLUGS, MOVED} from '../src/lib/content';
import {parseDecisions, decisionListHtml} from '../src/lib/generated';
import {legacy, repo, site as here} from './helpers';

const base = {title: 'A test chart title', desc: 'A long enough description of a test chart for readers.', status: 'measured', source: {label: 'x', href: '/docs/x/'}};
const link = (u: string) => u;
// The specs below are deliberately partial or wrong in places; the validators are what is under test.
const spec = (s: Record<string, unknown>) => s as unknown as ChartSpec;

test('xy draws bands, reference lines, a log axis and a step curve, and refuses bad series', () => {
  const xy = {...base, type: 'xy', xlabel: 'false-positive rate', ylabel: 'true-positive rate', xlog: true, xmin: 0.01, xmax: 1, diagonal: true,
    series: [{name: 'model', tone: 'accent', points: [[0.01, 0.4], [0.1, 0.8], [1, 1]], band: [[0.01, 0.3, 0.5], [0.1, 0.7, 0.9], [1, 1, 1]]}],
    hlines: [{y: 0.5, label: 'half'}], vlines: [{x: 0.1, label: 'ten percent'}]};
  const html = chartHtml('t-xy', spec(xy), '', link);
  expect(html).toMatch(/class="viz-band viz-band-accent"/);
  expect(html).toMatch(/class="viz-diag"/);
  expect(html).toMatch(/clip-path="url\(#chart-t-xy-clip\)"/);
  expect(html).toMatch(/>half<\/text>/);
  expect(html).toMatch(/>ten percent<\/text>/);
  expect(html).toMatch(/<th scope="col">95% band<\/th>/);
  expect(chartHtml('t-step', spec({...xy, xlog: false, xmin: 0, step: true}), '', link)).toMatch(/H[\d.]+V[\d.]+/);
  expect(() => validateChart('x', spec({...xy, series: [{name: 's', points: [[0, 1]]}]}))).toThrow(/log axis needs positive x/);
  expect(() => validateChart('x', spec({...xy, xlog: false, series: [{name: 's', points: [[2, 1], [1, 1]]}]}))).toThrow(/x must not decrease/);
  expect(() => validateChart('x', spec({...xy, xlabel: ''}))).toThrow(/xlabel and ylabel/);
  expect(() => validateChart('x', spec({...xy, series: [{name: 's', points: [[1, 1]], band: [[1, 2, 1]]}]}))).toThrow(/band lo above hi/);
});

test('scatter, dumbbell, bars, timeline and the diverging heat render and validate', () => {
  const sc = chartHtml('t-sc', spec({...base, type: 'scatter', xlabel: 'a', ylabel: 'b', points: [{x: 1, y: 1, label: 'one'}, {x: 1.01, y: 1.01, label: 'two'}, {x: 1.02, y: 1.0, label: 'three'}]}), '', link);
  for (const l of ['one', 'two', 'three']) expect(sc).toMatch(new RegExp(`>${l}</text>`));
  expect(() => validateChart('x', spec({...base, type: 'scatter', xlabel: 'a', ylabel: 'b', points: [{x: 1, y: 1}]}))).toThrow(/needs a label/);
  const db = chartHtml('t-db', spec({...base, type: 'dumbbell', aLabel: 'all', bLabel: 'onset', rows: [{label: 'm', a: 0.98, b: 0.93}]}), '', link);
  expect(db).toMatch(/viz-open/);
  expect(db).toMatch(/from 0.98/);
  const st = chartHtml('t-st', spec({...base, type: 'bars', mode: 'stack', cats: ['c'], series: [{name: 'p', values: [2]}, {name: 'q', values: [3]}]}), '', link);
  expect(st).toMatch(/<th scope="col">Total<\/th>/);
  expect(() => validateChart('x', spec({...base, type: 'bars', mode: 'pile', cats: ['c'], series: [{name: 'p', values: [2]}]}))).toThrow(/mode must be/);
  expect(() => validateChart('x', spec({...base, type: 'bars', mode: 'stack', cats: ['c'], series: [{name: 'p', values: [-2]}]}))).toThrow(/nonnegative/);
  const tl = chartHtml('t-tl', spec({...base, type: 'timeline', start: 0, end: 60, unit: 'windows', lanes: [{label: 'detector', spans: [{from: 0, to: 20, label: 'warm-up'}], marks: [{at: 43, label: 'alarm'}, {at: 44, label: 'second'}]}]}), '', link);
  expect(tl).toMatch(/class="viz-span viz-span-main"/);
  expect(tl).toMatch(/>alarm<\/text>/);
  expect(() => validateChart('x', spec({...base, type: 'timeline', start: 0, end: 10, lanes: [{label: 'l', marks: [{at: 11, label: 'late'}]}]}))).toThrow(/outside the timeline/);
  const hm = chartHtml('t-hm', spec({...base, type: 'heat', diverging: true, colsTitle: 'scenario', cols: ['a', 'b'], heat: [{label: 'r', values: [-1, 2]}]}), '', link);
  expect(hm).toMatch(/fill="#fbe3d6"|fill="#f4b892"|fill="#d9733f"|fill="#a63c10"/);
  expect(hm).toMatch(/>scenario<\/text>/);
});

test('Generated chart specs are listed in the registry with their command, and their checks hold', () => {
  const names = readdirSync(resolve(here, 'content/data/charts')).map((f) => f.replace(/\.json$/, ''));
  const generated = names.filter((n) => JSON.parse(readFileSync(resolve(here, 'content/data/charts', n + '.json'), 'utf8')).provenance);
  expect(generated.length, 'expected the generated technical charts').toBeGreaterThanOrEqual(10);
  const listed = new Map(generatedEntries().map((e) => [e.chart, e]));
  for (const n of generated) {
    expect(listed.has(n), n + ' is listed under "generated"').toBe(true);
    expect(loadChart(n).bound, n).toBe(true);
  }
  for (const e of generatedEntries()) {
    expect(generated.includes(e.chart), e.chart + ' exists').toBe(true);
    expect(e.command).toMatch(/^nito-zenin\/tools\/export_technical_data\.py (sim|eval|status)$/);
    for (const c of e.checks ?? []) {
      const roots = [repo, process.env.NUMBERS_SOURCE_ROOT].filter((r): r is string => !!r);
      const root = roots.find((r) => existsSync(resolve(r, c.source)));
      if (!root) continue;
      const text = readFileSync(resolve(root, c.source), 'utf8');
      for (const n of c.needles) expect(text.includes(n), `${e.chart}: "${n}" not in ${c.source}`).toBe(true);
    }
  }
  // the sweep reproduces report 11's calibration rows exactly
  const sweep = JSON.parse(readFileSync(resolve(here, 'content/data/technical/cusum-sweep.json'), 'utf8')).rows as {threshold: number; onsets_per_block: number; median_delay: number}[];
  const at = (t: number) => sweep.find((r) => r.threshold === t)!;
  expect([at(7).onsets_per_block, at(8).onsets_per_block, at(9).onsets_per_block]).toEqual([20.7, 10.6, 6.1]);
  expect([at(7).median_delay, at(8).median_delay, at(9).median_delay]).toEqual([6, 7, 8]);
  // the real-data curves were re-derived from the harness caches and matched the stored AUCs
  for (const n of ['roc-all', 'roc-onset']) expect(JSON.parse(readFileSync(resolve(here, 'content/data/charts', n + '.json'), 'utf8')).provenance.note).toMatch(/checked against metrla_eval\.json/);
  const ev = process.env.NUMBERS_SOURCE_ROOT && resolve(process.env.NUMBERS_SOURCE_ROOT, 'research/2026-12-20/eval/results/metrla_eval.json');
  if (ev && existsSync(ev)) {
    const res = JSON.parse(readFileSync(ev, 'utf8'));
    const band = JSON.parse(readFileSync(resolve(here, 'content/data/charts/mae-horizon-band.json'), 'utf8'));
    const st = band.series.find((s: {name: string}) => s.name === 'ST-Mamba');
    for (const [h, v] of st.points) expect(v).toBe(Math.round(res.c_error.per_horizon.stmamba[`h${h}`].mae[0] * 1000) / 1000);
  }
});

test('Formulas compile to well-formed MathML and unknown commands fail', () => {
  const cases = ['S_t = \\max(0, S_{t-1} + c_t \\ln\\frac{p_1}{p_0} + (n_t - c_t)\\ln\\frac{1-p_1}{1-p_0})', '\\sum_{i=1}^{n} w_i x_i', 'H = \\frac{\\mathrm{sd}(a)}{\\sqrt{p(1-p)/n}}', '\\hat{p}_0 \\ge 0.05', 'x^{2}_{r}'];
  for (const c of cases) {
    const m = texToMathML(c, true);
    expect(balancedXml(m), c).toBe(true);
    expect(m).toMatch(/^<math xmlns="http:\/\/www\.w3\.org\/1998\/Math\/MathML" display="block" alttext="/);
  }
  expect(texToMathML('\\sum_{i}^{n} x', true)).toMatch(/<munderover>/);
  expect(texToMathML('\\frac{a}{b}')).toMatch(/<mfrac><mrow><mi>a<\/mi><\/mrow><mrow><mi>b<\/mi><\/mrow><\/mfrac>/);
  expect(() => texToMathML('\\nosuch{x}')).toThrow(/unknown command/);
  expect(texToMathML('\\text{alarm when }S')).toMatch(/<mtext>alarm when\u00a0<\/mtext>/); // edge space survives
  expect(() => texToMathML('\\frac{a}{b')).toThrow(/missing \}/);
  const o: RenderOptions = {href: (u) => u};
  const block = render(':::math Two formulas\na = b ;; note one\nc = \\frac{d}{e}\n:::', o);
  expect((block.match(/<math /g) || []).length).toBe(2);
  expect(block).toMatch(/<span class="f-note">note one<\/span>/);
  expect(render('Inline \\( p_1 = 0.6 p_0 \\) here.', o)).toMatch(/<p>Inline <math xmlns=[^>]+><mrow><msub>/);
});

test('A walkthrough needs markers and list items that match one to one', () => {
  const svg = '<svg aria-label="x"><g data-step="1"></g><g data-step="2"></g></svg>';
  const o: RenderOptions = {href: (u) => u, diagramSvg: () => svg};
  const ok = render(':::walkthrough d | A diagram of two steps | Cap\n1. first `code`\n2. second\n:::', o);
  expect(ok).toMatch(/<figure class="walk">/);
  expect(ok).toMatch(/<li class="wt-item" value="2"><span class="wt-n" aria-hidden="true">2<\/span><span>second<\/span><\/li>/);
  expect(ok).toMatch(/aria-label="A diagram of two steps"/);
  expect(() => render(':::walkthrough d | A diagram of two steps\n1. only one\n:::', o)).toThrow(/must match one to one/);
  expect(() => render(':::walkthrough d | A diagram of two steps\n1. a\n2. b\n3. c\n:::', o)).toThrow(/must match one to one/);
  expect(() => render(':::walkthrough d | A diagram of two steps\nno number\n:::', o)).toThrow(/"N\. text"/);
});

test('proseRuns counts consecutive prose between visuals', () => {
  const html = ['<p>one two three</p>', '<ul><li>four five</li></ul>', '<figure class="chart"></figure>', '<p>six</p>'].join('\n');
  expect(proseRuns(html)).toEqual([5, 1]);
  expect(PROSE_LIMIT).toBeLessThanOrEqual(120);
});

test('Every page keeps prose between visuals at or under the limit', () => {
  for (const page of [getHome(), ...getPages()]) {
    const runs = proseRuns(page.html);
    expect(Math.max(0, ...runs), `${page.slug}: ${Math.max(...runs)} words of prose between two visuals`).toBeLessThanOrEqual(PROSE_LIMIT);
  }
});

test('The evidence-heavy pages keep total running prose short', () => {
  for (const slug of ['route-lab', 'evidence', 'model-ladder', 'detector']) {
    const total = proseRuns(getPage(slug)!.html).reduce((a, b) => a + b, 0);
    expect(total, `${slug}: ${total} words of running prose`).toBeLessThanOrEqual(150);
  }
});

test('Pages with formulas render well-formed MathML with the TeX kept as alt text, and no page loads anything external', () => {
  for (const slug of ['allocator', 'detector', 'model-ladder', 'how-we-collect-city-data', 'math']) {
    const html = getPage(slug)!.html;
    const maths = html.match(/<math\b[\s\S]*?<\/math>/g) || [];
    expect(maths.length, slug + ' has formulas').toBeGreaterThanOrEqual(1);
    for (const m of maths) {
      expect(balancedXml(m), slug + ': unbalanced MathML').toBe(true);
      expect(m, slug).toMatch(/alttext="[^"]+"/);
    }
  }
  expect((getPage('math')!.html.match(/<math\b/g) || []).length, 'the math page carries every formula').toBeGreaterThanOrEqual(12);
  for (const page of [getHome(), ...getPages()]) {
    expect(page.html, page.slug).not.toMatch(/<script|<link |@import|src="https?:|url\(http/i);
  }
});

test('Every JSON example on the API reference is part of the response recorded from the server', () => {
  const ex = JSON.parse(readFileSync(resolve(here, 'content/data/technical/api-examples.json'), 'utf8'));
  const subset = (a: unknown, b: unknown): boolean => {
    if (Array.isArray(a)) return Array.isArray(b) && a.every((x, i) => subset(x, b[i]));
    if (a && typeof a === 'object') return !!b && typeof b === 'object' && Object.entries(a).every(([k, v]) => subset(v, (b as Record<string, unknown>)[k]));
    return a === b;
  };
  const blocks = [...getPage('api-reference')!.body.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]));
  expect(blocks.length).toBeGreaterThanOrEqual(7);
  const recorded = (Object.values(ex) as {method?: string; response?: {detail?: unknown}; request?: unknown; status?: number}[])
    .filter((e) => e && e.method).flatMap((e) => [e.response, e.request, {status: e.status, detail: e.response?.detail}]);
  for (const b of blocks) expect(recorded.some((r) => subset(b, r)), 'not recorded: ' + JSON.stringify(b).slice(0, 80)).toBe(true);
  const endpoints = getPage('api-reference')!.body.match(/^\| `(GET|POST) [^`]+` \|/gm) || [];
  expect(endpoints.length).toBe(7);
  // The planner's Python server is still the old folder's until the swap task replaces it.
  const server = readFileSync(legacy('web/server.py'), 'utf8') + readFileSync(legacy('web/coordination.py'), 'utf8');
  expect((server.match(/@(city_api|router)\.(get|post)\(/g) || []).length, 'the table lists every endpoint').toBe(7);
});

test('Every decision has a kind, process entries are folded in the journal, and the rationale page links real entries', () => {
  const source = readFileSync(resolve(here, 'content/generated/decision.md'), 'utf8');
  const kinds = JSON.parse(readFileSync(resolve(here, 'content/data/decision-kinds.json'), 'utf8')).kinds;
  const {entries} = parseDecisions(source);
  for (const e of entries) expect(['design', 'process'].includes(kinds[e.id]), e.id + ' has no kind').toBe(true);
  const html = decisionListHtml(source, {href: (u) => u}, {}, kinds);
  const folded = html.slice(html.indexOf('<details class="dec-process">'));
  for (const e of entries.filter((x) => kinds[x.id] === 'process')) expect(folded.includes(`id="${e.id}"`), e.id + ' is folded').toBe(true);
  expect(() => decisionListHtml(source, {href: (u) => u}, {}, {})).toThrow(/has no kind/);
  const why = getPage('why-we-built-it')!;
  const cards = why.body.match(/^## \d+\. /gm) || [];
  expect(cards.length >= 12 && cards.length <= 18, 'curate 12 to 18 decisions').toBe(true);
  for (const [, id] of why.body.matchAll(/decision-log\/#(D\d+)/g)) expect(kinds[id], id + ' on the rationale page is a design decision').toBe('design');
  expect(why.body, 'rationale is engineering, not process').not.toMatch(/owner (asked|told|wanted)|approv|permission/i);
});

test('Old addresses are built as moved pages and every page has a unique order in its group', () => {
  expect(Object.keys(MOVED).length).toBeGreaterThanOrEqual(14);
  const pages = getPages();
  expect(pages.map((p) => p.slug)).toEqual(SLUGS);
  const groups = [...new Set(pages.map((p) => p.group))];
  expect(groups).toEqual(['Start here', 'How it is built', 'Data', 'Serving', 'Evidence', 'Why', 'Reference']);
});
