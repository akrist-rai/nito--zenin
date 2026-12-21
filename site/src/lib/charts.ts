// Build-time SVG charts for the guide. No dependencies, no fonts, no external requests: every chart is an
// inline <svg> string styled by classes in src/styles/visuals.css (.viz-*), so a theme can recolour it in one place.
// Each chart carries <title> and <desc> (screen readers), a <title> per mark (hover tooltip in any browser)
// and a folded "Show the numbers" table (the table view).
//
// Spec (content/data/charts/<name>.json):
//   {type, title, desc, unit?, digits?, status, source: {label, href}, ...type fields}
//   hbar      rows: [{label, value, tone?, display?, note?}], target?: {value, label}, min?, max?
//   vbar      rows: [{label, sub?, value, tone?}], min?, max?
//   line      x: [labels], series: [{name, values, tone?}], ymin?, ymax?, ylabel?, sparkline?
//   dotci     rows: [{label, value, lo, hi, tone?}], ref?: {value, label}, min?, max?
//   multiples panels: [{title, rows: [{label, value, tone?}]}], max?, scale?: 'shared' (default) | 'panel'
//   heat      cols: [labels], rows: [{label, values}], zeroLabel?
// tone: 'accent' (the thing the page is about), 'muted' (a baseline), 'second' (a second plain series), or default.

import {TAGS} from './markdown';

export const CHART_TYPES = ['hbar', 'vbar', 'line', 'dotci', 'multiples', 'heat'] as const;
export type ChartType = (typeof CHART_TYPES)[number];
type Tone = 'accent' | 'muted' | 'second' | undefined;
type Row = {label: string; sub?: string; value: number; lo?: number; hi?: number; tone?: Tone; display?: string; note?: string};
export type ChartSpec = {
  type: ChartType; title: string; desc: string; unit?: string; digits?: number; status: string;
  source: {label: string; href: string};
  rows?: Row[]; target?: {value: number; label: string}; ref?: {value: number; label: string};
  min?: number; max?: number; x?: string[]; series?: {name: string; values: number[]; tone?: Tone}[];
  ymin?: number; ymax?: number; ylabel?: string; sparkline?: boolean;
  panels?: {title: string; rows: Row[]}[]; cols?: string[]; heat?: {label: string; values: number[]}[]; zeroLabel?: string;
  from?: string; field?: string; scale?: 'shared' | 'panel';
};

const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const W = 500; // drawn at 1:1 near this width on desktop; about 0.7 on a 390 px phone
const r1 = (n: number) => Math.round(n * 10) / 10;

