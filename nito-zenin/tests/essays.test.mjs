// Tests for the essay blocks (directives), the essay pages and the figures they quote.
// Everything here checks files and strings, so it carries over to any renderer that reads the same content.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {getHome, getPage, getPages, checkEssay} from '../src/lib/content.ts';
import {render} from '../src/lib/markdown.ts';

const ESSAYS = ['why-not-one-model', 'why-the-first-number-was-too-good', 'catching-the-sudden-dodge', 'how-we-collect-city-data'];
const NEW_FIGURES = ['herd-vs-spread', 'share-strip', 'detector-schematic', 'layered-stack', 'baseline-bars', 'collection-pipeline', 'day-parts'];
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const diagram = (name, caption) => {
  const svg = read('src/diagrams/' + name + '.svg').trim();
  return `<figure class="diagram">${svg}${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
};
const options = {href: (u) => u, diagram};

test('::tldr, ::callout, ::figure and ::annotated render and refuse bad input', () => {
  assert.match(render('::tldr The short version.', options), /<p class="tldr"><strong>tl;dr:<\/strong> The short version\.<\/p>/);
  assert.throws(() => render('::tldr', options), /needs text/);
  for (const tone of ['note', 'warning', 'pointer', 'claim']) {
    const html = render(`:::callout ${tone}\nBody text.\n:::`, options);
    assert.match(html, new RegExp(`<div class="callout callout-${tone}" role="note"><p class="callout-title">`));
  }
  assert.match(render(':::callout claim\nx\n:::', options), /What we are not claiming/);
  assert.match(render(':::callout note | My title\n- one\n- two\n:::', options), /My title<\/p><ul><li>one<\/li><li>two<\/li><\/ul>/);
  assert.throws(() => render(':::callout loud\nx\n:::', options), /Unknown callout tone/);
  assert.throws(() => render(':::callout note\nx', options), /closing/);
  assert.throws(() => render(':::callout\nx\n:::', options), /needs a tone/);

  const fig = render('::figure share-strip | Ten riders become ten routes in a strip. | A caption', options);
  assert.match(fig, /aria-label="Ten riders become ten routes in a strip\."/);
  assert.match(fig, /<figcaption>A caption<\/figcaption>/);
  assert.throws(() => render('::figure share-strip | short', options), /real alt text/);
  assert.throws(() => render('::figure share-strip', options), /needs a source, alt text/);
  assert.match(render('::figure /figures/a.png | A long enough alt text for a plot', options), /<img src="\/figures\/a.png" alt="A long enough alt text for a plot"/);

  const ann = render(':::annotated A title | json\n{\n  "a": 1, ;; one\n  "b": "x"\n}\n:::', options);
  assert.match(ann, /<figure class="annotated"><figcaption class="acap">A title<\/figcaption><pre tabindex="0" role="region"/);
  assert.match(ann, /<span class="anote"> \(one\)<\/span>/);
  assert.match(ann, /<span class="tk-n">1<\/span>/);
  assert.throws(() => render(':::annotated A title | json\n{}\n:::', options), /at least one/);
  assert.throws(() => render(':::annotated\nx ;; y\n:::', options), /needs a title/);
});

test('Code blocks and annotated blocks can be reached from the keyboard', () => {
  assert.match(render('```python\nx = 1\n```', options), /<pre tabindex="0" role="region" aria-label="Code example">/);
});

test('The essay checklist fails the build when a piece is missing', () => {
  const meta = {tldr: 'x', written: '2026-12-21', status: 'simulated'};
  const body = '::figure herd-vs-spread | A long alt text for the figure | cap\n\n:::callout claim\nx\n:::';
  assert.doesNotThrow(() => checkEssay('e', body, meta, ['D01']));
  assert.throws(() => checkEssay('e', body, {...meta, tldr: undefined}, ['D01']), /::tldr/);
  assert.throws(() => checkEssay('e', body, {...meta, written: undefined}, ['D01']), /written/);
  assert.throws(() => checkEssay('e', body, {...meta, status: undefined}, ['D01']), /status/);
  assert.throws(() => checkEssay('e', body, meta, []), /decisions/);
  assert.throws(() => checkEssay('e', ':::callout claim\nx\n:::', meta, ['D01']), /::figure/);
  assert.throws(() => checkEssay('e', '::figure a | A long alt text here | c', meta, ['D01']), /not claiming/);
  assert.throws(() => checkEssay('e', body + '\n\n## Later\n\ntext', meta, ['D01']), /last section/);
});

test('The four essays exist, follow the pattern and are linked from home, the hub and the navigation', () => {
  const home = getHome();
  const hub = getPage('essays');
  assert.equal(hub.group, 'Essays');
  for (const slug of ESSAYS) {
    const page = getPage(slug);
    assert.equal(page.kind, 'essay', slug);
    assert.equal(page.group, 'Essays', slug);
    assert.ok(page.tldr.length > 80, slug + ' has a tl;dr');
    assert.match(page.meta, /^Written 2026-12-21 · Status: .+ · Evidence: <a /, slug);
    assert.ok((page.html.match(/<figure class="diagram">/g) || []).length >= 1, slug + ' has a drawn figure');
    assert.ok(!page.html.includes('<img'), slug + ' uses drawn SVG figures only');
    const claim = page.html.lastIndexOf('callout-claim');
    const behind = page.html.indexOf('Decisions behind this page');
    assert.ok(claim > 0 && behind > claim, slug + ' ends with the not-claiming callout, then the decisions');
    for (const id of page.decisions) assert.match(page.html.slice(behind), new RegExp(`href="[^"]*decision-log/#${id}"`), slug + ' ' + id);
    assert.ok(home.html.includes(`/docs/${slug}/`), 'home links ' + slug);
    assert.ok(hub.html.includes(`/docs/${slug}/`), 'hub links ' + slug);
  }
  assert.match(readFileSync(new URL('../src/components/Shell.tsx', import.meta.url), 'utf8'), /\/docs\/essays/);
});

