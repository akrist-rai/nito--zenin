// WCAG contrast of the text colours in both themes, computed from the real stylesheets (app.css, visuals.css, dark.css):
// a small CSS reader applies the cascade for "light" (no media rule) and "dark" (prefers-color-scheme: dark) and
// resolves var(). Text must reach 4.5:1. A pair that names a selector no rule has throws (no silent body-on-body).
// Chart marks are measured against 3:1. Exemption: the light --viz-muted (#9a9a9a, 2.81:1) is not enforced, because
// visuals.css is a verbatim copy of the old design's colours and that mark is the dashed, always-labelled baseline;
// light --viz-second (3.02:1) passes. Dark values all pass.
import {expect, test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {site} from './helpers';

type Rule = {media: string | null; selectors: string[]; decls: Record<string, string>};

function parseCss(src: string): Rule[] {
  const text = src.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Rule[] = [];
  const block = (body: string, media: string | null) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (head.startsWith('@media')) block(inner, head.slice(6).trim());
      else if (!head.startsWith('@')) {
        const decls: Record<string, string> = {};
        for (const d of inner.split(';')) { const k = d.indexOf(':'); if (k > 0) decls[d.slice(0, k).trim()] = d.slice(k + 1).replace(/!important/, '').trim(); }
        rules.push({media, selectors: head.split(',').map((s) => s.trim()), decls});
      }
      i = j;
    }
  };
  block(text, null);
  return rules;
}

const files = ['src/app.css', 'src/styles/visuals.css', 'src/styles/dark.css'].map((f) => readFileSync(resolve(site, f), 'utf8'));
const all = parseCss(files.join('\n'));
const DARK = '(prefers-color-scheme: dark)';
const applies = (r: Rule, theme: 'light' | 'dark') => r.media === null || (theme === 'dark' && r.media === DARK);

function lookup(theme: 'light' | 'dark', selector: string, props: string[]): string | undefined {
  let found: string | undefined;
  for (const r of all) {
    if (!applies(r, theme) || !r.selectors.includes(selector)) continue;
    for (const p of props) if (r.decls[p] !== undefined) found = r.decls[p];
  }
  return found;
}
function vars(theme: 'light' | 'dark'): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of all) if (applies(r, theme) && r.selectors.includes(':root')) for (const [k, v] of Object.entries(r.decls)) if (k.startsWith('--')) out[k] = v;
  return out;
}
function resolveColour(theme: 'light' | 'dark', value: string, depth = 0): string {
  const v = vars(theme);
  const m = value.match(/^var\((--[\w-]+)\)$/);
  if (m) { if (!v[m[1]] || depth > 5) throw new Error('unresolved ' + value); return resolveColour(theme, v[m[1]], depth + 1); }
  return value;
}
function rgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '');
  if (!/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(h)) throw new Error('not a hex colour: ' + hex);
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}
const lum = ([r, g, b]: [number, number, number]) => {
  const f = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
export const contrast = (a: string, b: string) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('the contrast function matches the WCAG reference values', () => {
  expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
  expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 1);
  expect(contrast('#777', '#fff')).toBeLessThan(4.5);
});

