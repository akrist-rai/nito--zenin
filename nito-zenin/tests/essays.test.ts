// Tests for the narrative blocks (directives), the technical pages that replaced the essays, and the figures they quote.
// Everything here checks files and strings, so it carries over to any renderer that reads the same content.
import {expect, test} from 'bun:test';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {getHome, getPage, getPages, checkEssay, MOVED, SLUGS} from '../src/lib/content';
import {render, type RenderOptions} from '../src/lib/markdown';
import {read, site, withOutside} from './helpers';

// The diagrams the technical pages draw from scripts/make-diagrams.mjs; each must be used by a page.
const NEW_FIGURES = ['program-map', 'request-lifecycle', 'allocator-steps', 'detector-cusum', 'st-mamba', 'data-pipeline', 'assignment-tree', 'ladder-design', 'collectors', 'snapshot-schema', 'serving', 'herd-vs-spread', 'layered-stack', 'collection-pipeline', 'bottleneck'];
const WALKTHROUGHS: Record<string, string> = {'program-map': 'program-map', 'request-lifecycle': 'request-lifecycle', allocator: 'allocator-steps', detector: 'detector-cusum', 'model-ladder': 'st-mamba', 'how-we-collect-city-data': 'data-pipeline'};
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

test('The merged pages are gone, every old address points to a page that exists, and the walkthroughs are where the program is explained', () => {
  for (const [old, target] of Object.entries(MOVED)) {
    expect(SLUGS.includes(old), old + ' is both a page and a moved address').toBe(false);
    expect(SLUGS.includes(target), old + ' points to ' + target).toBe(true);
    expect(existsSync(resolve(site, `content/${old}.md`)), old + '.md should be deleted').toBe(false);
  }
  for (const [slug, name] of Object.entries(WALKTHROUGHS)) {
    expect(getPage(slug)!.html, slug + ' has a walkthrough').toMatch(/<figure class="walk"[\s\S]*?data-step="1"/);
    expect(getPage(slug)!.body.includes(`:::walkthrough ${name} |`), slug + ' walks through ' + name).toBe(true);
  }
  // The moved-address page is a Svelte route that writes the meta refresh (tests/pages.test.ts checks the built HTML).
  expect(read('src/routes/(guide)/docs/[slug]/+page.svelte')).toMatch(/http-equiv="refresh"/);
  expect(read('src/lib/site.ts')).toMatch(/slug: 'why-we-built-it'/);
});

test('Narrative pages list the decisions behind them', () => {
  for (const slug of SLUGS.filter((s) => !['decision-log', 'glossary', 'privacy'].includes(s))) {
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
    // Hand-drawn labels use Patrick Hand; code labels in the technical diagrams use the bundled Roboto Mono.
    for (const [, family] of svg.matchAll(/font-family="([^"]+)"/g)) expect(family, name).toMatch(/^'(Patrick Hand|Roboto Mono)'/);
  }
  for (const name of NEW_FIGURES) {
    expect(existsSync(resolve(site, `src/diagrams/${name}.svg`)), name).toBe(true);
    expect(read(`src/diagrams/${name}.svg`), name + ' has the hand-drawn wobble').toMatch(/feDisplacementMap/);
  }
  // Every new figure is used by at least one page, and the font that draws them is bundled.
  const text = getPages().map((p) => p.body).join('\n');
  for (const name of NEW_FIGURES) expect(text.includes(`::figure ${name} |`) || text.includes(`:::walkthrough ${name} |`), name + ' is used').toBe(true);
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
  for (const slug of ['scoreboard', 'route-lab']) {
    const body = getPage(slug)!.body;
    for (const [, v] of drawn) expect(body.includes(v.toFixed(2).replace(/^(\d)/, '$1')), `${slug} lacks ${v}`).toBe(true);
  }
  withOutside('research/2026-12-20/22-logit-sensitivity.md', (note) => {
    for (const needle of ['+5.22', '+2.76', '+0.18', '-0.05', '+0.06', '+0.16', '40/40 at theta 5 and 10', '35/40 at 30', '15/40 at 60', '24/40 at 120', '32/40 at 300']) expect(note.includes(needle), 'note 22 lacks ' + needle).toBe(true);
  });
});

test('The Bengaluru record on the collection page is the committed data-status record', () => {
  const data = JSON.parse(read('content/data/data-status.json'));
  const city = data.cities.find((c: {city: string}) => c.city === 'bengaluru');
  const body = getPage('how-we-collect-city-data')!.body;
  const block = body.match(/:::annotated Bengaluru[^\n]*\n([\s\S]*?)\n:::/)![1];
  const json = JSON.parse(block.split('\n').map((l) => l.replace(/ ;; .*$/, '')).join('\n').replace(/,(\s*[}\]])/g, '$1'));
  expect(json).toEqual(city);
  expect(body.includes(data.generated_at.slice(11, 16) + ' IST'), 'the page names the time of the committed record').toBe(true); // refreshed by india.status_snapshot
  const pairs = data.cities.map((c: {usable_pairs: number}) => c.usable_pairs);
  expect(body.includes(`${Math.min(...pairs)} to ${Math.max(...pairs)}`) && body.includes('72')).toBe(true);
  expect(getPage('how-we-collect-city-data')!.dateLabel).toBe('Data as of');
});

