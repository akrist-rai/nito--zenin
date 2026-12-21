// Tests for the visual toolkit (VISUALS.md): ::metrics, ::chart, :::compare, :::steps, :::matrix, the chart generator,
// the pinned-numbers registry and the new pages. Everything reads files and strings, so it ports to any renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {render} from '../src/lib/markdown.ts';
import {chartHtml, chartNumbers, validateChart, CHART_TYPES} from '../src/lib/charts.ts';
import {getHome, getPage, getPages, loadChart, pinnedEntries, checkNumber, SLUGS} from '../src/lib/content.ts';

const here = resolve(fileURLToPath(import.meta.url), '../..');
const repo = resolve(here, '..');
const read = (p) => readFileSync(resolve(here, p), 'utf8');
const o = {href: (u) => u, chart: (n, c) => `<chart ${n} ${c}>`};
const base = {title: 'A test chart title', desc: 'A long enough description of a test chart for readers.', status: 'simulated', source: {label: 'x', href: '/docs/x/'}};
const specs = {
  hbar: {...base, type: 'hbar', rows: [{label: 'a', value: 1}, {label: 'b', value: -2, tone: 'accent'}], target: {value: 1.5, label: 'goal'}},
  vbar: {...base, type: 'vbar', rows: [{label: 'a', value: 3}, {label: 'b', value: -1}]},
  line: {...base, type: 'line', x: ['p', 'q', 'r'], series: [{name: 's1', values: [1, 2, 3]}, {name: 's2', values: [3, 2, 1], tone: 'muted'}]},
  dotci: {...base, type: 'dotci', rows: [{label: 'a', value: 1, lo: 0.5, hi: 1.5}], ref: {value: 0, label: 'zero'}},
  multiples: {...base, type: 'multiples', panels: [{title: 'P1', rows: [{label: 'a', value: 1}]}, {title: 'P2', rows: [{label: 'b', value: 2}]}]},
  heat: {...base, type: 'heat', cols: ['c1', 'c2'], heat: [{label: 'r1', values: [0, 4]}]},
  xy: {...base, type: 'xy', xlabel: 'x axis', ylabel: 'y axis', series: [{name: 's1', points: [[1, 2], [2, 3]], band: [[1, 1.5, 2.5], [2, 2.5, 3.5]], tone: 'accent'}], hlines: [{y: 2.5, label: 'ref'}], vlines: [{x: 1.5, label: 'event'}]},
  scatter: {...base, type: 'scatter', xlabel: 'x axis', ylabel: 'y axis', path: true, points: [{x: 1, y: 2, label: 'p1'}, {x: 2, y: 1, label: 'p2', tone: 'accent'}]},
  dumbbell: {...base, type: 'dumbbell', aLabel: 'before', bLabel: 'after', rows: [{label: 'r1', a: 0.9, b: 0.7}]},
  bars: {...base, type: 'bars', mode: 'stack', cats: ['c1', 'c2'], series: [{name: 's1', values: [1, 2]}, {name: 's2', values: [3, 1], tone: 'accent'}]},
  timeline: {...base, type: 'timeline', start: 0, end: 10, unit: 'h', lanes: [{label: 'lane', spans: [{from: 1, to: 4, label: 'span'}], marks: [{at: 6, label: 'mark'}]}]},
};

