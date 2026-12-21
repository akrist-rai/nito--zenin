// Tests for the narrative blocks (directives), the technical pages that replaced the essays, and the figures they quote.
// Everything here checks files and strings, so it carries over to any renderer that reads the same content.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {getHome, getPage, getPages, checkEssay, MOVED, SLUGS} from '../src/lib/content.ts';
import {render} from '../src/lib/markdown.ts';

// The diagrams the technical pages draw from scripts/make-diagrams.mjs; each must be used by a page.
const NEW_FIGURES = ['program-map', 'request-lifecycle', 'allocator-steps', 'detector-cusum', 'st-mamba', 'data-pipeline', 'assignment-tree', 'ladder-design', 'collectors', 'snapshot-schema', 'serving', 'herd-vs-spread', 'layered-stack', 'collection-pipeline', 'bottleneck'];
const WALKTHROUGHS = {'program-map': 'program-map', 'request-lifecycle': 'request-lifecycle', allocator: 'allocator-steps', detector: 'detector-cusum', 'model-ladder': 'st-mamba', 'how-we-collect-city-data': 'data-pipeline'};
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

test('The merged pages are gone, every old address points to a page that exists, and the walkthroughs are where the program is explained', () => {
  for (const [old, target] of Object.entries(MOVED)) {
    assert.ok(!SLUGS.includes(old), old + ' is both a page and a moved address');
    assert.ok(SLUGS.includes(target), old + ' points to ' + target);
    assert.ok(!existsSync(new URL(`../content/${old}.md`, import.meta.url)), old + '.md should be deleted');
  }
  for (const [slug, name] of Object.entries(WALKTHROUGHS)) {
    const html = getPage(slug).html;
    assert.match(html, new RegExp(`<figure class="walk"[\\s\\S]*?data-step="1"`), slug + ' has a walkthrough');
    assert.ok(getPage(slug).body.includes(`:::walkthrough ${name} |`), slug + ' walks through ' + name);
  }
  assert.match(read('src/app/docs/[slug]/page.tsx'), /httpEquiv="refresh"/);
  assert.match(read('src/components/Shell.tsx'), /\/docs\/why-we-built-it/);
});

test('Narrative pages list the decisions behind them', () => {
  for (const slug of SLUGS.filter((s) => !['decision-log', 'glossary', 'privacy'].includes(s))) {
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
  for (const name of NEW_FIGURES) assert.ok(text.includes(`::figure ${name} |`) || text.includes(`:::walkthrough ${name} |`), name + ' is used');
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
  for (const slug of ['scoreboard', 'route-lab']) {
    const body = getPage(slug).body;
    for (const [, v] of drawn) assert.ok(body.includes((v < 0 ? '' : '') + v.toFixed(2).replace(/^(\d)/, '$1')), `${slug} lacks ${v}`);
  }
  const note = read('../research/2026-12-20/22-logit-sensitivity.md');
  for (const needle of ['+5.22', '+2.76', '+0.18', '-0.05', '+0.06', '+0.16', '40/40 at theta 5 and 10', '35/40 at 30', '15/40 at 60', '24/40 at 120', '32/40 at 300']) assert.ok(note.includes(needle), 'note 22 lacks ' + needle);
});

test('The Bengaluru record on the collection page is the committed data-status record', () => {
  const data = JSON.parse(read('content/data/data-status.json'));
  const city = data.cities.find((c) => c.city === 'bengaluru');
  const body = getPage('how-we-collect-city-data').body;
  const block = body.match(/:::annotated Bengaluru[^\n]*\n([\s\S]*?)\n:::/)[1];
  const json = JSON.parse(block.split('\n').map((l) => l.replace(/ ;; .*$/, '')).join('\n').replace(/,(\s*[}\]])/g, '$1'));
  assert.deepEqual(json, city);
  assert.ok(body.includes(data.generated_at.slice(11, 16) + ' IST'), 'the page names the time of the committed record'); // refreshed by india.status_snapshot
  const pairs = data.cities.map((c) => c.usable_pairs);
  assert.ok(body.includes(`${Math.min(...pairs)} to ${Math.max(...pairs)}`) && body.includes('72'));
  assert.ok(getPage('how-we-collect-city-data').dateLabel === 'Data as of');
});