test('The code on the allocator and detector pages is the code in the repository', () => {
  const pages = {allocator: getPage('allocator')!.body, detector: getPage('detector')!.body};
  const fenced = [...pages.allocator.matchAll(/```python\n([\s\S]*?)```/g)].map((m) => m[1]);
  withOutside('controllers/splitting.py', (split) => {
    const fn = split.match(/^def assign_riders\([\s\S]*?(?=^def herding_index)/m)![0].trimEnd() + '\n';
    expect(fenced.includes(fn), 'assign_riders on the allocator page differs from controllers/splitting.py').toBe(true);
  });
  withOutside('controllers/coordination.py', (coord) => {
    for (const needle of ['limit = min(v[2] for v in scores.values()) * (1 + detour)', 'return (trips + 1) * self.time(added + 1) - trips * self.time(added)', 'self.seconds * (1 + 0.35 * (load / self.capacity) ** 2)']) expect(coord.includes(needle), needle).toBe(true);
  });
  withOutside('controllers/patterns.py', (patterns) => {
    const block = pages.detector.match(/:::annotated The detector's core step[^\n]*\n([\s\S]*?)\n:::/)![1];
    for (const line of block.split('\n')) {
      const code = line.replace(/ ;; .*$/, '');
      if (code.trim()) expect(patterns.includes(code.trim()), 'not in controllers/patterns.py: ' + code).toBe(true);
    }
    expect(patterns).toMatch(/threshold: float = 8\.0/);
    expect(patterns).toMatch(/drop: float = 0\.6/);
    expect(patterns).toMatch(/warmup: int = 20/);
  });
});

test('Figures quoted on the technical pages match the notes and the generated worked examples', () => {
  withOutside('research/2026-12-20/21-herding-providers.md', (n21) => {
    for (const v of ['+1.44', '+45.01', '+201.78', '+0.66', '+0.71', '+0.19']) expect(n21.includes(v), 'note 21 lacks ' + v).toBe(true);
  });
  expect(getPage('herding')!.body.includes('201.78%')).toBe(true);
  withOutside('research/2026-12-20/11-detector-comparison.md', (n11) => {
    for (const v of ['13.9', '10.6', '20.7', '1,931', '3,784']) expect(n11.includes(v), 'note 11 lacks ' + v).toBe(true);
  });
  const detector = getPage('detector')!.body;
  for (const v of ['34.5%', '75.5%', '13.9', '10.6', '20.7', '1,931', '3,784']) expect(detector.includes(v), 'detector page lacks ' + v).toBe(true);
  const wx = JSON.parse(read('content/data/technical/worked-examples.json'));
  const alloc = getPage('allocator')!.body;
  for (const v of [wx.link.fast_marginal_at_0, wx.link.fast_marginal_at_29, wx.split.floored.fast, wx.split.damped.fast, wx.herding.argmax.toFixed(1), wx.herding.sampled]) expect(alloc.includes(String(v).replace(/^(\d)(\d{3})\./, '$1,$2.')) || alloc.includes(String(v)), 'allocator page lacks ' + v).toBe(true);
  for (const v of ['0.986', '0.11', '0.004']) expect(alloc.includes(v), 'allocator page lacks ' + v).toBe(true);
  for (const v of wx.cusum.score_path) expect(detector.includes(String(v)), 'detector page lacks ' + v).toBe(true);
  const data = getPage('how-we-collect-city-data')!.body;
  for (const v of ['72', '36 minutes', '1,216', '2,000', '60 to 80']) expect(data.includes(v), 'collection page lacks ' + v).toBe(true);
  const score = getPage('scoreboard')!.body;
  for (const v of ['9.09%', '0.18%', '35 of 40', '6,302', '6,267', '6.96%', '8.55%']) expect(score.includes(v), 'scoreboard lacks ' + v).toBe(true);
});

test('The seed-7 totals on the Route lab are the replay totals the API returns', () => {
  const body = getPage('route-lab')!.body;
  const api = JSON.parse(read('content/data/technical/api-examples.json')).replay.response.policies;
  for (const k of ['fastest', 'logit', 'coordinated']) expect(body.includes(Math.round(api[k].minutes).toLocaleString('en')), k).toBe(true);
  // tests/test_site_numbers.py re-runs the replay and checks the same values.
  withOutside('tests/test_site_numbers.py', (t) => expect(t).toMatch(/def test_replay_window_shown_in_the_essay/));
});

test('Every image on every page has real alt text, and no page names the owner or a local path', () => {
  for (const page of [getHome(), ...getPages()]) {
    for (const [, alt] of page.html.matchAll(/<img [^>]*alt="([^"]*)"/g)) expect(alt.length, page.slug + ' alt text too short').toBeGreaterThanOrEqual(20);
    expect((page.html.match(/<img /g) || []).length, page.slug).toBe((page.html.match(/<img [^>]*alt="/g) || []).length);
    expect(page.html + page.tldr, page.slug).not.toMatch(/\/run\/media|\/home\/|akrist|nito-zenin-collector|@gmail/i);
  }
});
