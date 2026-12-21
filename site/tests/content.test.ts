// Tests for the content pipeline's build-time rules: what renderMarkdown and loadPages return, and which mistakes
// in the content stop the build (scripts/build-content.ts and scripts/check-content.ts exit non-zero).
import {describe, expect, test} from 'bun:test';
import {existsSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {renderMarkdown, type RenderOptions} from '../src/lib/markdown';
import {loadPages, SLUGS, type Page} from '../src/lib/content';
import {parseDecisions} from '../server/decisions';
import {fixture, repo, run, site} from './helpers';

const o: RenderOptions = {href: (u) => u};
const pagesIn = (f: ReturnType<typeof fixture>) => loadPages(f.content, {decisionFile: f.decision});

describe('renderMarkdown', () => {
  test('returns html, the headings with their ids and levels, and the status tags used', () => {
    const r = renderMarkdown('## First part {#first}\n\ntext {tag:simulated}\n\n### A *sub* part\n\nmore {tag:measured} and {tag:simulated}', o);
    expect(r.html).toMatch(/<h2 id="first">First part<\/h2>/);
    expect(r.headings).toEqual([
      {id: 'first', text: 'First part', level: 2},
      {id: 'a-sub-part', text: 'A sub part', level: 3},
    ]);
    expect(r.tags.sort()).toEqual(['measured', 'simulated']);
  });
  test('an unknown status tag fails', () => {
    expect(() => renderMarkdown('x {tag:proven}', o)).toThrow(/Unknown status tag: proven/);
  });
  test('a figure without alt text fails', () => {
    const d: RenderOptions = {...o, diagram: () => '<svg></svg>'};
    expect(() => renderMarkdown('::figure share-strip', d)).toThrow(/needs a source, alt text/);
    expect(() => renderMarkdown('::figure share-strip | tiny', d)).toThrow(/real alt text/);
    expect(() => renderMarkdown('::image /a.png | | caption', o)).toThrow();
  });
});

describe('loadPages', () => {
  const pages = loadPages(resolve(site, 'content'));
  test('returns every page in reading order with the fields the Svelte routes need', () => {
    expect(pages.map((p) => p.slug)).toEqual(['index', ...SLUGS]);
    for (const p of pages) {
      expect(typeof p.title).toBe('string');
      expect(p.title.length).toBeGreaterThan(2);
      expect(p.html.length).toBeGreaterThan(100);
      expect(p.tldr, p.slug).toMatch(/\S/);
      expect(Array.isArray(p.headings)).toBe(true);
      expect(p.decisions.every((n) => Number.isInteger(n) && n > 0), p.slug).toBe(true);
      expect(p.decisions.map((n) => 'D' + String(n).padStart(2, '0')), p.slug).toEqual(p.decisionIds);
    }
    const slugs = new Set(pages.map((p) => p.slug));
    expect(slugs.size).toBe(pages.length);
  });
  test('charts are rendered to HTML at build time and listed on the page', () => {
    const scoreboard = pages.find((p) => p.slug === 'scoreboard') as Page;
    expect(scoreboard.charts.length).toBeGreaterThan(0);
    for (const name of scoreboard.charts) expect(scoreboard.html).toContain(`id="chart-${name}"`);
    expect(scoreboard.html).toMatch(/<svg class="viz"/);
    expect(pages.flatMap((p) => p.charts).length).toBeGreaterThanOrEqual(22);
  });
  test('decisions behind a page come from its frontmatter', () => {
    const findings = pages.find((p) => p.slug === 'findings') as Page;
    expect(findings.decisions.length).toBeGreaterThan(0);
    expect(findings.html).toMatch(/Decisions behind this page/);
  });
  test('the description strips {tag:} labels', () => {
    for (const p of pages) expect(p.description, p.slug).not.toMatch(/\{tag:|tag-/);
  });
});

describe('the build fails on', () => {
  test('a page without a ::tldr', () => {
    const f = fixture();
    f.edit('glossary', (t) => t.replace(/^::tldr .*\n/m, ''));
    expect(() => pagesIn(f)).toThrow(/glossary.*::tldr/);
    expect(run('check-content.ts', f.args).status).toBe(1);
  });
  test('an unknown status tag', () => {
    const f = fixture();
    f.edit('glossary', (t) => t + '\n\nA claim {tag:proven}.\n');
    expect(() => pagesIn(f)).toThrow(/Unknown status tag: proven/);
    const r = run('check-content.ts', f.args);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/Unknown status tag/);
  });
  test('a figure without alt text', () => {
    const f = fixture();
    f.edit('glossary', (t) => t + '\n\n::figure share-strip | short | caption\n');
    expect(() => pagesIn(f)).toThrow(/real alt text/);
    expect(run('check-content.ts', f.args).status).toBe(1);
    f.edit('glossary', (t) => t.replace('::figure share-strip | short | caption', '::figure share-strip'));
    expect(() => pagesIn(f)).toThrow(/needs a source, alt text/);
  });
  test('a missing internal link target', () => {
    const f = fixture();
    f.edit('glossary', (t) => t + '\n\nSee [nothing](/docs/no-such-page/) and [bad anchor](/docs/findings/#nope).\n');
    const r = run('check-content.ts', f.args);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/glossary.*\/docs\/no-such-page\//);
    expect(r.stderr).toMatch(/glossary.*#nope/);
  });
  test('an image that is not in static/', () => {
    const f = fixture();
    f.edit('glossary', (t) => t + '\n\n::image /figures/not-there.png | A long enough alt text for this plot | cap\n');
    const r = run('check-content.ts', f.args);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/not-there\.png/);
  });
  test('an unknown chart name, an unknown chart type and an unpinned chart number', () => {
    const a = fixture();
    a.edit('glossary', (t) => t + '\n\n::chart no-such-chart | x\n');
    expect(() => pagesIn(a)).toThrow(/Unknown chart "no-such-chart"/);
    const b = fixture();
    b.editFile('data/charts/baselines-by-scenario.json', (t) => t.replace(/"type": "[a-z]+"/, '"type": "pie"'));
    expect(() => pagesIn(b)).toThrow(/unknown chart type "pie"/);
    expect(run('check-content.ts', b.args).status).toBe(1);
    const c = fixture();
    c.editFile('data/charts/baselines-by-scenario.json', (t) => t.replace(/"value": [\d.]+/, '"value": 123.456'));
    expect(() => pagesIn(c)).toThrow(/123\.456 is not in content\/data\/numbers\.json/);
  });
  test('a chart with a value outside its interval, a short description or no source', () => {
    const f = fixture();
    f.editFile('data/charts/baselines-by-scenario.json', (t) => t.replace(/"desc": "[^"]*"/, '"desc": "too short"'));
    expect(() => pagesIn(f)).toThrow(/at least 40 characters/);
    expect(run('check-content.ts', f.args).status).toBe(1);
    const g = fixture();
    g.editFile('data/charts/baselines-by-scenario.json', (t) => t.replace('"source"', '"sources"'));
    expect(() => pagesIn(g)).toThrow(/needs a source/);
    const h = fixture();
    h.editFile('data/charts/sensitivity-ci.json', (t) => t.replace(/"hi": [-\d.]+/, '"hi": -99'));
    expect(() => pagesIn(h)).toThrow(/outside its interval/);
  });
  test('a metric card number that is not pinned', () => {
    const f = fixture();
    f.edit('glossary', (t) => t + '\n\n:::metrics\n123.456 | an invented figure | simulated | /docs/findings/\n:::\n');
    expect(() => pagesIn(f)).toThrow(/metric "an invented figure".*123\.456.*not in content\/data\/numbers\.json/);
    expect(run('check-content.ts', f.args).status).toBe(1);
  });
  test('duplicate or descending decision numbers, naming the line', () => {
    const f = fixture();
    const log = readFileSync(f.decision, 'utf8');
    writeFileSync(f.decision, log + '\n## D52 · 2026-12-22 · A duplicate of the last number\n**Decision.** Again.\n');
    expect(() => parseDecisions(readFileSync(f.decision, 'utf8'))).toThrow(/line \d+: duplicate decision number D52/);
    const r = run('check-content.ts', f.args);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/line \d+/);
    expect(r.stderr).toMatch(/duplicate decision number D52/);
    writeFileSync(f.decision, log + '\n## D07 · 2026-12-22 · Out of order\n**Decision.** Back.\n');
    const b = run('build-content.ts', f.args);
    expect(b.status).toBe(1);
    expect(b.stderr).toMatch(/line \d+.*D07/);
    expect(existsSync(resolve(f.out, 'pages.json'))).toBe(false);
  });
  test('a page that cites a decision which is not in the log', () => {
    const f = fixture();
    f.edit('glossary', (t) => t.replace(/^decisions:.*$/m, '') .replace(/^---\n/, '---\ndecisions: D999\n'));
    expect(() => pagesIn(f)).toThrow(/cites D999/);
  });
});

describe('the scripts', () => {
  test('check-content passes on the committed content', () => {
    const r = run('check-content.ts', []);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/\d+ pages.*\d+ charts.*\d+ decisions/);
  });
  test('check-content fails when the committed decision copy is stale, and sync repairs it', () => {
    const f = fixture();
    writeFileSync(f.decision, readFileSync(f.decision, 'utf8') + '\n## D99 · 2026-12-22 · A newer entry\n**Decision.** Newer.\n');
    const r = run('check-content.ts', f.args);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/stale/);
    expect(run('sync-decision-log.ts', ['--content', f.content, '--decision', f.decision]).status).toBe(0);
    expect(run('check-content.ts', f.args).status).toBe(0);
  });
  test('check-content fails when a registry entry quotes text its source does not contain', () => {
    const f = fixture();
    f.editFile('data/numbers.json', (t) => t.replace('"id": "replay-30s",', '"id": "replay-30s", "x": 0,').replace('"paired_saving(delay, \\"fastest\\") == pytest.approx(9.09"', '"this text is not in the source"'));
    const r = run('check-content.ts', f.args);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/replay-30s.*not found/);
  });
  test('an unreachable untracked source is skipped with a log line, a missing tracked one is fatal', () => {
    const f = fixture();
    const ok = run('check-content.ts', f.args, {NUMBERS_SOURCE_ROOT: ''});
    expect(ok.stdout).toMatch(/pinned numbers: \d+ registry entries checked.*untracked entries skipped|pinned numbers: \d+ registry entries checked against their source\n/);
    f.editFile('data/numbers.json', (t) => t.replace('"source": "tests/test_site_numbers.py"', '"source": "tests/no_such_file.py"'));
    const bad = run('check-content.ts', f.args);
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/no_such_file\.py is missing and the entry is not marked untracked/);
  });
  test('build-content writes pages.json and decisions.json that match the loaders', () => {
    const f = fixture();
    const r = run('build-content.ts', f.args);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    const pages = JSON.parse(readFileSync(resolve(f.out, 'pages.json'), 'utf8')) as Page[];
    expect(pages.map((p) => p.slug)).toEqual(['index', ...SLUGS]);
    // the markdown source (`body`) is not shipped to the browser build
    const expected = loadPages(f.content, {decisionFile: f.decision}).map(({body: _body, ...rest}) => rest);
    expect(pages).toEqual(JSON.parse(JSON.stringify(expected)));
    expect(pages.every((p) => !('body' in p))).toBe(true);
    const decisions = JSON.parse(readFileSync(resolve(f.out, 'decisions.json'), 'utf8'));
    expect(decisions).toEqual(parseDecisions(readFileSync(f.decision, 'utf8')));
    expect(decisions.length).toBeGreaterThanOrEqual(52);
    expect(decisions[decisions.length - 1].n).toBe(decisions.length);
  });
});

