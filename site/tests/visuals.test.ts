// Tests for the visual toolkit (VISUALS.md): ::metrics, ::chart, :::compare, :::steps, :::matrix, the chart generator,
// the pinned-numbers registry and the new pages. Everything reads files and strings, so it ports to any renderer.
import {expect, test} from 'bun:test';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {render, type RenderOptions} from '../src/lib/markdown';
import {PRIMARY_NAV} from '../src/lib/site';
import {chartHtml, chartNumbers, validateChart, CHART_TYPES, type ChartSpec} from '../src/lib/charts';
import {getHome, getPage, getPages, loadChart, pinnedEntries, checkNumber, SLUGS} from '../src/lib/content';
import {legacy, read, repo, site} from './helpers';

const o: RenderOptions = {href: (u) => u, chart: (n, c) => `<chart ${n} ${c}>`};
const base = {title: 'A test chart title', desc: 'A long enough description of a test chart for readers.', status: 'simulated', source: {label: 'x', href: '/docs/x/'}};
// the numeric chart types carry fields (points, a, b) that ChartSpec's loose row types do not name
const loose = (s: object) => s as unknown as ChartSpec;
const specs: Record<string, ChartSpec> = {
  hbar: {...base, type: 'hbar', rows: [{label: 'a', value: 1}, {label: 'b', value: -2, tone: 'accent'}], target: {value: 1.5, label: 'goal'}},
  vbar: {...base, type: 'vbar', rows: [{label: 'a', value: 3}, {label: 'b', value: -1}]},
  line: {...base, type: 'line', x: ['p', 'q', 'r'], series: [{name: 's1', values: [1, 2, 3]}, {name: 's2', values: [3, 2, 1], tone: 'muted'}]},
  dotci: {...base, type: 'dotci', rows: [{label: 'a', value: 1, lo: 0.5, hi: 1.5}], ref: {value: 0, label: 'zero'}},
  multiples: {...base, type: 'multiples', panels: [{title: 'P1', rows: [{label: 'a', value: 1}]}, {title: 'P2', rows: [{label: 'b', value: 2}]}]},
  heat: {...base, type: 'heat', cols: ['c1', 'c2'], heat: [{label: 'r1', values: [0, 4]}]},
  xy: loose({...base, type: 'xy', xlabel: 'x axis', ylabel: 'y axis', series: [{name: 's1', points: [[1, 2], [2, 3]], band: [[1, 1.5, 2.5], [2, 2.5, 3.5]], tone: 'accent'}], hlines: [{y: 2.5, label: 'ref'}], vlines: [{x: 1.5, label: 'event'}]}),
  scatter: {...base, type: 'scatter', xlabel: 'x axis', ylabel: 'y axis', path: true, points: [{x: 1, y: 2, label: 'p1'}, {x: 2, y: 1, label: 'p2', tone: 'accent'}]},
  dumbbell: loose({...base, type: 'dumbbell', aLabel: 'before', bLabel: 'after', rows: [{label: 'r1', a: 0.9, b: 0.7}]}),
  bars: {...base, type: 'bars', mode: 'stack', cats: ['c1', 'c2'], series: [{name: 's1', values: [1, 2]}, {name: 's2', values: [3, 1], tone: 'accent'}]},
  timeline: {...base, type: 'timeline', start: 0, end: 10, unit: 'h', lanes: [{label: 'lane', spans: [{from: 1, to: 4, label: 'span'}], marks: [{at: 6, label: 'mark'}]}]},
};

