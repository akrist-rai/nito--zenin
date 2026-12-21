// Tests for the essay blocks (directives), the essay pages and the figures they quote.
// Everything here checks files and strings, so it carries over to any renderer that reads the same content.
import {expect, test} from 'bun:test';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {getHome, getPage, getPages, checkEssay} from '../src/lib/content';
import {render, type RenderOptions} from '../src/lib/markdown';
import {PRIMARY_NAV} from '../src/lib/site';
import {read, site} from './helpers';

const ESSAYS = ['why-not-one-model', 'why-the-first-number-was-too-good', 'catching-the-sudden-dodge', 'how-we-collect-city-data'];
const NEW_FIGURES = ['herd-vs-spread', 'share-strip', 'detector-schematic', 'layered-stack', 'baseline-bars', 'collection-pipeline', 'day-parts'];
const diagram = (name: string, caption: string) => {
  const svg = read('src/diagrams/' + name + '.svg').trim();
  return `<figure class="diagram">${svg}${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
};
const options: RenderOptions = {href: (u) => u, diagram};

test('::tldr, ::callout, ::figure and ::annotated render and refuse bad input', () => {
  expect(render('::tldr The short version.', options)).toMatch(/<p class="tldr"><strong>tl;dr:<\/strong> The short version\.<\/p>/);
  expect(() => render('::tldr', options)).toThrow(/needs text/);
  for (const tone of ['note', 'warning', 'pointer', 'claim']) {
    const html = render(`:::callout ${tone}\nBody text.\n:::`, options);
    expect(html).toMatch(new RegExp(`<div class="callout callout-${tone}" role="note"><p class="callout-title">`));
  }
  expect(render(':::callout claim\nx\n:::', options)).toMatch(/What we are not claiming/);
  expect(render(':::callout note | My title\n- one\n- two\n:::', options)).toMatch(/My title<\/p><ul><li>one<\/li><li>two<\/li><\/ul>/);
  expect(() => render(':::callout loud\nx\n:::', options)).toThrow(/Unknown callout tone/);
  expect(() => render(':::callout note\nx', options)).toThrow(/closing/);
  expect(() => render(':::callout\nx\n:::', options)).toThrow(/needs a tone/);

  const fig = render('::figure share-strip | Ten riders become ten routes in a strip. | A caption', options);
  expect(fig).toMatch(/aria-label="Ten riders become ten routes in a strip\."/);
  expect(fig).toMatch(/<figcaption>A caption<\/figcaption>/);
  expect(() => render('::figure share-strip | short', options)).toThrow(/real alt text/);
  expect(() => render('::figure share-strip', options)).toThrow(/needs a source, alt text/);
  expect(render('::figure /figures/a.png | A long enough alt text for a plot', options)).toMatch(/<img src="\/figures\/a.png" alt="A long enough alt text for a plot"/);

  const ann = render(':::annotated A title | json\n{\n  "a": 1, ;; one\n  "b": "x"\n}\n:::', options);
  expect(ann).toMatch(/<figure class="annotated"><figcaption class="acap">A title<\/figcaption><pre tabindex="0" role="region"/);
  expect(ann).toMatch(/<span class="anote"> \(one\)<\/span>/);
  expect(ann).toMatch(/<span class="tk-n">1<\/span>/);
  expect(() => render(':::annotated A title | json\n{}\n:::', options)).toThrow(/at least one/);
  expect(() => render(':::annotated\nx ;; y\n:::', options)).toThrow(/needs a title/);
});

test('Code blocks and annotated blocks can be reached from the keyboard', () => {
  expect(render('```python\nx = 1\n```', options)).toMatch(/<pre tabindex="0" role="region" aria-label="Code example">/);
});

test('The essay checklist fails the build when a piece is missing', () => {
  const meta: Record<string, string> = {tldr: 'x', written: '2026-12-21', status: 'simulated'};
  const without = (k: string) => Object.fromEntries(Object.entries(meta).filter(([key]) => key !== k));
  const body = '::figure herd-vs-spread | A long alt text for the figure | cap\n\n:::callout claim\nx\n:::';
  expect(() => checkEssay('e', body, meta, ['D01'])).not.toThrow();
  expect(() => checkEssay('e', body, without('tldr'), ['D01'])).toThrow(/::tldr/);
  expect(() => checkEssay('e', body, without('written'), ['D01'])).toThrow(/written/);
  expect(() => checkEssay('e', body, without('status'), ['D01'])).toThrow(/status/);
  expect(() => checkEssay('e', body, meta, [])).toThrow(/decisions/);
  expect(() => checkEssay('e', ':::callout claim\nx\n:::', meta, ['D01'])).toThrow(/::figure/);
  expect(() => checkEssay('e', '::figure a | A long alt text here | c', meta, ['D01'])).toThrow(/not claiming/);
  expect(() => checkEssay('e', body + '\n\n## Later\n\ntext', meta, ['D01'])).toThrow(/last section/);
});

test('The four essays exist, follow the pattern and are linked from home, the hub and the navigation', () => {
  const home = getHome();
  const hub = getPage('essays')!;
  expect(hub.group).toBe('Essays');
  for (const slug of ESSAYS) {
    const page = getPage(slug)!;
    expect(page.kind, slug).toBe('essay');
    expect(page.group, slug).toBe('Essays');
    expect(page.tldr.length, slug + ' has a tl;dr').toBeGreaterThan(80);
    expect(page.meta, slug).toMatch(/^Written 2026-12-21 · Status: .+ · Evidence: <a /);
    expect((page.html.match(/<figure class="diagram">/g) || []).length, slug + ' has a drawn figure').toBeGreaterThanOrEqual(1);
    expect(page.html.includes('<img'), slug + ' uses drawn SVG figures only').toBe(false);
    const claim = page.html.lastIndexOf('callout-claim');
    const behind = page.html.indexOf('Decisions behind this page');
    expect(claim > 0 && behind > claim, slug + ' ends with the not-claiming callout, then the decisions').toBe(true);
    for (const id of page.decisionIds) expect(page.html.slice(behind), slug + ' ' + id).toMatch(new RegExp(`href="[^"]*decision-log/#${id}"`));
    expect(home.html.includes(`/docs/${slug}/`), 'home links ' + slug).toBe(true);
    expect(hub.html.includes(`/docs/${slug}/`), 'hub links ' + slug).toBe(true);
  }
  // The header links come from src/lib/site.ts (rendered by Nav.svelte; tests/pages.test.ts checks the built HTML).
  expect(PRIMARY_NAV.map((n) => n.slug)).toContain('essays');
});