// The numbers tests/test_site_numbers.py pins by re-running the replay must also be the numbers the pages quote.
describe('the figures the Python replay test pins appear on their pages', () => {
  const py = readFileSync(resolve(repo, 'tests/test_site_numbers.py'), 'utf8');
  const pages = loadPages(resolve(site, 'content'));
  const body = (slug: string) => (pages.find((p) => p.slug === slug) as Page).body;
  const pct = (v: number) => v.toFixed(2) + '%';
  test('the temperature sweep table', () => {
    const block = py.match(/TEMPERATURE_SWEEP = \{([\s\S]*?)\n\}/)![1];
    const rows = [...block.matchAll(/(\d+): \((-?[\d.]+), (\d+), (-?[\d.]+), (-?[\d.]+)\)/g)];
    expect(rows.length).toBe(6);
    for (const slug of ['findings', 'route-lab']) {
      for (const [, , delay, delayWins, none, shift] of rows) {
        for (const v of [delay, none, shift]) expect(body(slug).includes(pct(Number(v))), `${slug} lacks ${pct(Number(v))}`).toBe(true);
        expect(body(slug).includes(`${delayWins} of 40`), `${slug} lacks ${delayWins} of 40`).toBe(true);
      }
    }
  });
  test('the default-demand and heavy-load savings', () => {
    const quoted = [...py.matchAll(/pytest\.approx\((-?[\d.]+), abs=0\.005\)/g)].map((m) => Number(m[1]));
    expect(quoted).toEqual([9.09, 0.18, 0.84, 8.36, 1.38, 5.93, 6.96, 8.55]);
    const all = pages.filter((p) => p.slug !== 'decision-log').map((p) => p.body).join('\n');
    for (const v of quoted) expect(all.includes(pct(v)), `no page quotes ${pct(v)}`).toBe(true);
    for (const slug of ['findings', 'evidence', 'route-lab']) expect(body(slug)).toContain('35 of 40');
  });
});

