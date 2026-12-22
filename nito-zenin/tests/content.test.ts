// Tests for the content pipeline's build-time rules: what renderMarkdown and loadPages return, and which mistakes
// in the content stop the build (scripts/build-content.ts and scripts/check-content.ts exit non-zero).
import {describe, expect, test} from 'bun:test';
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {renderMarkdown, type RenderOptions} from '../src/lib/markdown';
import {gitState, judgeMissing, loadPages, SLUGS, untrackedAllowlist, type Page} from '../src/lib/content';
import {parseDecisions} from '../server/decisions';
import {redact} from '../src/lib/generated';
import {fixture, gitRepo, hermeticRegistry, repo, run, site} from './helpers';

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
    const scoreboard = pages.find((p) => p.slug === 'scoreboard') as Page;
    expect(scoreboard.decisions.length).toBeGreaterThan(0);
    expect(scoreboard.html).toMatch(/Decisions behind this page/);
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
    f.edit('glossary', (t) => t + '\n\nSee [nothing](/docs/no-such-page/) and [bad anchor](/docs/scoreboard/#nope).\n');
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
    f.edit('glossary', (t) => t + '\n\n:::metrics\n123.456 | an invented figure | simulated | /docs/scoreboard/\n:::\n');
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
    // an entry without a kind (design or process) stops the build before anything else is said about it
    const nokind = run('check-content.ts', f.args);
    expect(nokind.status).toBe(1);
    expect(nokind.stderr).toMatch(/D99 has no kind/);
    f.editFile('data/decision-kinds.json', (t) => t.replace('"kinds": {', '"kinds": {"D99": "design", '));
    const r = run('check-content.ts', f.args);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/stale/);
    expect(run('sync-decision-log.ts', ['--content', f.content, '--decision', f.decision]).status).toBe(0);
    expect(run('check-content.ts', f.args).status).toBe(0);
  });
  test('check-content fails when a registry entry quotes text its source does not contain', () => {
    const f = fixture();
    f.editFile('data/numbers.json', (t) => t.replace('"\\"usable_pairs\\": 21"', '"this text is not in the source"'));
    const r = run('check-content.ts', f.args);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/data-now.*not found/);
  });
  test('a source outside the package is skipped with a log line when NUMBERS_SOURCE_ROOT is unset; a missing package source is fatal', () => {
    const f = fixture();
    const ok = run('check-content.ts', f.args, {NUMBERS_SOURCE_ROOT: ''});
    expect(ok.status).toBe(0);
    expect(ok.stdout).toMatch(/pinned numbers: \d+ registry entries checked against their source; \d+ skipped \(not reachable here/);
    f.editFile('data/numbers.json', (t) => t.replace('"source": "content/data/data-status.json"', '"source": "content/data/no_such_file.json"'));
    const bad = run('check-content.ts', f.args);
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/data-now: content\/data\/no_such_file\.json is missing from the package/);
  });
  test('no registry source points at the old guide folder or at a checkout-relative path that only works from one place', () => {
    const reg = JSON.parse(readFileSync(resolve(site, 'content/data/numbers.json'), 'utf8')) as {numbers: {id: string; source: string}[]; generated: {checks?: {source: string}[]}[]};
    const sources = [...reg.numbers.map((e) => e.source), ...reg.generated.flatMap((g) => (g.checks ?? []).map((c) => c.source))];
    for (const s of sources) expect(s, s).not.toMatch(/^nito-zenin\//);
    expect(sources.filter((s) => s.startsWith('content/')).length).toBeGreaterThanOrEqual(10);
    expect(reg.numbers.some((e) => 'untracked' in e)).toBe(false);
  });
  test('decisions.json and pages.json carry no account name, collector repository name or machine path', () => {
    const f = fixture();
    // A synthetic entry that names a private repository and a machine path (built at run time, so this file never holds the names),
    // so the test is hermetic: it does not depend on what the real log says, and cannot pass vacuously.
    const account = ['akrist', 'rai'].join('-');
    const privateRepo = ['nito', 'zenin', 'collector'].join('-');
    const localPath = '/' + ['run', 'media'].join('/') + '/disk/notes.md';
    writeFileSync(f.decision, readFileSync(f.decision, 'utf8') + `\n## D99 · 2026-12-22 · Synthetic entry\n**Decision.** Created \`${account}/${privateRepo}\` with --private and read ${localPath}.\n**Why.** Test.\n**Cost if wrong.** None.\n`);
    f.editFile('data/decision-kinds.json', (t) => t.replace('"kinds": {', '"kinds": {"D99": "design", '));
    expect(readFileSync(f.decision, 'utf8')).toContain(`${account}/${privateRepo}`);
    expect(run('build-content.ts', f.args).status).toBe(0);
    const decisions = readFileSync(resolve(f.out, 'decisions.json'), 'utf8');
    const pages = readFileSync(resolve(f.out, 'pages.json'), 'utf8');
    for (const [name, text] of [['decisions.json', decisions], ['pages.json', pages]]) {
      expect(text, name).not.toMatch(/akrist/i);
      expect(text, name).not.toContain(privateRepo);
      expect(text, name).not.toContain('/' + ['run', 'media'].join('/'));
    }
    expect(decisions).toMatch(/the private collector repository/);
    // redaction touches the text, not the structure: same entries, numbers and dates
    const raw = parseDecisions(readFileSync(f.decision, 'utf8'));
    const out = JSON.parse(decisions) as typeof raw;
    expect(out.map((d) => [d.n, d.date])).toEqual(raw.map((d) => [d.n, d.date]));
  });
  // The registry tests below use a fixture whose registry points at files inside the fixture (plus one entry whose
  // source is never created), so they behave the same in a worktree and in the main checkout.
  test('hermetic baseline: a fully reachable registry passes, with and without --strict and with CI=1', () => {
    const f = fixture();
    const ghost = hermeticRegistry(f);
    f.editFile('data/numbers.json', (t) => JSON.stringify({...JSON.parse(t), numbers: JSON.parse(t).numbers.filter((e: {id: string}) => e.id !== 'ghost')}, null, 1));
    expect(ghost).toMatch(/never-created/);
    for (const [args, env] of [[[], {}], [['--strict'], {}], [[], {CI: '1'}]] as const) {
      const r = run('check-content.ts', [...f.args, ...args], env);
      expect(r.stderr).toBe('');
      expect(r.status).toBe(0);
    }
  });
  test('an entry whose source is outside the package and unreachable is skipped with a log line by default', () => {
    const f = fixture();
    hermeticRegistry(f);
    const r = run('check-content.ts', f.args);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/1 skipped.*\n  skipped ghost \(never-created\/ghost-source\.md\)/);
  });
  test('NUMBERS_SOURCE_ROOT set: an unreachable source outside the package is fatal', () => {
    const f = fixture();
    hermeticRegistry(f);
    const r = run('check-content.ts', f.args, {NUMBERS_SOURCE_ROOT: f.root});
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/numbers\.json ghost: .*ghost-source\.md is not reachable.*NUMBERS_SOURCE_ROOT is set/);
    expect(r.stderr).toMatch(/check-content: 1 problem\b/);
  });
  describe('NUMBERS_SKIP_UNTRACKED=1 (CI): only an allowlisted source that git does not track may be skipped', () => {
    const ci = (f: ReturnType<typeof fixture>, extra: string[] = [], env: Record<string, string> = {}) =>
      run('check-content.ts', [...f.args, ...extra], {NUMBERS_SOURCE_ROOT: f.root, NUMBERS_SKIP_UNTRACKED: '1', ...env});
    const GHOST = 'never-created/ghost-source.md';
    const allow = (...paths: string[]) => Object.fromEntries(paths.map((p) => [p, 'Author-local report, never committed.']));

    test('an allowlisted source in a checkout that does not track it is skipped, and the log names it with its reason', () => {
      const f = fixture();
      hermeticRegistry(f, {allow: allow(GHOST)});
      gitRepo(f.root);
      const r = ci(f);
      expect(r.status).toBe(0);
      expect(r.stdout).toMatch(/1 skipped/);
      expect(r.stdout).toContain(`skipped ghost: ${GHOST} (untracked: Author-local report, never committed.)`);
      expect(ci(f, ['--strict']).status, '--strict wins over the skip').toBe(1);
    });
    test('the skip log names every skipped source on its own line, never "and N more"', () => {
      const f = fixture();
      const paths = [GHOST, ...Array.from({length: 14}, (_, i) => `never-created/ghost-${i}.md`)];
      hermeticRegistry(f, {allow: allow(...paths), extraGhosts: 14});
      gitRepo(f.root);
      const r = ci(f);
      expect(r.status).toBe(0);
      const lines = r.stdout.split('\n').filter((l) => l.startsWith('  skipped '));
      expect(lines.length, 'one line per skipped source').toBe(15);
      expect(r.stdout).toMatch(/15 skipped/);
      expect(r.stdout).not.toMatch(/and \d+ more/);
      for (const p of paths) expect(r.stdout).toContain(p);
    });
    test('a typo in a source path is fatal even though git does not track it', () => {
      const f = fixture();
      hermeticRegistry(f, {allow: allow(GHOST)});
      f.editFile('data/numbers.json', (t) => {
        const reg = JSON.parse(t);
        reg.numbers.find((e: {id: string}) => e.id === 'ghost').source = 'never-created/ghost-sourse.md';
        return JSON.stringify(reg, null, 1);
      });
      gitRepo(f.root);
      const r = ci(f);
      expect(r.status).toBe(1);
      expect(r.stderr).toMatch(/ghost-sourse\.md is not reachable and is not in the "untracked" allowlist/);
    });
    test('a renamed source is fatal: the new path is not allowlisted, and the old allowlist entry is flagged as stale', () => {
      const f = fixture();
      hermeticRegistry(f, {allow: allow(GHOST)});
      f.editFile('data/numbers.json', (t) => {
        const reg = JSON.parse(t);
        reg.numbers.find((e: {id: string}) => e.id === 'ghost').source = 'never-created/renamed-source.md';
        return JSON.stringify(reg, null, 1);
      });
      gitRepo(f.root);
      const r = ci(f);
      expect(r.status).toBe(1);
      expect(r.stderr).toMatch(/renamed-source\.md is not reachable and is not in the "untracked" allowlist/);
      expect(r.stderr).toMatch(/untracked\["never-created\/ghost-source\.md"\] is not the source or input of any entry/);
    });
    test('an allowlisted source that git tracks but the checkout lacks is fatal (a deletion)', () => {
      const f = fixture();
      hermeticRegistry(f, {allow: allow(GHOST)});
      gitRepo(f.root, [GHOST], true);
      const r = ci(f);
      expect(r.status).toBe(1);
      expect(r.stderr).toMatch(/ghost-source\.md is tracked by git but missing from the checkout/);
    });
    test('a git error is fatal, never a skip: the root is not a repository, or git is not installed', () => {
      const f = fixture();
      hermeticRegistry(f, {allow: allow(GHOST)}); // f.root is a plain folder: git exits 128
      const notRepo = ci(f);
      expect(notRepo.status).toBe(1);
      expect(notRepo.stderr).toMatch(/ghost-source\.md is not reachable and git could not say whether it is tracked \(git failed/);
      gitRepo(f.root);
      const noGit = ci(f, [], {PATH: '/nonexistent'});
      expect(noGit.status).toBe(1);
      expect(noGit.stderr).toMatch(/git could not say whether it is tracked \(git is not available/);
    });
    test('judgeMissing and gitState decide per source', () => {
      const f = fixture();
      gitRepo(f.root, [GHOST]);
      expect(gitState([f.root], GHOST)).toBe('tracked');
      expect(gitState([f.root], 'other.md')).toBe('untracked');
      expect(() => gitState([], GHOST)).toThrow();
      expect(() => gitState([resolve(f.root, 'content', 'nope')], GHOST)).toThrow(); // a folder that does not exist
      expect(judgeMissing([f.root], 'other.md', new Map([['other.md', 'a reason that is long enough']]))).toEqual({skip: 'a reason that is long enough'});
      expect(judgeMissing([f.root], 'other.md', new Map())).toHaveProperty('problem');
      expect(judgeMissing([f.root], GHOST, new Map([[GHOST, 'a reason that is long enough']]))).toHaveProperty('problem');
    });
    test('allowlist keys reach git as literal paths: a glob character is never a pattern', () => {
      const f = fixture();
      gitRepo(f.root, ['research/x.md', 'research/a1.md', 'research/a[12].md']);
      expect(gitState([f.root], 'research/*.md'), '* does not match the tracked research/x.md').toBe('untracked');
      expect(gitState([f.root], 'research/a[1-2].md'), '[1-2] does not match the tracked research/a1.md').toBe('untracked');
      expect(gitState([f.root], 'research/?.md')).toBe('untracked');
      expect(gitState([f.root], 'research/a[12].md'), 'a file really named a[12].md is found by its own name').toBe('tracked');
      expect(gitState([f.root], 'research/x.md')).toBe('tracked');
      // an allowlisted glob key whose pattern would match a tracked file is still skippable only as the literal name
      expect(judgeMissing([f.root], 'research/*.md', new Map([['research/*.md', 'a reason that is long enough']]))).toEqual({skip: 'a reason that is long enough'});
      expect(judgeMissing([f.root], 'research/x.md', new Map([['research/x.md', 'a reason that is long enough']]))).toHaveProperty('problem');
    });
    test('an allowlist entry needs a reason', () => {
      const f = fixture();
      hermeticRegistry(f, {allow: {[GHOST]: 'x'}});
      expect(() => untrackedAllowlist(f.content)).toThrow(/needs a reason/);
    });
  });
  test('--strict: a skipped entry is fatal', () => {
    const f = fixture();
    hermeticRegistry(f);
    const r = run('check-content.ts', [...f.args, '--strict']);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/numbers\.json ghost: .*strict mode does not allow skipping it/);
    expect(r.stderr).toMatch(/check-content: 1 problem\b/);
  });
  test('CI=1 alone does not enable strict mode (GitHub Actions sets CI, and the sources outside the package are never there)', () => {
    const f = fixture();
    hermeticRegistry(f);
    const r = run('check-content.ts', f.args, {CI: '1'});
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/ghost/);
  });
  test('a generated chart is held to its source: a wrong check needle is fatal, a missing input is fatal with a root or --strict and a logged skip otherwise', () => {
    const f = fixture();
    hermeticRegistry(f);
    f.editFile('data/numbers.json', (t) => {
      const reg = JSON.parse(t);
      reg.numbers = reg.numbers.filter((e: {id: string}) => e.id !== 'ghost');
      reg.generated.find((g: {chart: string}) => g.chart === 'allocator-trace').inputs = ['controllers/missing_input.py'];
      return JSON.stringify(reg, null, 1);
    });
    const skip = run('check-content.ts', f.args);
    expect(skip.status).toBe(0);
    expect(skip.stdout).toMatch(/generated allocator-trace input \(controllers\/missing_input\.py\)/);
    const strict = run('check-content.ts', [...f.args, '--strict']);
    expect(strict.status).toBe(1);
    expect(strict.stderr).toMatch(/generated allocator-trace: input controllers\/missing_input\.py is not reachable/);
    const rooted = run('check-content.ts', f.args, {NUMBERS_SOURCE_ROOT: f.root});
    expect(rooted.status).toBe(1);
    expect(rooted.stderr).toMatch(/generated allocator-trace: input controllers\/missing_input\.py is not reachable/);
    // a check needle the source does not contain
    f.editFile('data/numbers.json', (t) => t.replace(/("checks": \[\s*\{\s*"source": "[^"]+",\s*"needles": \[\s*")33"/, '$1not in the source"'));
    const wrong = run('check-content.ts', f.args);
    expect(wrong.status).toBe(1);
    expect(wrong.stderr).toMatch(/generated allocator-trace: "not in the source" not found/);
  });
  test('an unknown chart name and an unpinned chart number exit 1 through check-content', () => {
    const a = fixture();
    a.edit('glossary', (t) => t + '\n\n::chart no-such-chart | x\n');
    const ra = run('check-content.ts', a.args);
    expect(ra.status).toBe(1);
    expect(ra.stderr).toMatch(/Unknown chart "no-such-chart"/);
    const b = fixture();
    b.editFile('data/charts/baselines-by-scenario.json', (t) => t.replace(/"value": [\d.]+/, '"value": 123.456'));
    const rb = run('check-content.ts', b.args);
    expect(rb.status).toBe(1);
    expect(rb.stderr).toMatch(/123\.456 is not in content\/data\/numbers\.json/);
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
    // the same entries, with the rendering's redaction applied to the text fields
    expect(decisions).toEqual(parseDecisions(readFileSync(f.decision, 'utf8')).map((d) => ({...d, title: redact(d.title), decision: redact(d.decision), why: redact(d.why), considered: redact(d.considered), cost: redact(d.cost)})));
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
    for (const slug of ['scoreboard', 'route-lab']) {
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
    for (const slug of ['scoreboard', 'evidence', 'route-lab']) expect(body(slug)).toContain('35 of 40');
  });
});