test('Narrative pages list the decisions behind them', () => {
  for (const slug of ['findings', 'evidence', 'route-lab', 'detector', 'forecasting-evidence', 'data-status', 'architecture', 'essays', ...ESSAYS]) {
    const page = getPage(slug)!;
    expect(page.decisions.length, slug).toBeGreaterThanOrEqual(1);
    expect(page.html, slug).toMatch(/Decisions behind this page/);
  }
});

test('Every figure file is a standalone, labelled SVG with no external requests and a bundled font', () => {
  for (const name of readdirSync(resolve(site, 'src/diagrams')).filter((f) => f.endsWith('.svg')).map((f) => f.replace('.svg', ''))) {
    const svg = read(`src/diagrams/${name}.svg`);
    expect(svg, name).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 \d+ \d+"/);
    expect(svg, name + ' needs a real text alternative').toMatch(/role="img" aria-label="[^"]{40,}"/);
    expect(svg, name).not.toMatch(/xlink:href|<image|@import|<script|url\(http|href="http/);
    for (const [, family] of svg.matchAll(/font-family="([^"]+)"/g)) expect(family, name).toMatch(/^'Patrick Hand'/);
  }
  for (const name of NEW_FIGURES) {
    expect(existsSync(resolve(site, `src/diagrams/${name}.svg`)), name).toBe(true);
    expect(read(`src/diagrams/${name}.svg`), name + ' has the hand-drawn wobble').toMatch(/feDisplacementMap/);
  }
  // Every new figure is used by at least one page, and the font that draws them is bundled.
  const text = getPages().map((p) => p.body).join('\n');
  for (const name of NEW_FIGURES) expect(text.includes(`::figure ${name} |`), name + ' is used').toBe(true);
  expect(existsSync(resolve(site, 'static/fonts/patrick-hand-latin-400-normal.woff2'))).toBe(true);
  expect(read('static/fonts/LICENSES.md')).toMatch(/Patrick Hand[^\n]*OFL-1\.1/);
});

test('Figures never carry a claim without its status: the schematic and proposed ones say so', () => {
  expect(read('src/diagrams/detector-schematic.svg')).toMatch(/schematic, not data/);
  const stack = read('src/diagrams/layered-stack.svg');
  expect((stack.match(/>proposed, not built</g) || []).length).toBe(3);
  expect((stack.match(/>proposed</g) || []).length).toBe(2);
  expect((stack.match(/>built</g) || []).length).toBe(1);
});

test('The temperature bars are drawn from the same numbers as the table', () => {
  const script = read('scripts/make-diagrams.mjs');
  const drawn = [...script.matchAll(/\['(\d+ s)', (-?[\d.]+)\]/g)].map((m) => [m[1], Number(m[2])] as const);
  expect(drawn).toEqual([['5 s', 5.22], ['10 s', 2.76], ['30 s', 0.18], ['60 s', -0.05], ['120 s', 0.06], ['300 s', 0.16]]);
  for (const slug of ['why-the-first-number-was-too-good', 'findings']) {
    const body = getPage(slug)!.body;
    for (const [, v] of drawn) expect(body.includes(v.toFixed(2).replace(/^(\d)/, '$1')), `${slug} lacks ${v}`).toBe(true);
  }
  const note = read('../research/2026-12-20/22-logit-sensitivity.md');
  for (const needle of ['+5.22', '+2.76', '+0.18', '-0.05', '+0.06', '+0.16', '40/40 at theta 5 and 10', '35/40 at 30', '15/40 at 60', '24/40 at 120', '32/40 at 300']) expect(note.includes(needle), 'note 22 lacks ' + needle).toBe(true);
});

test('The Bengaluru record and the day-part bars are the committed data-status record', () => {
  const data = JSON.parse(read('content/data/data-status.json'));
  const city = data.cities.find((c: {city: string}) => c.city === 'bengaluru');
  expect(city.pairs_by_day_part).toEqual([0, 4, 3, 3, 6]);
  expect(read('scripts/make-diagrams.mjs')).toMatch(/BLR = \[0, 4, 3, 3, 6\]/);
  const body = getPage('how-we-collect-city-data')!.body;
  const block = body.match(/:::annotated Bengaluru[^\n]*\n([\s\S]*?)\n:::/)![1];
  const json = JSON.parse(block.split('\n').map((l) => l.replace(/ ;; .*$/, '')).join('\n').replace(/,(\s*[}\]])/g, '$1'));
  expect(json).toEqual(city);
  expect(data.generated_at).toBe('2026-12-21T14:40+05:30');
  expect(body.includes('14:40 IST') && body.includes('16 to 20') && body.includes('72')).toBe(true);
  expect(read('src/diagrams/day-parts.svg')).toMatch(/14:40 IST/);
});

