// What reaches an attribute or an element's text in the drawn charts and diagrams: a chart tone is one of a few
// words, every other string is escaped, and every SVG the site ships (src/diagrams, the walkthrough and figure copies
// in the built pages, every drawn chart) parses as XML. The XML check is a strict reader in tests/xml.ts, not the
// aria-label length that an earlier regex test used (it accepted a truncated label).
import {expect, test} from 'bun:test';
import {readdirSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {render, type RenderOptions} from '../src/lib/markdown';
import {chartHtml, validateChart, TONES, type ChartSpec} from '../src/lib/charts';
import {loadChart, SLUGS} from '../src/lib/content';
import {site} from './helpers';
import {inlineSvgs, parseXml} from './xml';

const base = {title: 'A test chart title', desc: 'A long enough description of a test chart for readers.', status: 'simulated', source: {label: 'x', href: '/docs/x/'}};
const EVIL = 'x" onmouseover="alert(1)';

// one spec per drawing routine that takes a tone, with the tone in every place the type reads it
const withTone = (t: unknown): Record<string, object> => ({
  hbar: {...base, type: 'hbar', rows: [{label: 'a', value: 1, tone: t}]},
  vbar: {...base, type: 'vbar', rows: [{label: 'a', value: 1, tone: t}]},
  line: {...base, type: 'line', x: ['p', 'q'], series: [{name: 's', values: [1, 2], tone: t}]},
  dotci: {...base, type: 'dotci', rows: [{label: 'a', value: 1, lo: 0, hi: 2, tone: t}]},
  multiples: {...base, type: 'multiples', panels: [{title: 'P', rows: [{label: 'a', value: 1, tone: t}]}]},
  xy: {...base, type: 'xy', xlabel: 'x', ylabel: 'y', series: [{name: 's', tone: t, points: [[1, 2], [2, 3]], band: [[1, 1, 3], [2, 2, 4]]}]},
  scatter: {...base, type: 'scatter', xlabel: 'x', ylabel: 'y', points: [{x: 1, y: 2, label: 'p', tone: t}]},
  dumbbell: {...base, type: 'dumbbell', aLabel: 'a', bLabel: 'b', rows: [{label: 'r', a: 1, b: 2, tone: t}]},
  bars: {...base, type: 'bars', mode: 'group', cats: ['c'], series: [{name: 's', values: [1], tone: t}]},
  timeline: {...base, type: 'timeline', start: 0, end: 10, lanes: [{label: 'l', spans: [{from: 1, to: 2, label: 's', tone: t}]}]},
});

test('a chart tone outside accent, muted, second, main is refused in every chart type that reads one', () => {
  expect([...TONES].sort()).toEqual(['accent', 'main', 'muted', 'second']);
  for (const tone of [EVIL, 'accnet', 'ACCENT', '', 'x onmouseover=y', 7, {}]) {
    for (const [type, spec] of Object.entries(withTone(tone))) {
      expect(() => validateChart('t', spec as ChartSpec), `${type} with tone ${JSON.stringify(tone)}`).toThrow(/tone/);
      expect(() => chartHtml('t', spec as ChartSpec, '', (u) => u), `${type} render`).toThrow(/tone/);
    }
  }
  for (const tone of [...TONES, undefined, null]) {
    for (const [type, spec] of Object.entries(withTone(tone))) expect(() => validateChart('t', spec as ChartSpec), `${type} ${tone}`).not.toThrow();
  }
});

test('every committed chart uses only the allowed tones (the build would refuse otherwise)', () => {
  const dir = resolve(site, 'content/data/charts');
  let n = 0;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    validateChart(f, loadChart(f.replace(/\.json$/, '')).spec);
    n++;
  }
  expect(n).toBeGreaterThanOrEqual(35);
});

// Replace every string in a spec with hostile text, except the words that select a branch (type, status, mode, tone, scale).
const KEEP = new Set(['type', 'status', 'mode', 'tone', 'scale', 'generated_by', 'generated']);
function hostile(node: unknown, key = ''): unknown {
  if (Array.isArray(node)) return node.map((n) => hostile(n, key));
  if (node && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, hostile(v, k)]));
  if (typeof node === 'string' && !KEEP.has(key) && key !== 'href') return `${EVIL} <b>&amp; &x;</b> '"`;
  return node;
}