test('Narrative pages list the decisions behind them', () => {
  for (const slug of ['findings', 'evidence', 'route-lab', 'detector', 'forecasting-evidence', 'data-status', 'architecture', 'essays', ...ESSAYS]) {
    const page = getPage(slug);
    assert.ok(page.decisions.length >= 1, slug);
    assert.match(page.html, /Decisions behind this page/, slug);
  }
});

test('Every figure file is a standalone, labelled SVG with no external requests and a bundled font', () => {
  for (const name of readdirSync(new URL('../src/diagrams/', import.meta.url)).filter((f) => f.endsWith('.svg')).map((f) => f.replace('.svg', ''))) {
    const svg = read(`src/diagrams/${name}.svg`);
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 \d+ \d+"/, name);
    assert.match(svg, /role="img" aria-label="[^"]{40,}"/, name + ' needs a real text alternative');
    assert.doesNotMatch(svg, /xlink:href|<image|@import|<script|url\(http|href="http/, name);
    // Hand-drawn labels use Patrick Hand; code labels in the technical diagrams use the bundled Roboto Mono.
    for (const [, family] of svg.matchAll(/font-family="([^"]+)"/g)) assert.match(family, /^'(Patrick Hand|Roboto Mono)'/, name);
  }
  for (const name of NEW_FIGURES) {
    assert.ok(existsSync(new URL(`../src/diagrams/${name}.svg`, import.meta.url)), name);
    assert.match(read(`src/diagrams/${name}.svg`), /feDisplacementMap/, name + ' has the hand-drawn wobble');
  }
  // Every new figure is used by at least one page, and the font that draws them is bundled.
  const text = getPages().map((p) => p.body).join('\n');
  for (const name of NEW_FIGURES) assert.ok(text.includes(`::figure ${name} |`), name + ' is used');
  assert.ok(existsSync(new URL('../src/app/fonts/patrick-hand-latin-400-normal.woff2', import.meta.url)));
  assert.match(read('src/app/fonts/LICENSES.md'), /Patrick Hand[^\n]*OFL-1\.1/);
});

test('Figures never carry a claim without its status: the schematic and proposed ones say so', () => {
  assert.match(read('src/diagrams/detector-schematic.svg'), /schematic, not data/);
  const stack = read('src/diagrams/layered-stack.svg');
  assert.equal((stack.match(/>proposed, not built</g) || []).length, 3);
  assert.equal((stack.match(/>proposed</g) || []).length, 2);
  assert.equal((stack.match(/>built</g) || []).length, 1);
});

test('The temperature bars are drawn from the same numbers as the table', () => {
  const script = read('scripts/make-diagrams.mjs');
  const drawn = [...script.matchAll(/\['(\d+ s)', (-?[\d.]+)\]/g)].map((m) => [m[1], Number(m[2])]);
  assert.deepEqual(drawn, [['5 s', 5.22], ['10 s', 2.76], ['30 s', 0.18], ['60 s', -0.05], ['120 s', 0.06], ['300 s', 0.16]]);
  for (const slug of ['why-the-first-number-was-too-good', 'findings']) {
    const body = getPage(slug).body;
    for (const [, v] of drawn) assert.ok(body.includes((v < 0 ? '' : '') + v.toFixed(2).replace(/^(\d)/, '$1')), `${slug} lacks ${v}`);
  }
  const note = read('../research/2026-12-20/22-logit-sensitivity.md');
  for (const needle of ['+5.22', '+2.76', '+0.18', '-0.05', '+0.06', '+0.16', '40/40 at theta 5 and 10', '35/40 at 30', '15/40 at 60', '24/40 at 120', '32/40 at 300']) assert.ok(note.includes(needle), 'note 22 lacks ' + needle);
});

test('The Bengaluru record and the day-part bars are the committed data-status record', () => {
  const data = JSON.parse(read('content/data/data-status.json'));
  const city = data.cities.find((c) => c.city === 'bengaluru');
  assert.deepEqual(city.pairs_by_day_part, [0, 4, 3, 3, 6]);
  assert.match(read('scripts/make-diagrams.mjs'), /BLR = \[0, 4, 3, 3, 6\]/);
  const body = getPage('how-we-collect-city-data').body;
  const block = body.match(/:::annotated Bengaluru[^\n]*\n([\s\S]*?)\n:::/)[1];
  const json = JSON.parse(block.split('\n').map((l) => l.replace(/ ;; .*$/, '')).join('\n').replace(/,(\s*[}\]])/g, '$1'));
  assert.deepEqual(json, city);
  assert.equal(data.generated_at, '2026-12-21T14:40+05:30');
  assert.ok(body.includes('14:40 IST') && body.includes('16 to 20') && body.includes('72'));
  assert.match(read('src/diagrams/day-parts.svg'), /14:40 IST/);
});