test('::metrics renders stat cards with a status word, a source link and a signed delta, and refuses bad rows', () => {
  const html = render(':::metrics | Title\n9.09% | a label | simulated | /docs/a/ | + better\n0.18% | b | measured | #x | = tie\n:::', o);
  expect(html).toMatch(/<div class="metrics" role="list">/);
  expect((html.match(/class="metric" role="listitem"/g) || []).length).toBe(2);
  expect(html).toMatch(/<p class="m-value">9\.09%<\/p>/);
  expect(html).toMatch(/m-delta m-up"><span aria-hidden="true">▲<\/span> better/);
  expect(html).toMatch(/m-delta m-flat/);
  expect(html).toMatch(/<span class="tag tag-simulated">simulated<\/span> <a href="\/docs\/a\/">source<\/a>/);
  expect(() => render(':::metrics\n1 | x | proven | /a/\n:::', o)).toThrow(/Unknown status/);
  expect(() => render(':::metrics\n1 | x\n:::', o)).toThrow(/value \| label \| status/);
  expect(() => render(':::metrics\n1 | x | simulated | /a/', o)).toThrow(/closing/);
  expect(() => render(':::metrics\n1 | x | simulated | javascript:x\n:::', o)).toThrow(/Invalid metric source/);
  // the build passes every metric value to the pinned-number check
  expect(() => render(':::metrics\n123.456 | x | simulated | /a/\n:::', {...o, checkNumber})).toThrow(/not in content\/data\/numbers.json/);
  expect(() => render(':::metrics\n9.09% | x | simulated | /a/\n:::', {...o, checkNumber})).not.toThrow();
});

test(':::compare, :::steps and :::matrix render and refuse bad input', () => {
  const cmp = render(':::compare Head\n### Left {tag:simulated}\n- one\n+++\n### Right\ntext\n:::', o);
  expect(cmp).toMatch(/<div class="compare">.*cmp-key">A<\/span> Left <span class="tag tag-simulated">/s);
  expect(cmp).toMatch(/cmp-key">B<\/span> Right<\/p><p>text<\/p>/);
  expect(() => render(':::compare\n### only one\n:::', o)).toThrow(/at least two panels/);
  expect(() => render(':::compare\nno title\n+++\n### b\n:::', o)).toThrow(/must start with "### Title"/);
  const steps = render(':::steps Pipeline\nFirst | does a | measured\nSecond | does b\n:::', o);
  expect(steps).toMatch(/<ol class="steps"><li class="step"><span class="step-n" aria-hidden="true">1<\/span><p class="step-title">First <span class="tag tag-measured">/);
  expect(() => render(':::steps\nA | b | maybe\n:::', o)).toThrow(/Unknown status/);
  const mx = render(':::matrix Cap\n| Claim | Status |\n|---|---|\n| x | simulated: in a toy |\n| y | plain |\n:::', o);
  expect(mx).toMatch(/<table class="matrix"><caption>Cap<\/caption>/);
  expect(mx).toMatch(/<td data-label="Status" class="mx mx-simulated"><span class="mx-word">simulated<\/span> in a toy<\/td>/);
  expect(mx).toMatch(/<td data-label="Status">plain<\/td>/);
  expect(() => render(':::matrix\n| a |\n|---|\n| b |\n:::', o)).toThrow(/needs a caption/);
  expect(() => render(':::matrix Cap\nnot a table\n:::', o)).toThrow(/markdown table/);
  expect(render('::chart some-name | A caption', o)).toMatch(/<chart some-name A caption>/);
  expect(() => render('::chart', o)).toThrow(/needs a name/);
});

test('Every chart type renders an accessible SVG with a table view, and bad specs fail', () => {
  for (const type of CHART_TYPES) {
    const html = chartHtml('t-' + type, specs[type], 'cap', (u) => u);
    expect(html, type).toMatch(/<figure class="chart" id="chart-t-/);
    if (type === 'multiples') expect(html, type).toMatch(/role="group" aria-labelledby=/);
    else expect(html, type).toMatch(/<svg class="viz" viewBox="0 0 \d+ \d+" role="img" aria-labelledby="chart-t-\w+-t chart-t-\w+-d"[^>]*><title id="[^"]+">A test chart title<\/title><desc id="[^"]+">/);
    expect(html, type).toMatch(/<details class="viz-data"><summary>Show the numbers<\/summary><table class="viz-table">/);
    expect(html, type).toMatch(/<span class="tag tag-simulated">simulated<\/span> cap <span class="viz-src">Source: <a href="\/docs\/x\/">/);
    expect(html, type + ' has a tooltip per mark').toMatch(/<title>[^<]+: /);
    expect(html, type).not.toMatch(/NaN|undefined|Infinity|https?:\/\/(?!www\.w3\.org)/);
  }
  expect(() => validateChart('x', {...specs.hbar, type: 'pie' as never})).toThrow(/unknown chart type "pie"/);
  expect(() => validateChart('x', {...specs.hbar, desc: 'short'})).toThrow(/text alternative/);
  expect(() => validateChart('x', {...specs.hbar, title: ''})).toThrow(/needs a title/);
  expect(() => validateChart('x', {...specs.hbar, status: 'proven'})).toThrow(/unknown status/);
  expect(() => validateChart('x', {...specs.hbar, source: undefined as never})).toThrow(/needs a source/);
  expect(() => validateChart('x', {...specs.dotci, rows: [{label: 'a', value: 3, lo: 0, hi: 1}]})).toThrow(/outside its interval/);
  expect(() => validateChart('x', {...specs.line, series: [{name: 's', values: [1]}]})).toThrow(/length differs/);
  expect(() => loadChart('no-such-chart')).toThrow(/Unknown chart "no-such-chart"/);
  expect(chartNumbers(specs.dotci)).toEqual([1, 0.5, 1.5]);
  // zero cells in a heat strip are hatched and labelled, not only coloured
  expect(chartHtml('h', specs.heat, '', (u) => u)).toMatch(/fill="url\(#chart-h-zero\)"/);
});

test('Every chart spec in content/data/charts is valid, used by a page, and every number it draws is pinned', () => {
  const names = readdirSync(resolve(site, 'content/data/charts')).map((f) => f.replace(/\.json$/, ''));
  expect(names.length).toBeGreaterThanOrEqual(20);
  const bodies = [getHome(), ...getPages()].map((p) => p.body).join('\n');
  for (const name of names) {
    expect(() => loadChart(name), name).not.toThrow();
    expect(bodies.includes(`::chart ${name}`), name + ' is used by a page').toBe(true);
  }
  const used = new Set(CHART_TYPES.filter((t) => names.some((n) => loadChart(n).spec.type === t)));
  expect([...used].sort(), 'every chart type is used at least once').toEqual([...CHART_TYPES].sort());
});

// Entries whose source file exists only in the main checkout (research reports that were never committed) are
// read from NUMBERS_SOURCE_ROOT. Without it they are skipped with a log line; with it set, none may be skipped.
test('The pinned-numbers registry: every needle is in its source, every value is in a needle, derived values add up', () => {
  const roots = [repo, process.env.NUMBERS_SOURCE_ROOT].filter((r): r is string => !!r);
  const skipped: string[] = [];
  let checked = 0;
  for (const e of pinnedEntries()) {
    const root = roots.find((r) => existsSync(resolve(r, e.source)));
    if (!root) {
      expect(e.untracked, `${e.id}: ${e.source} is missing but not marked untracked`).toBe(true);
      skipped.push(`${e.id} (${e.source})`);
      continue;
    }
    checked++;
    const text = readFileSync(resolve(root, e.source), 'utf8');
    for (const n of e.needles) expect(text.includes(n), `${e.id}: "${n}" not found in ${e.source}`).toBe(true);
    for (const v of e.values) {
      const [shown, expr] = v.split('=');
      if (expr) {
        const m = expr.match(/^([\d.]+)([+-])([\d.]+)$/);
        expect(m, `${e.id}: derived value ${v} must be a+b or a-b`).toBeTruthy();
        const got = m![2] === '+' ? Number(m![1]) + Number(m![3]) : Number(m![1]) - Number(m![3]);
        expect(got.toFixed(2), `${e.id}: ${v}`).toBe(Number(shown).toFixed(2));
        for (const part of [m![1], m![3]]) expect(e.needles.some((n) => n.includes(part)), `${e.id}: ${part} not in a needle`).toBe(true);
      } else expect(e.needles.some((n) => n.includes(shown.replace(/^\+/, ''))), `${e.id}: ${v} is not inside any needle`).toBe(true);
    }
  }
  console.log(`pinned numbers: ${checked} entries checked against their source, ${skipped.length} untracked entries skipped`
    + (skipped.length ? ` (set NUMBERS_SOURCE_ROOT to the main checkout to check them): ${skipped.join(', ')}` : ''));
  if (process.env.NUMBERS_SOURCE_ROOT) expect(skipped, 'NUMBERS_SOURCE_ROOT is set, so every source must be reachable').toEqual([]);
});

test('Every page leads with a tl;dr and metric cards or a figure in its first screen, and is reachable from home', () => {
  const home = getHome();
  // The header links and the footer sentence live in src/lib/site.ts and the Nav and Footer components.
  const shell = [read('src/lib/site.ts'), read('src/lib/components/Nav.svelte'), read('src/lib/components/Footer.svelte')].join('\n');
  for (const page of getPages()) {
    expect(page.tldr.length, page.slug).toBeGreaterThan(60);
    if (page.slug === 'decision-log' || page.slug === 'glossary') continue;
    const first = page.html.search(/class="(metrics|walk|diagram|chart|matrix)/);
    expect(first >= 0 && first < 1500, page.slug + ' has no visual in its first screen').toBe(true);
    expect(home.html.includes(`/docs/${page.slug}/`), 'home links ' + page.slug).toBe(true);
  }
  expect(PRIMARY_NAV.map((n) => n.slug), 'the header links').toEqual(['big-picture', 'scoreboard', 'program-map', 'how-we-collect-city-data', 'api-reference', 'evidence', 'why-we-built-it', 'route-lab']);
  for (const slug of ['big-picture', 'scoreboard', 'program-map', 'request-lifecycle', 'allocator', 'detector', 'model-ladder', 'herding', 'how-we-collect-city-data', 'data-schema', 'api-reference', 'inference-cost', 'reproduce', 'why-we-built-it', 'math']) {
    expect(getPage(slug)!.html, slug + ' has metric cards').toMatch(/class="metrics"/);
    expect(getPage(slug)!.html, slug + ' says what it does not claim').toMatch(/callout-claim/);
  }
  expect(shell).toMatch(/Every number is tagged measured, simulated, assumed, unproven or not built/);
  expect(shell, 'the header and footer name no account').not.toMatch(/akrist|github\.com/i);
});

test('Every guide page leads with a tl;dr; every page but the generated log also has a visual block', () => {
  for (const page of [getHome(), ...getPages()]) {
    expect(page.tldr.length, page.slug).toBeGreaterThan(60);
    if (page.slug === 'decision-log') continue;
    expect(page.html, page.slug + ' has no visual block').toMatch(/class="(metrics|compare|steps|matrix|chart|diagram)/);
  }
});

test('The home tl;dr is the owner\'s statement with an evidence chip on every claim, and no overclaim', () => {
  const tldr = getHome().tldr;
  for (const idea of ['Ola, Uber and Rapido', 'Google Maps', 'butterfly effect', 'reverse-engineered', 'green and red', 'path B', 'bottleneck', 'piles onto that node', 'We use AI']) expect(tldr.includes(idea), 'tl;dr lacks ' + idea).toBe(true);
  for (const t of ['not-built', 'simulated', 'unproven']) expect(tldr).toMatch(new RegExp(`tag-${t}`));
  expect(tldr).toMatch(/none of them is connected/);
  expect(tldr).not.toMatch(/incapable|partner|integrat(ed|ion) with/i);
  expect(tldr).toMatch(/not yet in production/);
});

test('Big picture, herding and the model ladder state the honesty limits the brief requires', () => {
  const bp = getPage('big-picture')!.body;
  expect(bp).toMatch(/no integration, partnership or data exchange/);
  expect(bp).toMatch(/What experiment would show it/);
  expect(getPage('herding')!.body).toMatch(/We do not claim any size for the multi-app penalty/);
  const ladder = getPage('model-ladder')!.body;
  for (const n of ['2.53 mph', '1.5%', '0.837', '0.0012']) expect(ladder.includes(n), 'ladder lacks ' + n).toBe(true);
  expect(ladder).toMatch(/sealed test block has not been opened/);
  for (const name of ['big-picture', 'butterfly', 'bottleneck']) {
    expect(read(`src/diagrams/${name}.svg`), name).toMatch(/feDisplacementMap/);
  }
  expect(read('src/diagrams/butterfly.svg')).toMatch(/illustration, not data/);
  expect(read('src/diagrams/big-picture.svg')).toMatch(/none connected/);
});

test('The collection page shows the committed snapshot as charts and states the collector gap and the scheduled cloud runs', () => {
  const page = getPage('how-we-collect-city-data')!;
  const data = JSON.parse(read('content/data/data-status.json'));
  for (const c of data.cities) {
    expect(page.html, c.city + ' bar').toMatch(new RegExp(`${c.city.charAt(0).toUpperCase() + c.city.slice(1)}: ${c.usable_pairs}<`));
    expect(c.pairs_by_day_part[0], c.city + ' night').toBe(0);
  }
  expect(page.html).toMatch(/72 needed/);
  expect(page.body).toMatch(/DNS outage/);
  const log = JSON.parse(read('content/data/collection-log.json'));
  for (const e of log.events.filter((x: {what: string}) => /scheduled cloud run/.test(x.what))) expect(page.body.includes(e.at.slice(11, 16)), 'cloud run ' + e.at).toBe(true);
  expect(page.body).toMatch(new RegExp(`${log.merged_frames} frames were merged`));
  expect(page.body).toMatch(/::chart collection-timeline \|/);
  expect(data.cities.map((c: {usable_pairs: number}) => c.usable_pairs)).toEqual([21, 24, 24, 25, 25]); // bengaluru, chennai, delhi, hyderabad, mumbai
});

test('VISUALS.md documents every directive and chart type', () => {
  const doc = read('VISUALS.md');
  for (const d of [':::metrics', '::chart', ':::compare', ':::steps', ':::matrix', ':::math', ':::walkthrough', 'decision-kinds.json', 'numbers.json', ...CHART_TYPES]) expect(doc.includes(d), 'VISUALS.md lacks ' + d).toBe(true);
  // AGENTS.md is the old folder's until the workspace replaces it in the swap task.
  expect(readFileSync(legacy('AGENTS.md'), 'utf8')).toMatch(/VISUALS\.md/);
});

test('The cloud schedule is described as a request, with what GitHub actually fired beside it', () => {
  const log = JSON.parse(read('content/data/collection-log.json'));
  const diagrams = read('scripts/make-diagrams.mjs');
  for (const slug of ['how-we-collect-city-data', 'why-we-built-it', 'program-map']) {
    const body = getPage(slug)!.body;
    expect(body, slug + ' states the request as a fact').not.toMatch(/(runs|job|collector) every 36 minutes/);
    expect(body.includes(`${log.scheduled_cloud_runs}`) && body.includes(`${log.first_hours} hours`), slug + ' gives the fired count').toBe(true);
  }
  const collect = getPage('how-we-collect-city-data')!.body;
  for (const g of log.fired_gaps_minutes) expect(collect.includes(String(g)), 'gap ' + g).toBe(true);
  expect(collect).toMatch(/if it fired on time, not what it delivered/);
  expect(getPage('why-we-built-it')!.body).toMatch(/about 16 pairs a day if it fires on time/);
  expect(diagrams).not.toMatch(/scheduled every 36 min|visits every', '36 minutes|every 36 min', \{size: 15, bold/);
});

test('No page promises the removed in-page driving route, the OSRM demo server or a GitHub account link', () => {
  const old = /OSRM|Load driving route|select an alternative|focus a turn|street service time|demo server|github\.com\/|GitHub (account|profile|link)/i;
  for (const slug of SLUGS) expect(getPage(slug)!.body, slug).not.toMatch(old);
  expect(read('scripts/make-diagrams.mjs')).not.toMatch(/OSRM/);
  const privacy = getPage('privacy')!.body;
  expect(privacy).toMatch(/only the city and the selected stops to our own service/);
  expect(privacy).toMatch(/in a new tab only if you click/);
});