test('::metrics renders stat cards with a status word, a source link and a signed delta, and refuses bad rows', () => {
  const html = render(':::metrics | Title\n9.09% | a label | simulated | /docs/a/ | + better\n0.18% | b | measured | #x | = tie\n:::', o);
  assert.match(html, /<div class="metrics" role="list">/);
  assert.equal((html.match(/class="metric" role="listitem"/g) || []).length, 2);
  assert.match(html, /<p class="m-value">9\.09%<\/p>/);
  assert.match(html, /m-delta m-up"><span aria-hidden="true">▲<\/span> better/);
  assert.match(html, /m-delta m-flat/);
  assert.match(html, /<span class="tag tag-simulated">simulated<\/span> <a href="\/docs\/a\/">source<\/a>/);
  assert.throws(() => render(':::metrics\n1 | x | proven | /a/\n:::', o), /Unknown status/);
  assert.throws(() => render(':::metrics\n1 | x\n:::', o), /value \| label \| status/);
  assert.throws(() => render(':::metrics\n1 | x | simulated | /a/', o), /closing/);
  assert.throws(() => render(':::metrics\n1 | x | simulated | javascript:x\n:::', o), /Invalid metric source/);
  // the build passes every metric value to the pinned-number check
  assert.throws(() => render(':::metrics\n123.456 | x | simulated | /a/\n:::', {...o, checkNumber}), /not in content\/data\/numbers.json/);
  assert.doesNotThrow(() => render(':::metrics\n9.09% | x | simulated | /a/\n:::', {...o, checkNumber}));
});

test(':::compare, :::steps and :::matrix render and refuse bad input', () => {
  const cmp = render(':::compare Head\n### Left {tag:simulated}\n- one\n+++\n### Right\ntext\n:::', o);
  assert.match(cmp, /<div class="compare">.*cmp-key">A<\/span> Left <span class="tag tag-simulated">/s);
  assert.match(cmp, /cmp-key">B<\/span> Right<\/p><p>text<\/p>/);
  assert.throws(() => render(':::compare\n### only one\n:::', o), /at least two panels/);
  assert.throws(() => render(':::compare\nno title\n+++\n### b\n:::', o), /must start with "### Title"/);
  const steps = render(':::steps Pipeline\nFirst | does a | measured\nSecond | does b\n:::', o);
  assert.match(steps, /<ol class="steps"><li class="step"><span class="step-n" aria-hidden="true">1<\/span><p class="step-title">First <span class="tag tag-measured">/);
  assert.throws(() => render(':::steps\nA | b | maybe\n:::', o), /Unknown status/);
  const mx = render(':::matrix Cap\n| Claim | Status |\n|---|---|\n| x | simulated: in a toy |\n| y | plain |\n:::', o);
  assert.match(mx, /<table class="matrix"><caption>Cap<\/caption>/);
  assert.match(mx, /<td data-label="Status" class="mx mx-simulated"><span class="mx-word">simulated<\/span> in a toy<\/td>/);
  assert.match(mx, /<td data-label="Status">plain<\/td>/);
  assert.throws(() => render(':::matrix\n| a |\n|---|\n| b |\n:::', o), /needs a caption/);
  assert.throws(() => render(':::matrix Cap\nnot a table\n:::', o), /markdown table/);
  assert.match(render('::chart some-name | A caption', o), /<chart some-name A caption>/);
  assert.throws(() => render('::chart', o), /needs a name/);
});

test('Every chart type renders an accessible SVG with a table view, and bad specs fail', () => {
  for (const type of CHART_TYPES) {
    const html = chartHtml('t-' + type, specs[type], 'cap', (u) => u);
    assert.match(html, /<figure class="chart" id="chart-t-/, type);
    if (type === 'multiples') assert.match(html, /role="group" aria-labelledby=/, type);
    else assert.match(html, /<svg class="viz" viewBox="0 0 \d+ \d+" role="img" aria-labelledby="chart-t-\w+-t chart-t-\w+-d"[^>]*><title id="[^"]+">A test chart title<\/title><desc id="[^"]+">/, type);
    assert.match(html, /<details class="viz-data"><summary>Show the numbers<\/summary><table class="viz-table">/, type);
    assert.match(html, /<span class="tag tag-simulated">simulated<\/span> cap <span class="viz-src">Source: <a href="\/docs\/x\/">/, type);
    assert.match(html, /<title>[^<]+: /, type + ' has a tooltip per mark');
    assert.doesNotMatch(html, /NaN|undefined|Infinity|https?:\/\/(?!www\.w3\.org)/, type);
  }
  assert.throws(() => validateChart('x', {...specs.hbar, type: 'pie'}), /unknown chart type "pie"/);
  assert.throws(() => validateChart('x', {...specs.hbar, desc: 'short'}), /text alternative/);
  assert.throws(() => validateChart('x', {...specs.hbar, title: ''}), /needs a title/);
  assert.throws(() => validateChart('x', {...specs.hbar, status: 'proven'}), /unknown status/);
  assert.throws(() => validateChart('x', {...specs.hbar, source: undefined}), /needs a source/);
  assert.throws(() => validateChart('x', {...specs.dotci, rows: [{label: 'a', value: 3, lo: 0, hi: 1}]}), /outside its interval/);
  assert.throws(() => validateChart('x', {...specs.line, series: [{name: 's', values: [1]}]}), /length differs/);
  assert.throws(() => loadChart('no-such-chart'), /Unknown chart "no-such-chart"/);
  assert.deepEqual(chartNumbers(specs.dotci), [1, 0.5, 1.5]);
  // zero cells in a heat strip are hatched and labelled, not only coloured
  assert.match(chartHtml('h', specs.heat, '', (u) => u), /fill="url\(#chart-h-zero\)"/);
});

test('Every chart spec in content/data/charts is valid, used by a page, and every number it draws is pinned', () => {
  const names = readdirSync(resolve(here, 'content/data/charts')).map((f) => f.replace(/\.json$/, ''));
  assert.ok(names.length >= 20);
  const bodies = [getHome(), ...getPages()].map((p) => p.body).join('\n');
  for (const name of names) {
    assert.doesNotThrow(() => loadChart(name), name);
    assert.ok(bodies.includes(`::chart ${name}`), name + ' is used by a page');
  }
  const used = new Set(CHART_TYPES.filter((t) => names.some((n) => loadChart(n).spec.type === t)));
  assert.deepEqual([...used].sort(), [...CHART_TYPES].sort(), 'every chart type is used at least once');
});

test('The pinned-numbers registry: every needle is in its source, every value is in a needle, derived values add up', (t) => {
  const roots = [repo, process.env.NUMBERS_SOURCE_ROOT].filter(Boolean);
  let skipped = 0;
  for (const e of pinnedEntries()) {
    const root = roots.find((r) => existsSync(resolve(r, e.source)));
    if (!root) {
      assert.ok(e.untracked, `${e.id}: ${e.source} is missing but not marked untracked`);
      skipped++;
      continue;
    }
    const text = readFileSync(resolve(root, e.source), 'utf8');
    for (const n of e.needles) assert.ok(text.includes(n), `${e.id}: "${n}" not found in ${e.source}`);
    for (const v of e.values) {
      const [shown, expr] = v.split('=');
      if (expr) {
        const m = expr.match(/^([\d.]+)([+-])([\d.]+)$/);
        assert.ok(m, `${e.id}: derived value ${v} must be a+b or a-b`);
        const got = m[2] === '+' ? Number(m[1]) + Number(m[3]) : Number(m[1]) - Number(m[3]);
        assert.equal(got.toFixed(2), Number(shown).toFixed(2), `${e.id}: ${v}`);
        for (const part of [m[1], m[3]]) assert.ok(e.needles.some((n) => n.includes(part)), `${e.id}: ${part} not in a needle`);
      } else assert.ok(e.needles.some((n) => n.includes(shown.replace(/^\+/, ''))), `${e.id}: ${v} is not inside any needle`);
    }
  }
  if (skipped) t.diagnostic(`${skipped} untracked registry entries skipped (set NUMBERS_SOURCE_ROOT to the main checkout to check them)`);
});

test('Every page leads with a tl;dr and metric cards or a figure in its first screen, and is reachable from home', () => {
  const home = getHome();
  const shell = read('src/components/Shell.tsx');
  for (const page of getPages()) {
    assert.ok(page.tldr.length > 60, page.slug);
    if (page.slug === 'decision-log' || page.slug === 'glossary') continue;
    const first = page.html.search(/class="(metrics|walk|diagram|chart|matrix)/);
    assert.ok(first >= 0 && first < 1500, page.slug + ' has no visual in its first screen');
    assert.ok(home.html.includes(`/docs/${page.slug}/`), 'home links ' + page.slug);
  }
  for (const slug of ['big-picture', 'scoreboard', 'program-map', 'how-we-collect-city-data', 'api-reference', 'why-we-built-it', 'route-lab', 'evidence']) assert.match(shell, new RegExp(`/docs/${slug}`));
  for (const slug of ['big-picture', 'scoreboard', 'program-map', 'request-lifecycle', 'allocator', 'detector', 'model-ladder', 'herding', 'how-we-collect-city-data', 'data-schema', 'api-reference', 'inference-cost', 'reproduce', 'why-we-built-it', 'math']) {
    assert.match(getPage(slug).html, /class="metrics"/, slug + ' has metric cards');
    assert.match(getPage(slug).html, /callout-claim/, slug + ' says what it does not claim');
  }
  assert.doesNotMatch(shell, /akrist|github\.com/i, 'the header names no account');
});

test('Every guide page leads with a tl;dr; every page but the generated log also has a visual block', () => {
  for (const page of [getHome(), ...getPages()]) {
    assert.ok(page.tldr.length > 60, page.slug);
    if (page.slug === 'decision-log') continue;
    assert.match(page.html, /class="(metrics|compare|steps|matrix|chart|diagram)/, page.slug + ' has no visual block');
  }
});

test('The home tl;dr is the owner\'s statement with an evidence chip on every claim, and no overclaim', () => {
  const tldr = getHome().tldr;
  for (const idea of ['Ola, Uber and Rapido', 'Google Maps', 'butterfly effect', 'reverse-engineered', 'green and red', 'path B', 'bottleneck', 'piles onto that node', 'We use AI']) assert.ok(tldr.includes(idea), 'tl;dr lacks ' + idea);
  for (const t of ['not-built', 'simulated', 'unproven']) assert.match(tldr, new RegExp(`tag-${t}`));
  assert.match(tldr, /none of them is connected/);
  assert.doesNotMatch(tldr, /incapable|partner|integrat(ed|ion) with/i);
  assert.match(tldr, /not yet in production/);
});

test('Big picture, herding and the model ladder state the honesty limits the brief requires', () => {
  const bp = getPage('big-picture').body;
  assert.match(bp, /no integration, partnership or data exchange/);
  assert.match(bp, /What experiment would show it/);
  assert.match(getPage('herding').body, /We do not claim any size for the multi-app penalty/);
  const ladder = getPage('model-ladder').body;
  for (const n of ['2.53 mph', '1.5%', '0.837', '0.0012']) assert.ok(ladder.includes(n), 'ladder lacks ' + n);
  assert.match(ladder, /sealed test block has not been opened/);
  for (const name of ['big-picture', 'butterfly', 'bottleneck']) {
    const svg = read(`src/diagrams/${name}.svg`);
    assert.match(svg, /feDisplacementMap/, name);
  }
  assert.match(read('src/diagrams/butterfly.svg'), /illustration, not data/);
  assert.match(read('src/diagrams/big-picture.svg'), /none connected/);
});

test('The collection page shows the committed snapshot as charts and states the collector gap and the scheduled cloud runs', () => {
  const page = getPage('how-we-collect-city-data');
  const data = JSON.parse(read('content/data/data-status.json'));
  for (const c of data.cities) {
    assert.match(page.html, new RegExp(`${c.city.charAt(0).toUpperCase() + c.city.slice(1)}: ${c.usable_pairs}<`), c.city + ' bar');
    assert.equal(c.pairs_by_day_part[0], 0, c.city + ' night');
  }
  assert.match(page.html, /72 needed/);
  assert.match(page.body, /DNS outage/);
  const log = JSON.parse(read('content/data/collection-log.json'));
  for (const e of log.events.filter((x) => /scheduled cloud run/.test(x.what))) assert.ok(page.body.includes(e.at.slice(11, 16)), 'cloud run ' + e.at);
  assert.match(page.body, new RegExp(`${log.merged_frames} frames were merged`));
  assert.match(page.body, /::chart collection-timeline \|/);
  assert.deepEqual(data.cities.map((c) => c.usable_pairs), [21, 24, 24, 25, 25]); // bengaluru, chennai, delhi, hyderabad, mumbai
});

test('VISUALS.md documents every directive and chart type', () => {
  const doc = read('VISUALS.md');
  for (const d of [':::metrics', '::chart', ':::compare', ':::steps', ':::matrix', ':::math', ':::walkthrough', 'decision-kinds.json', 'numbers.json', ...CHART_TYPES]) assert.ok(doc.includes(d), 'VISUALS.md lacks ' + d);
  assert.match(read('AGENTS.md'), /VISUALS\.md/);
});

test('The cloud schedule is described as a request, with what GitHub actually fired beside it', () => {
  const log = JSON.parse(read('content/data/collection-log.json'));
  const diagrams = read('scripts/make-diagrams.mjs');
  for (const slug of ['how-we-collect-city-data', 'why-we-built-it', 'program-map']) {
    const body = getPage(slug).body;
    assert.doesNotMatch(body, /(runs|job|collector) every 36 minutes/, slug + ' states the request as a fact');
    assert.ok(body.includes(`${log.scheduled_cloud_runs}`) && body.includes(`${log.first_hours} hours`), slug + ' gives the fired count');
  }
  const collect = getPage('how-we-collect-city-data').body;
  for (const g of log.fired_gaps_minutes) assert.ok(collect.includes(String(g)), 'gap ' + g);
  assert.match(collect, /if it fired on time, not what it delivered/);
  assert.match(getPage('why-we-built-it').body, /about 16 pairs a day if it fires on time/);
  assert.doesNotMatch(diagrams, /scheduled every 36 min|visits every', '36 minutes|every 36 min', \{size: 15, bold/);
});

test('No page promises the removed in-page driving route, the OSRM demo server or a GitHub account link', () => {
  const old = /OSRM|Load driving route|select an alternative|focus a turn|street service time|demo server|github\.com\/|GitHub (account|profile|link)/i;
  for (const slug of SLUGS) assert.doesNotMatch(getPage(slug).body, old, slug);
  assert.doesNotMatch(read('scripts/make-diagrams.mjs'), /OSRM/);
  const privacy = getPage('privacy').body;
  assert.match(privacy, /only the city and the selected stops to our own service/);
  assert.match(privacy, /in a new tab only if you click/);
});