test('every chart in content/, with every text field replaced by hostile text, still draws well-formed SVG with no injected attribute', () => {
  const dir = resolve(site, 'content/data/charts');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const spec = hostile(loadChart(f.replace(/\.json$/, '')).spec) as ChartSpec;
    const html = chartHtml(f, spec, '', (u) => u);
    // the whole figure (chart, caption, table) is well-formed, and no element carries an event-handler or style attribute
    for (const e of parseXml(html, f)) expect(Object.keys(e.attrs).filter((a) => /^on|^style$/i.test(a)), `${f} <${e.name}>`).toEqual([]);
    expect(html, f).not.toContain('<b>');
  }
});

test('every committed chart, as drawn, is well-formed XML', () => {
  const dir = resolve(site, 'content/data/charts');
  let svgs = 0;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const html = chartHtml(f, loadChart(f.replace(/\.json$/, '')).spec, '', (u) => u);
    for (const s of inlineSvgs(html)) { parseXml(s, f); svgs++; }
  }
  expect(svgs).toBeGreaterThanOrEqual(45);
});

test('the XML reader itself rejects the failure it exists for (labels with quotes, "<", bare "&", mismatched tags)', () => {
  const ok = '<svg xmlns="http://www.w3.org/2000/svg" aria-label="a &quot;b&quot; &lt;c&gt; &amp; d"><g><path d="M0 0"/></g></svg>';
  expect(parseXml(ok)[0].attrs['aria-label']).toBe('a &quot;b&quot; &lt;c&gt; &amp; d');
  // the shape the reviewer found: the label cut at an inner quote, the rest left as junk attributes
  expect(() => parseXml('<svg aria-label="fields."city:from|to", origin, destination.">')).toThrow(/malformed attribute|separated/);
  expect(() => parseXml('<svg aria-label="history/<source_updated>.json"></svg>')).toThrow(/malformed attribute/);
  expect(() => parseXml('<svg><text>a & b</text></svg>')).toThrow(/bare "&"/);
  expect(() => parseXml('<svg><g></svg>')).toThrow(/does not match/);
  expect(() => parseXml('<svg><g></g>')).toThrow(/unclosed/);
  expect(() => parseXml('<svg a="1" a="2"/>')).toThrow(/duplicate/);
});

test('every diagram in src/diagrams parses as XML and has a real label', () => {
  const dir = resolve(site, 'src/diagrams');
  const files = readdirSync(dir).filter((f) => f.endsWith('.svg'));
  expect(files.length).toBeGreaterThanOrEqual(30);
  for (const f of files) {
    const els = parseXml(readFileSync(resolve(dir, f), 'utf8'), f);
    expect(els[0].name, f).toBe('svg');
    expect(els[0].attrs['role'], f).toBe('img');
    expect((els[0].attrs['aria-label'] ?? '').length, f).toBeGreaterThan(40);
  }
});

test('the diagram generator escapes its labels: a quote, "<" and "&" in a label come out as entities', () => {
  const src = readFileSync(resolve(site, 'scripts/make-diagrams.mjs'), 'utf8');
  expect(src).toMatch(/aria-label="\$\{xmlEsc\(label\)\}"/);
  expect(src).toMatch(/\$\{xmlEsc\(str\)\}<\/text>/);
  const snap = readFileSync(resolve(site, 'src/diagrams/snapshot-schema.svg'), 'utf8');
  expect(snap).toContain('&quot;city:from|to&quot;');
  expect(readFileSync(resolve(site, 'src/diagrams/data-pipeline.svg'), 'utf8')).toContain('history/&lt;source_updated&gt;.json');
});

test('a walkthrough refuses a diagram whose own <svg> tag is malformed, instead of leaking junk attributes', () => {
  const bad = '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="fields."city:from|to", origin."><g data-step="1"></g></svg>';
  const o: RenderOptions = {href: (u) => u, diagramSvg: () => bad};
  expect(() => render(':::walkthrough d | A long enough alternative text | cap\n1. one\n:::', o)).toThrow(/malformed/);
  const good = '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="x &quot;q&quot;"><g data-step="1"></g></svg>';
  const html = render(':::walkthrough d | A long enough alternative text | cap\n1. one\n:::', {...o, diagramSvg: () => good});
  parseXml(inlineSvgs(html)[0]);
});

test('the built content: every <svg> in every rendered page (walkthrough, figure, chart) is well-formed XML', () => {
  const pages = JSON.parse(readFileSync(resolve(site, 'src/lib/generated/pages.json'), 'utf8')) as {slug: string; html: string}[];
  expect(pages.map((p) => p.slug).sort()).toEqual(['index', ...SLUGS].sort());
  let n = 0;
  for (const p of pages) for (const s of inlineSvgs(p.html)) { parseXml(s, p.slug); n++; }
  expect(n).toBeGreaterThan(80);
});