test('The code in the essays is the code in the repository', () => {
  const split = read('../controllers/splitting.py');
  const fn = split.match(/^def assign_riders\([\s\S]*?(?=^def herding_index)/m)[0].trimEnd() + '\n';
  const essay = getPage('why-not-one-model').body;
  const fenced = essay.match(/```python\n([\s\S]*?)```/)[1];
  assert.equal(fenced, fn);
  const patterns = read('../controllers/patterns.py');
  const block = getPage('catching-the-sudden-dodge').body.match(/:::annotated The detector's core step[^\n]*\n([\s\S]*?)\n:::/)[1];
  for (const line of block.split('\n')) {
    const code = line.replace(/ ;; .*$/, '');
    if (code.trim()) assert.ok(patterns.includes(code.trim()), 'not in controllers/patterns.py: ' + code);
  }
  assert.match(patterns, /threshold: float = 8\.0/);
  assert.match(patterns, /drop: float = 0\.6/);
  assert.match(patterns, /warmup: int = 20/);
});

test('Figures quoted in the essays match the notes that report them', () => {
  const n21 = read('../research/2026-12-20/21-herding-providers.md');
  for (const v of ['+1.44', '+45.01', '+201.78', '+0.66', '+0.71', '+0.19', '+11% claimed']) assert.ok(n21.includes(v), 'note 21 lacks ' + v);
  const essay = getPage('why-not-one-model').body;
  for (const v of ['+1.44%', '+45.01%', '+201.78%', '+0.66%', '+0.71%', '+0.19%', '0.986', '0.11', '0.004', '5% and 41%']) assert.ok(essay.includes(v), 'essay lacks ' + v);
  const n11 = read('../research/2026-12-20/11-detector-comparison.md');
  for (const v of ['13.9', '10.6', '20.7', '1,931', '3,784']) assert.ok(n11.includes(v), 'note 11 lacks ' + v);
  const detector = getPage('catching-the-sudden-dodge').body;
  for (const v of ['34.5%', '75.5%', '13.9', '10.6', '20.7', '1,931', '3,784', '100%']) assert.ok(detector.includes(v), 'detector essay lacks ' + v);
  const data = getPage('how-we-collect-city-data').body;
  for (const v of ['16 to 20', '72', '36 minutes', '1,216', '2,000', '60 to 80']) assert.ok(data.includes(v), 'collection essay lacks ' + v);
  const first = getPage('why-the-first-number-was-too-good').body;
  for (const v of ['9.09%', '0.18%', '35 of 40', '6,302', '6,267', '6.96%', '8.55%']) assert.ok(first.includes(v), 'first-number essay lacks ' + v);
});

test('The replay window shown in the first essay is the replay window, and the seed-7 totals are the replay totals', () => {
  const body = getPage('why-not-one-model').body;
  for (const v of ['"elapsed_s": 390', '"incident_s": 90', '"share": 0.0', '"reference": 0.41', '"B": 24, "D": 12', '"A": 8, "B": 13, "C": 3, "D": 7, "E": 5', '"A": 3, "B": 21, "C": 0, "D": 7, "E": 5', '214.4', '192.5', '204.9', '6,918', '6,263', '6,258']) {
    assert.ok(body.includes(v), 'essay lacks ' + v);
  }
  // tests/test_site_numbers.py re-runs the replay and checks the same values.
  assert.match(read('../tests/test_site_numbers.py'), /def test_replay_window_shown_in_the_essay/);
});

test('Every image on every page has real alt text, and no page names the owner or a local path', () => {
  for (const page of [getHome(), ...getPages()]) {
    for (const [, alt] of page.html.matchAll(/<img [^>]*alt="([^"]*)"/g)) assert.ok(alt.length >= 20, page.slug + ' alt text too short');
    assert.equal((page.html.match(/<img /g) || []).length, (page.html.match(/<img [^>]*alt="/g) || []).length, page.slug);
    assert.doesNotMatch(page.html + page.tldr, /\/run\/media|\/home\/|akrist|nito-zenin-collector|@gmail/i, page.slug);
  }
});