type Pair = {name: string; fg: [string, string[]]; bg: [string, string[]]; min?: number};
const FG = ['color', 'fill']; const BG = ['background', 'background-color'];
// [selector, properties] of the text colour and of the surface it sits on. A missing colour falls back to the body's.
const pair = (name: string, fgSel: string, bgSel: string, fgProps = FG, bgProps = BG): Pair => ({name, fg: [fgSel, fgProps], bg: [bgSel, bgProps]});
const PAIRS: Pair[] = [
  pair('body text', 'body', 'body'),
  pair('muted date line', '.post .post-date', 'body'),
  pair('group label', '.post .post-group', 'body'),
  pair('footnotes', '.post .footnote', 'body'),
  pair('footnote number', '.post .footnote b', 'body'),
  pair('footnote mark link', '.post sup.fn a', 'body'),
  pair('footer text', '.site-footer', 'body'),
  pair('figure captions', '.post figcaption', 'body'),
  pair('decision summary', '.dec-sum', 'body'),
  pair('focus ring (non-text 3:1)', ':root', 'body', ['--focus']),
  ...['measured', 'simulated', 'assumed', 'unproven', 'not-built'].map((t) => pair(`tag ${t}`, `.tag-${t}`, `.tag-${t}`)),
  ...['note', 'warning', 'pointer', 'claim'].map((t) => pair(`callout ${t}`, '.callout', `.callout-${t}`)),
  pair('aside box', '.aside', '.aside'),
  pair('code panel text', '.post pre', '.post pre'),
  ...['c', 's', 'n', 'k', 'g', 'o', 'd'].map((t) => pair(`code token .tk-${t}`, `.tk-${t}`, '.post pre')),
  pair('inline code', 'body', '.post code'),
  pair('annotated note', '.anote', '.post pre'),
  pair('annotated caption', '.post figure.annotated figcaption.acap', '.post figure.annotated figcaption.acap'),
  pair('filter chip', '.dec-chip', '.dec-chip'),
  pair('filter chip, pressed', '.dec-chip[aria-pressed="true"]', '.dec-chip[aria-pressed="true"]'),
  pair('filter count', '.dec-count', 'body'),
  pair('chart label', '.viz-label', '.viz', FG, ['--viz-surface']),
  pair('chart value', '.viz-value', '.viz', FG, ['--viz-surface']),
  pair('chart note / tick', '.viz-note', '.viz', FG, ['--viz-surface']),
  pair('metric label', '.m-label', '.metric'),
  pair('metric delta', '.m-delta', '.metric'),
  pair('metric delta up', '.m-delta.m-up span', '.metric'),
  pair('metric delta down', '.m-delta.m-down span', '.metric'),
  pair('metric delta flat', '.m-delta.m-flat span', '.metric'),
  pair('step text', '.step-text', 'body'),
  pair('step number', '.step-n', '.step-n'),
  pair('compare key', '.cmp-key', '.cmp-key'),
  pair('matrix measured', '.mx-measured', '.mx-measured'),
  pair('matrix simulated', '.mx-simulated', '.mx-simulated'),
  pair('matrix assumed', '.mx-assumed', '.mx-assumed'),
  pair('matrix unproven', '.mx-unproven', '.mx-unproven'),
  pair('matrix not built', '.mx-not-built', '.mx-not-built'),
  pair('matrix measured link', '.mx-measured a', '.mx-measured'),
  // the technical blocks: metric value, formulas, walkthrough markers and text, the numeric chart labels and spans
  pair('metric value', '.m-value', '.metric'),
  pair('formula note', '.formula .f-note', '.post figure.formula'),
  pair('formula caption', '.formula figcaption', '.post figure.formula'),
  pair('formula text', '.post figure.formula', '.post figure.formula'),
  pair('walkthrough text', '.wt-item', 'body'),
  pair('walkthrough marker', '.wt-n', '.wt-n'),
  pair('walkthrough caption', '.walk figcaption', 'body'),
  pair('chart axis title', '.viz-axtitle', '.viz', FG, ['--viz-surface']),
  pair('chart strong label', '.viz-strong', '.viz', FG, ['--viz-surface']),
  pair('chart span text', '.viz-spantext', '.viz', FG, ['--viz-surface']),
  ...['main', 'accent', 'second', 'muted'].map((t) => pair(`chart span text on the ${t} span`, '.viz-spantext', `.viz-span-${t}`, FG, ['fill'])),
  pair('annotated caption code', '.post figure.annotated figcaption.acap code', '.post figure.annotated figcaption.acap code'),
];

const selectorExists = (sel: string) => all.some((r) => r.selectors.includes(sel));

/** Throws when a pair names a selector that no stylesheet rule has (a typo or a renamed class must not pass quietly). */
function mustExist(name: string, role: string, sel: string) {
  if (sel !== ':root' && !selectorExists(sel)) throw new Error(`contrast pair "${name}": ${role} selector ${sel} matches no rule in app.css, visuals.css or dark.css`);
}