export function validateChart(name: string, s: ChartSpec): void {
  const fail = (why: string) => { throw new Error(`Chart ${name}: ${why}`); };
  if (!s || typeof s !== 'object') fail('spec is not an object');
  if (!(CHART_TYPES as readonly string[]).includes(s.type)) fail(`unknown chart type "${s.type}" (use ${CHART_TYPES.join(', ')})`);
  if (!s.title || s.title.length < 8) fail('needs a title');
  if (!s.desc || s.desc.length < 40) fail('needs a text alternative "desc" of at least 40 characters');
  if (!TAGS[s.status]) fail(`unknown status "${s.status}"`);
  if (!s.source?.label || !s.source?.href) fail('needs a source {label, href}');
  const finite = (v: unknown, what: string) => { if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${what} is not a number`); };
  if (s.type === 'hbar' || s.type === 'vbar' || s.type === 'dotci') {
    if (!s.rows?.length) fail('needs rows');
    for (const r of s.rows!) {
      if (!r.label) fail('a row needs a label');
      finite(r.value, r.label);
      if (s.type === 'dotci') { finite(r.lo, r.label + ' lo'); finite(r.hi, r.label + ' hi'); if (!(r.lo! <= r.value && r.value <= r.hi!)) fail(`${r.label}: value outside its interval`); }
    }
  }
  if (s.type === 'line') {
    if (!s.x?.length || !s.series?.length) fail('needs x and series');
    for (const se of s.series!) { if (se.values.length !== s.x!.length) fail(`series ${se.name} length differs from x`); se.values.forEach((v) => finite(v, se.name)); }
  }
  if (s.type === 'multiples') {
    if (!s.panels?.length) fail('needs panels');
    for (const p of s.panels!) { if (!p.title || !p.rows?.length) fail('a panel needs a title and rows'); p.rows.forEach((r) => finite(r.value, p.title + ' ' + r.label)); }
  }
  if (s.type === 'heat') {
    if (!s.cols?.length || !s.heat?.length) fail('needs cols and heat rows');
    for (const r of s.heat!) { if (r.values.length !== s.cols!.length) fail(`heat row ${r.label} has the wrong length`); r.values.forEach((v) => finite(v, r.label)); }
  }
}

// Every number a chart draws, so the build can check each against the pinned-numbers registry.
export function chartNumbers(s: ChartSpec): number[] {
  const out: number[] = [];
  const row = (r: Row) => { out.push(r.value); if (r.lo !== undefined) out.push(r.lo); if (r.hi !== undefined) out.push(r.hi); };
  s.rows?.forEach(row);
  s.panels?.forEach((p) => p.rows.forEach(row));
  s.series?.forEach((se) => out.push(...se.values));
  s.heat?.forEach((h) => out.push(...h.values));
  if (s.target) out.push(s.target.value);
  return out;
}

const fmt = (s: ChartSpec, v: number, display?: string) => display ?? (s.digits !== undefined ? v.toFixed(s.digits) : String(v)).replace(/^-/, '−') + (s.unit ?? '');
const cls = (tone: Tone) => (tone === 'accent' ? 'viz-accent' : tone === 'muted' ? 'viz-muted' : tone === 'second' ? 'viz-second' : 'viz-main');
const lineCls = (tone: Tone) => 'viz-line-' + (tone ?? 'main');

function niceTicks(lo: number, hi: number, n = 4): number[] {
  const span = hi - lo || 1;
  const raw = span / n, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}
const tick = (v: number) => String(Math.round(v * 1000) / 1000).replace(/^-/, '−');

function shell(id: string, s: ChartSpec, h: number, body: string): string {
  return `<svg class="viz" viewBox="0 0 ${W} ${h}" role="img" aria-labelledby="${id}-t ${id}-d" preserveAspectRatio="xMinYMin meet">`
    + `<title id="${id}-t">${esc(s.title)}</title><desc id="${id}-d">${esc(s.desc)}</desc>${body}</svg>`;
}

function hbar(id: string, s: ChartSpec): string {
  const rows = s.rows!;
  const vals = rows.map((r) => r.value).concat(s.target ? [s.target.value] : []);
  const lo = Math.min(0, s.min ?? Math.min(...vals)), hi = Math.max(s.max ?? 0, ...vals) * (s.max !== undefined ? 1 : 1.08);
  const x0 = 4, x1 = W - 110, X = (v: number) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0);
  const RH = 64, top = s.target ? 34 : 8, h = top + rows.length * RH + 6;
  const parts: string[] = [];
  rows.forEach((r, i) => {
    const y = top + i * RH;
    parts.push(`<text class="viz-label" x="${x0}" y="${y + 18}">${esc(r.label)}${r.note ? ` <tspan class="viz-note">${esc(r.note)}</tspan>` : ''}</text>`);
    const a = X(Math.min(0, r.value)), b = X(Math.max(0, r.value)), w = Math.max(b - a, 2);
    parts.push(`<rect class="${cls(r.tone)}" x="${r1(a)}" y="${y + 28}" width="${r1(w)}" height="24" rx="4"><title>${esc(r.label)}: ${esc(fmt(s, r.value, r.display))}</title></rect>`);
    parts.push(`<text class="viz-value" x="${r1(Math.max(b, X(0)) + 8)}" y="${y + 47}">${esc(fmt(s, r.value, r.display))}</text>`);
  });
  if (lo < 0) parts.push(`<line class="viz-axis" x1="${r1(X(0))}" x2="${r1(X(0))}" y1="${top}" y2="${h - 4}"/>`);
  if (s.target) {
    const tx = r1(X(s.target.value));
    parts.push(`<line class="viz-target" x1="${tx}" x2="${tx}" y1="${top - 6}" y2="${h - 4}"><title>${esc(s.target.label)}</title></line>`);
    parts.push(`<text class="viz-tick" x="${tx}" y="${top - 12}" text-anchor="${tx > W - 160 ? 'end' : 'middle'}">${esc(s.target.label)}</text>`);
  }
  return shell(id, s, h, parts.join(''));
}

function vbar(id: string, s: ChartSpec): string {
  const rows = s.rows!;
  const vals = rows.map((r) => r.value);
  const lo = Math.min(0, s.min ?? Math.min(...vals)), hi = s.max ?? Math.max(0, ...vals) * 1.12;
  const top = 34, base = 300, h = base + 66;
  const Y = (v: number) => top + ((hi - v) / (hi - lo)) * (base - top);
  const slot = (W - 20) / rows.length, bw = Math.min(70, slot * 0.6);
  const parts: string[] = [];
  rows.forEach((r, i) => {
    const cx = 10 + slot * i + slot / 2;
    const a = Y(Math.max(0, r.value)), b = Y(Math.min(0, r.value)), hh = Math.max(b - a, 2);
    parts.push(`<rect class="${cls(r.tone)}" x="${r1(cx - bw / 2)}" y="${r1(a)}" width="${r1(bw)}" height="${r1(hh)}" rx="4"><title>${esc(r.label)}: ${esc(fmt(s, r.value, r.display))}</title></rect>`);
    const vy = a - 8; // negative bars too: their label sits above the zero line, clear of the category labels
    parts.push(`<text class="viz-value${rows.length >= 6 ? ' viz-value-sm' : ''}" x="${r1(cx)}" y="${r1(vy)}" text-anchor="middle">${esc(fmt(s, r.value, r.display))}</text>`);
    parts.push(`<text class="viz-label" x="${r1(cx)}" y="${base + 30}" text-anchor="middle">${esc(r.label)}</text>`);
    if (r.sub) parts.push(`<text class="viz-tick" x="${r1(cx)}" y="${base + 54}" text-anchor="middle">${esc(r.sub)}</text>`);
  });
  parts.push(`<line class="viz-axis" x1="6" x2="${W - 6}" y1="${r1(Y(0))}" y2="${r1(Y(0))}"/>`);
  return shell(id, s, h, parts.join(''));
}

function line(id: string, s: ChartSpec): string {
  const x = s.x!, series = s.series!;
  const all = series.flatMap((se) => se.values);
  const lo = s.ymin ?? Math.min(...all), hi = s.ymax ?? Math.max(...all);
  const spark = !!s.sparkline;
  // Legend row above the plot (swatch, name, last value), wrapped to the width: identity never rests on colour alone,
  // and the plot keeps the full width for the x labels.
  const legend: string[] = [];
  let lx = 4, ly = 16;
  series.forEach((se) => {
    const c = lineCls(se.tone);
    const text = `${se.name} ${fmt(s, se.values[se.values.length - 1])}`;
    const wdt = 34 + text.length * 11.5;
    if (lx + wdt > W && lx > 4) { lx = 4; ly += 26; }
    legend.push(`<line class="${c}" x1="${lx}" x2="${lx + 22}" y1="${ly - 6}" y2="${ly - 6}"/><circle class="${c}-dot" cx="${lx + 11}" cy="${ly - 6}" r="4"/><text class="viz-label" x="${lx + 28}" y="${ly}">${esc(text)}</text>`);
    lx += wdt + 14;
  });
  const left = spark ? 14 : 48, right = W - 18, top = ly + (s.ylabel && !spark ? 40 : 22), base = top + (spark ? 80 : 220), h = base + 34;
  const X = (i: number) => left + (x.length === 1 ? 0 : (i / (x.length - 1)) * (right - left));
  const Y = (v: number) => top + ((hi - v) / (hi - lo || 1)) * (base - top);
  const parts: string[] = [...legend];
  if (!spark) {
    for (const t of niceTicks(lo, hi)) parts.push(`<line class="viz-grid" x1="${left}" x2="${right}" y1="${r1(Y(t))}" y2="${r1(Y(t))}"/><text class="viz-tick" x="${left - 8}" y="${r1(Y(t) + 6)}" text-anchor="end">${tick(t)}</text>`);
    if (s.ylabel) parts.push(`<text class="viz-tick" x="${4}" y="${top - 14}">${esc(s.ylabel)}</text>`);
  }
  x.forEach((lab, i) => { if (!spark || i === 0 || i === x.length - 1) parts.push(`<text class="viz-tick" x="${r1(X(i))}" y="${base + 26}" text-anchor="${i === 0 ? 'start' : i === x.length - 1 ? 'end' : 'middle'}">${esc(lab)}</text>`); });
  parts.push(`<line class="viz-axis" x1="${left}" x2="${right}" y1="${base}" y2="${base}"/>`);
  series.forEach((se) => {
    const c = lineCls(se.tone);
    const d = se.values.map((v, i) => `${i ? 'L' : 'M'}${r1(X(i))} ${r1(Y(v))}`).join('');
    parts.push(`<path class="${c}" d="${d}"/>`);
    se.values.forEach((v, i) => parts.push(`<circle class="${c}-dot" cx="${r1(X(i))}" cy="${r1(Y(v))}" r="5"><title>${esc(se.name)}, ${esc(x[i])}: ${esc(fmt(s, v))}</title></circle>`));
  });
  return shell(id, s, h, parts.join(''));
}

function dotci(id: string, s: ChartSpec): string {
  const rows = s.rows!;
  const all = rows.flatMap((r) => [r.lo!, r.hi!]).concat(s.ref ? [s.ref.value] : []);
  const pad = (Math.max(...all) - Math.min(...all)) * 0.06;
  const lo = s.min ?? Math.min(...all) - pad, hi = s.max ?? Math.max(...all) + pad;
  const x0 = 8, x1 = W - 170, X = (v: number) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0);
  const RH = 62, top = 10, h = top + rows.length * RH + 40;
  const parts: string[] = [];
  // Grid and reference lines are drawn per row, around the marks only, so they never run through a row label.
  const band = (x: number, c: string, title = '') => rows.map((_, i) => { const cy = top + i * RH + 40; return `<line class="${c}" x1="${r1(x)}" x2="${r1(x)}" y1="${cy - 16}" y2="${cy + 16}">${title}</line>`; }).join('');
  for (const t of niceTicks(lo, hi)) parts.push(`${band(X(t), 'viz-grid')}<text class="viz-tick" x="${r1(X(t))}" y="${h - 10}" text-anchor="middle">${tick(t)}</text>`);
  if (s.ref) parts.push(band(X(s.ref.value), 'viz-target', `<title>${esc(s.ref.label)}</title>`));
  rows.forEach((r, i) => {
    const y = top + i * RH;
    const cy = y + 40, c = cls(r.tone);
    parts.push(`<text class="viz-label viz-halo" x="${x0}" y="${y + 18}">${esc(r.label)}</text>`);
    parts.push(`<line class="${c}-ci" x1="${r1(X(r.lo!))}" x2="${r1(X(r.hi!))}" y1="${cy}" y2="${cy}"/>`);
    for (const e of [r.lo!, r.hi!]) parts.push(`<line class="${c}-ci" x1="${r1(X(e))}" x2="${r1(X(e))}" y1="${cy - 7}" y2="${cy + 7}"/>`);
    parts.push(`<circle class="${c}" cx="${r1(X(r.value))}" cy="${cy}" r="7"><title>${esc(r.label)}: ${esc(fmt(s, r.value))} [${esc(fmt(s, r.lo!))}, ${esc(fmt(s, r.hi!))}]</title></circle>`);
    parts.push(`<text class="viz-value" x="${x1 + 14}" y="${cy - 2}">${esc(fmt(s, r.value))}</text><text class="viz-note" x="${x1 + 14}" y="${cy + 18}">${esc(fmt(s, r.lo!))} to ${esc(fmt(s, r.hi!))}</text>`);
  });
  return shell(id, s, h, parts.join(''));
}

function multiples(id: string, s: ChartSpec): string {
  const panels = s.panels!;
  const max = s.max ?? Math.max(...panels.flatMap((p) => p.rows.map((r) => r.value)));
  const out = panels.map((p, k) => {
    const pw = 300, base = 190, top = 58;
    const slot = (pw - 10) / p.rows.length, bw = Math.min(46, slot * 0.62);
    const pmax = s.scale === 'panel' ? Math.max(...p.rows.map((r) => r.value)) || 1 : max;
    const Y = (v: number) => base - (v / pmax) * (base - top - 8);
    const parts = [`<text class="viz-label" x="4" y="20">${esc(p.title)}</text>`];
    p.rows.forEach((r, i) => {
      const cx = 5 + slot * i + slot / 2, y = Y(Math.max(0, r.value));
      parts.push(`<rect class="${cls(r.tone)}" x="${r1(cx - bw / 2)}" y="${r1(y)}" width="${r1(bw)}" height="${r1(Math.max(base - y, 2))}" rx="3"><title>${esc(p.title)}, ${esc(r.label)}: ${esc(fmt(s, r.value))}</title></rect>`);
      parts.push(`<text class="viz-value" x="${r1(cx)}" y="${r1(y - 6)}" text-anchor="middle">${esc(fmt(s, r.value))}</text>`);
      parts.push(`<text class="viz-tick" x="${r1(cx)}" y="${base + 22}" text-anchor="middle">${esc(r.label)}</text>`);
    });
    parts.push(`<line class="viz-axis" x1="2" x2="${pw - 2}" y1="${base}" y2="${base}"/>`);
    const label = `${p.title}: ` + p.rows.map((r) => `${r.label} ${fmt(s, r.value)}`).join(', ');
    return `<svg class="viz viz-panel" viewBox="0 0 ${pw} ${base + 34}" role="img" aria-label="${esc(label)}" id="${id}-p${k}">${parts.join('')}</svg>`;
  });
  return `<div class="viz-multiples" role="group" aria-labelledby="${id}-t"><p class="viz-mtitle" id="${id}-t">${esc(s.title)}</p><p class="viz-sr">${esc(s.desc)}</p>${out.join('')}</div>`;
}

function heat(id: string, s: ChartSpec): string {
  const cols = s.cols!, rows = s.heat!;
  const max = Math.max(1, ...rows.flatMap((r) => r.values));
  const lw = 132, cw = (W - lw) / cols.length, ch = 46, top = 36, h = top + rows.length * ch + 6;
  // sequential: one hue, light to dark (5 steps). Text switches to white on the two darkest steps.
  const steps = ['#dbe9fb', '#a9cbf3', '#6fa6e8', '#2f78cf', '#14509a'];
  const parts = [`<defs><pattern id="${id}-zero" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" class="viz-zero-bg"/><line x1="0" y1="0" x2="0" y2="8" class="viz-zero-line"/></pattern></defs>`];
  cols.forEach((c, j) => parts.push(`<text class="viz-tick" x="${r1(lw + cw * j + cw / 2)}" y="24" text-anchor="middle">${esc(c)}</text>`));
  rows.forEach((r, i) => {
    const y = top + i * ch;
    parts.push(`<text class="viz-label" x="4" y="${y + 30}">${esc(r.label)}</text>`);
    r.values.forEach((v, j) => {
      const x = lw + cw * j;
      const k = v === 0 ? -1 : Math.min(4, Math.floor((v / max) * 4.999));
      const fill = k < 0 ? `url(#${id}-zero)` : steps[k];
      parts.push(`<rect x="${r1(x + 1)}" y="${y + 1}" width="${r1(cw - 2)}" height="${ch - 2}" fill="${fill}" class="viz-cell"><title>${esc(r.label)}, ${esc(cols[j])}: ${esc(fmt(s, v))}</title></rect>`);
      parts.push(`<text class="${k >= 3 ? 'viz-cellv viz-cellv-dark' : 'viz-cellv'}" x="${r1(x + cw / 2)}" y="${y + 30}" text-anchor="middle">${v === 0 ? esc(s.zeroLabel ?? '0') : esc(fmt(s, v))}</text>`);
    });
  });
  return shell(id, s, h, parts.join(''));
}

function table(s: ChartSpec): string {
  let cols: string[], rows: string[][];
  if (s.type === 'line') { cols = ['', ...s.x!]; rows = s.series!.map((se) => [se.name, ...se.values.map((v) => fmt(s, v))]); }
  else if (s.type === 'heat') { cols = ['', ...s.cols!]; rows = s.heat!.map((r) => [r.label, ...r.values.map((v) => fmt(s, v))]); }
  else if (s.type === 'multiples') { cols = ['Panel', 'Item', 'Value']; rows = s.panels!.flatMap((p) => p.rows.map((r) => [p.title, r.label, fmt(s, r.value)])); }
  else if (s.type === 'dotci') { cols = ['', 'Value', '95% interval']; rows = s.rows!.map((r) => [r.label, fmt(s, r.value), `${fmt(s, r.lo!)} to ${fmt(s, r.hi!)}`]); }
  else { cols = ['', 'Value']; rows = s.rows!.map((r) => [r.label + (r.sub ? ` (${r.sub})` : ''), fmt(s, r.value, r.display)]); }
  if (s.target) rows.push([s.target.label, fmt(s, s.target.value)]);
  const head = `<tr>${cols.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr>`;
  const body = rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td data-label="${esc(cols[i])}">${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`)).join('')}</tr>`);
  return `<details class="viz-data"><summary>Show the numbers</summary><table class="viz-table"><thead>${head}</thead><tbody>${body.join('')}</tbody></table></details>`;
}

// The whole figure: chart, caption with status and source, and the table view.
export function chartHtml(name: string, s: ChartSpec, caption: string, link: (url: string) => string): string {
  validateChart(name, s);
  const id = 'chart-' + name;
  const draw = {hbar, vbar, line, dotci, multiples, heat}[s.type];
  const tag = `<span class="tag tag-${s.status}">${TAGS[s.status]}</span>`;
  const src = `<a href="${esc(link(s.source.href))}">${esc(s.source.label)}</a>`;
  return `<figure class="chart" id="${id}">${draw(id, s)}<figcaption>${tag} ${caption ? caption + ' ' : ''}<span class="viz-src">Source: ${src}.</span></figcaption>${table(s)}</figure>`;
}