test('The code in the essays is the code in the repository', () => {
  const split = read('../controllers/splitting.py');
  const fn = split.match(/^def assign_riders\([\s\S]*?(?=^def herding_index)/m)![0].trimEnd() + '\n';
  const essay = getPage('why-not-one-model')!.body;
  const fenced = essay.match(/```python\n([\s\S]*?)```/)![1];
  expect(fenced).toBe(fn);
  const patterns = read('../controllers/patterns.py');
  const block = getPage('catching-the-sudden-dodge')!.body.match(/:::annotated The detector's core step[^\n]*\n([\s\S]*?)\n:::/)![1];
  for (const line of block.split('\n')) {
    const code = line.replace(/ ;; .*$/, '');
    if (code.trim()) expect(patterns.includes(code.trim()), 'not in controllers/patterns.py: ' + code).toBe(true);
  }
  expect(patterns).toMatch(/threshold: float = 8\.0/);
  expect(patterns).toMatch(/drop: float = 0\.6/);
  expect(patterns).toMatch(/warmup: int = 20/);
});

test('Figures quoted in the essays match the notes that report them', () => {
  const n21 = read('../research/2026-12-20/21-herding-providers.md');
  for (const v of ['+1.44', '+45.01', '+201.78', '+0.66', '+0.71', '+0.19', '+11% claimed']) expect(n21.includes(v), 'note 21 lacks ' + v).toBe(true);
  const essay = getPage('why-not-one-model')!.body;
  for (const v of ['+1.44%', '+45.01%', '+201.78%', '+0.66%', '+0.71%', '+0.19%', '0.986', '0.11', '0.004', '5% and 41%']) expect(essay.includes(v), 'essay lacks ' + v).toBe(true);
  const n11 = read('../research/2026-12-20/11-detector-comparison.md');
  for (const v of ['13.9', '10.6', '20.7', '1,931', '3,784']) expect(n11.includes(v), 'note 11 lacks ' + v).toBe(true);
  const detector = getPage('catching-the-sudden-dodge')!.body;
  for (const v of ['34.5%', '75.5%', '13.9', '10.6', '20.7', '1,931', '3,784', '100%']) expect(detector.includes(v), 'detector essay lacks ' + v).toBe(true);
  const data = getPage('how-we-collect-city-data')!.body;
  for (const v of ['16 to 20', '72', '36 minutes', '1,216', '2,000', '60 to 80']) expect(data.includes(v), 'collection essay lacks ' + v).toBe(true);
  const first = getPage('why-the-first-number-was-too-good')!.body;
  for (const v of ['9.09%', '0.18%', '35 of 40', '6,302', '6,267', '6.96%', '8.55%']) expect(first.includes(v), 'first-number essay lacks ' + v).toBe(true);
});

test('The replay window shown in the first essay is the replay window, and the seed-7 totals are the replay totals', () => {
  const body = getPage('why-not-one-model')!.body;
  for (const v of ['"elapsed_s": 390', '"incident_s": 90', '"share": 0.0', '"reference": 0.41', '"B": 24, "D": 12', '"A": 8, "B": 13, "C": 3, "D": 7, "E": 5', '"A": 3, "B": 21, "C": 0, "D": 7, "E": 5', '214.4', '192.5', '204.9', '6,918', '6,263', '6,258']) {
    expect(body.includes(v), 'essay lacks ' + v).toBe(true);
  }
  // tests/test_site_numbers.py re-runs the replay and checks the same values.
  expect(read('../tests/test_site_numbers.py')).toMatch(/def test_replay_window_shown_in_the_essay/);
});

test('Every image on every page has real alt text, and no page names the owner or a local path', () => {
  for (const page of [getHome(), ...getPages()]) {
    for (const [, alt] of page.html.matchAll(/<img [^>]*alt="([^"]*)"/g)) expect(alt.length, page.slug + ' alt text too short').toBeGreaterThanOrEqual(20);
    expect((page.html.match(/<img /g) || []).length, page.slug).toBe((page.html.match(/<img [^>]*alt="/g) || []).length);
    expect(page.html + page.tldr, page.slug).not.toMatch(/\/run\/media|\/home\/|akrist|nito-zenin-collector|@gmail/i);
  }
});