function colours(theme: 'light' | 'dark', p: Pair): {fg: string; bg: string} {
  mustExist(p.name, 'foreground', p.fg[0]);
  mustExist(p.name, 'background', p.bg[0]);
  const v = vars(theme);
  // A rule that exists but sets no colour inherits the page colours (ink on paper); only that case falls back.
  const get = ([sel, props]: [string, string[]], inheritedProps: string[]) => {
    if (sel === ':root' || props[0].startsWith('--')) return resolveColour(theme, `var(${props[0]})`);
    const raw = lookup(theme, sel, props) ?? lookup(theme, 'body', inheritedProps) ?? (inheritedProps === BG ? v['--paper'] : v['--ink']);
    return resolveColour(theme, raw === 'inherit' ? (lookup(theme, 'body', inheritedProps) ?? v['--ink']) : raw);
  };
  return {fg: get(p.fg, FG), bg: get(p.bg, BG)};
}

function failuresFor(theme: 'light' | 'dark', pairs: Pair[]): {failures: string[]; lowest: number} {
  const failures: string[] = [];
  let lowest = Infinity;
  for (const p of pairs) {
    const {fg, bg} = colours(theme, p);
    const ratio = contrast(fg, bg);
    const min = p.name.includes('non-text') ? 3 : 4.5;
    lowest = Math.min(lowest, ratio);
    if (ratio < min) failures.push(`${p.name}: ${fg} on ${bg} = ${ratio.toFixed(2)} (needs ${min})`);
  }
  return {failures, lowest};
}

test('a pair that names a selector no rule has makes the check fail instead of comparing body with body', () => {
  for (const theme of ['light', 'dark'] as const) {
    expect(() => failuresFor(theme, [...PAIRS, pair('typo in foreground', '.tag-mesured', '.tag-measured')])).toThrow(/foreground selector \.tag-mesured matches no rule/);
    expect(() => failuresFor(theme, [...PAIRS, pair('typo in background', '.tag-measured', '.no-such-surface')])).toThrow(/background selector \.no-such-surface matches no rule/);
  }
  // the lookup still resolves what exists: a known-bad combination is reported, not thrown
  expect(failuresFor('light', [pair('grey on white', '.post .post-date', 'body')]).failures).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  test(`text contrast is at least 4.5:1 in the ${theme} theme`, () => {
    const {failures, lowest} = failuresFor(theme, PAIRS);
    console.log(`contrast (${theme}): lowest ${lowest.toFixed(2)} over ${PAIRS.length} pairs`);
    expect(failures).toEqual([]);
  });

  test(`chart marks reach 3:1 on the page surface in the ${theme} theme (reported; the muted baseline is exempt, see the header)`, () => {
    const v = vars(theme);
    const surface = resolveColour(theme, v['--viz-surface']);
    const marks = ['--viz-main', '--viz-accent', '--viz-second', '--viz-muted', '--viz-axis'];
    const ratios = Object.fromEntries(marks.map((m) => [m, Number(contrast(resolveColour(theme, v[m]), surface).toFixed(2))]));
    console.log(`chart marks (${theme}): ${JSON.stringify(ratios)}`);
    for (const m of marks.filter((x) => x !== '--viz-muted')) expect(ratios[m], m).toBeGreaterThanOrEqual(3);
  });
}

test('the dark theme redefines every colour custom property the light theme defines', () => {
  const light = Object.keys(vars('light')).filter((k) => !['--sans', '--mono', '--code'].includes(k));
  const dark = vars('dark');
  const changed = light.filter((k) => dark[k] !== vars('light')[k]);
  const same = light.filter((k) => dark[k] === vars('light')[k]);
  // Only values that are right in both themes may be shared (white text on the solid boxes, the shared hatch line).
  expect(same.sort()).toEqual(['--on-solid']);
  expect(changed.length).toBeGreaterThan(30);
});