test('The code on the allocator and detector pages is the code in the repository', () => {
  const split = read('../controllers/splitting.py');
  const fn = split.match(/^def assign_riders\([\s\S]*?(?=^def herding_index)/m)[0].trimEnd() + '\n';
  const fenced = [...getPage('allocator').body.matchAll(/```python\n([\s\S]*?)```/g)].map((m) => m[1]);
  assert.ok(fenced.includes(fn), 'assign_riders on the allocator page differs from controllers/splitting.py');
  const coord = read('../controllers/coordination.py');
  for (const needle of ['limit = min(v[2] for v in scores.values()) * (1 + detour)', 'return (trips + 1) * self.time(added + 1) - trips * self.time(added)', 'self.seconds * (1 + 0.35 * (load / self.capacity) ** 2)']) assert.ok(coord.includes(needle), needle);
  const patterns = read('../controllers/patterns.py');
  const block = getPage('detector').body.match(/:::annotated The detector's core step[^\n]*\n([\s\S]*?)\n:::/)[1];
  for (const line of block.split('\n')) {
    const code = line.replace(/ ;; .*$/, '');
    if (code.trim()) assert.ok(patterns.includes(code.trim()), 'not in controllers/patterns.py: ' + code);
  }
  assert.match(patterns, /threshold: float = 8\.0/);
  assert.match(patterns, /drop: float = 0\.6/);
  assert.match(patterns, /warmup: int = 20/);
});

test('Figures quoted on the technical pages match the notes and the generated worked examples', () => {
  const n21 = read('../research/2026-12-20/21-herding-providers.md');
  for (const v of ['+1.44', '+45.01', '+201.78', '+0.66', '+0.71', '+0.19']) assert.ok(n21.includes(v), 'note 21 lacks ' + v);
  assert.ok(getPage('herding').body.includes('201.78%'));
  const n11 = read('../research/2026-12-20/11-detector-comparison.md');
  for (const v of ['13.9', '10.6', '20.7', '1,931', '3,784']) assert.ok(n11.includes(v), 'note 11 lacks ' + v);
  const detector = getPage('detector').body;
  for (const v of ['34.5%', '75.5%', '13.9', '10.6', '20.7', '1,931', '3,784']) assert.ok(detector.includes(v), 'detector page lacks ' + v);
  const wx = JSON.parse(read('content/data/technical/worked-examples.json'));
  const alloc = getPage('allocator').body;
  for (const v of [wx.link.fast_marginal_at_0, wx.link.fast_marginal_at_29, wx.split.floored.fast, wx.split.damped.fast, wx.herding.argmax.toFixed(1), wx.herding.sampled]) assert.ok(alloc.includes(String(v).replace(/^(\d)(\d{3})\./, '$1,$2.')) || alloc.includes(String(v)), 'allocator page lacks ' + v);
  for (const v of ['0.986', '0.11', '0.004']) assert.ok(alloc.includes(v), 'allocator page lacks ' + v);
  for (const v of wx.cusum.score_path) assert.ok(detector.includes(String(v)), 'detector page lacks ' + v);
  const data = getPage('how-we-collect-city-data').body;
  for (const v of ['72', '36 minutes', '1,216', '2,000', '60 to 80']) assert.ok(data.includes(v), 'collection page lacks ' + v);
  const score = getPage('scoreboard').body;
  for (const v of ['9.09%', '0.18%', '35 of 40', '6,302', '6,267', '6.96%', '8.55%']) assert.ok(score.includes(v), 'scoreboard lacks ' + v);
});

test('The seed-7 totals on the Route lab are the replay totals the API returns', () => {
  const body = getPage('route-lab').body;
  const api = JSON.parse(read('content/data/technical/api-examples.json')).replay.response.policies;
  for (const k of ['fastest', 'logit', 'coordinated']) assert.ok(body.includes(Math.round(api[k].minutes).toLocaleString('en')), k);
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
