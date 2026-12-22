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
//   heat      cols: [labels], rows: [{label, values}], zeroLabel?, diverging?, rowsTitle?, colsTitle?
// Technical types (numeric axes):
//   xy        series: [{name, tone?, points: [[x, y]], band?: [[x, lo, hi]]}], xlabel, ylabel, xmin?, xmax?, ymin?, ymax?,
//             xlog?, ylog?, step?, dots?, diagonal?, hlines?: [{y, label}], vlines?: [{x, label}]
//   scatter   points: [{x, y, label, tone?, alone?}], xlabel, ylabel, x/y min/max?, path? (joins the non-alone points in order)
//   dumbbell  rows: [{label, a, b, tone?}], aLabel, bLabel, min?, max?
//   bars      cats: [labels], series: [{name, values, tone?}], mode: 'group' | 'stack', max?
//   timeline  start, end, unit?, lanes: [{label, spans?: [{from, to, label, tone?}], marks?: [{at, label}]}]
// A spec written by nito-zenin/tools/export_technical_data.py carries provenance {generated_by, inputs, generated};
// its numbers are pinned by that generated file (listed in numbers.json "generated"), not typed by hand.
// tone: 'accent' (the thing the page is about), 'muted' (a baseline), 'second' (a second plain series), or default.

import {TAGS} from './markdown';

export const CHART_TYPES = ['hbar', 'vbar', 'line', 'dotci', 'multiples', 'heat', 'xy', 'scatter', 'dumbbell', 'bars', 'timeline'] as const;
export type ChartType = (typeof CHART_TYPES)[number];
export const TONES = ['accent', 'muted', 'second', 'main'] as const;
type Tone = 'accent' | 'muted' | 'second' | undefined;
type Row = {label: string; sub?: string; value: number; lo?: number; hi?: number; tone?: Tone; display?: string; note?: string; a?: number; b?: number};
type XYSeries = {name: string; tone?: Tone; points: [number, number][]; band?: [number, number, number][]};
type Point = {x: number; y: number; label: string; tone?: Tone; alone?: boolean};
type Span = {from: number; to: number; label: string; tone?: Tone};
type Lane = {label: string; spans?: Span[]; marks?: {at: number; label: string}[]};
export type Provenance = {generated_by: string; inputs: string[]; generated: string; note?: string};
export type ChartSpec = {
  type: ChartType; title: string; desc: string; unit?: string; digits?: number; status: string;
  source: {label: string; href: string};
  rows?: Row[]; target?: {value: number; label: string}; ref?: {value: number; label: string};
  min?: number; max?: number; x?: string[]; series?: {name: string; values: number[]; tone?: Tone; points?: [number, number][]; band?: [number, number, number][]}[];
  ymin?: number; ymax?: number; ylabel?: string; sparkline?: boolean;
  panels?: {title: string; rows: Row[]}[]; cols?: string[]; heat?: {label: string; values: number[]}[]; zeroLabel?: string;
  from?: string; field?: string; scale?: 'shared' | 'panel';
  diverging?: boolean; rowsTitle?: string; colsTitle?: string;
  xlabel?: string; xmin?: number; xmax?: number; xlog?: boolean; ylog?: boolean; step?: boolean; dots?: boolean; diagonal?: boolean;
  hlines?: {y: number; label: string}[]; vlines?: {x: number; label: string}[]; points?: Point[]; path?: boolean;
  aLabel?: string; bLabel?: string; cats?: string[]; mode?: 'group' | 'stack';
  start?: number; end?: number; lanes?: Lane[];
  provenance?: Provenance;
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
  // tone reaches class names (viz-line-<tone>, viz-band-<tone>, viz-span-<tone>): only the known words, wherever they sit in the spec.
  const tones = (node: unknown, path: string) => {
    if (Array.isArray(node)) node.forEach((n, i) => tones(n, `${path}[${i}]`));
    else if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        if (k === 'tone' && v !== undefined && v !== null && !(TONES as readonly unknown[]).includes(v)) fail(`${path}.tone "${String(v)}" is not one of ${TONES.join(', ')}`);
        else if (k !== 'tone') tones(v, `${path}.${k}`);
      }
    }
  };
  tones(s, 'spec');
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
  if (s.type === 'xy') {
    if (!s.series?.length || s.series.length > 6) fail('needs one to six series');
    if (!s.xlabel || !s.ylabel) fail('needs xlabel and ylabel');
    for (const se of s.series!) {
      if (!se.name || !se.points?.length) fail('a series needs a name and points');
      const pts = se.points!;
      pts.forEach((p) => { if (!Array.isArray(p) || p.length !== 2) fail(`${se.name}: a point is [x, y]`); finite(p[0], se.name + ' x'); finite(p[1], se.name + ' y'); });
      for (let i = 1; i < pts.length; i++) if (pts[i][0] < pts[i - 1][0]) fail(`${se.name}: x must not decrease`);
      se.band?.forEach((b) => { finite(b[0], se.name + ' band x'); finite(b[1], se.name + ' band lo'); finite(b[2], se.name + ' band hi'); if (b[1] > b[2] + 1e-12) fail(`${se.name}: band lo above hi`); });
      if (s.xlog && pts.some((p) => p[0] <= 0)) fail(`${se.name}: a log axis needs positive x`);
      if (s.ylog && pts.some((p) => p[1] <= 0)) fail(`${se.name}: a log axis needs positive y`);
    }
    s.hlines?.forEach((h) => { finite(h.y, 'hline'); if (!h.label) fail('an hline needs a label'); });
    s.vlines?.forEach((v) => { finite(v.x, 'vline'); if (!v.label) fail('a vline needs a label'); });
  }
  if (s.type === 'scatter') {
    if (!s.points?.length) fail('needs points');
    if (!s.xlabel || !s.ylabel) fail('needs xlabel and ylabel');
    s.points!.forEach((p) => { if (!p.label) fail('every point needs a label'); finite(p.x, p.label + ' x'); finite(p.y, p.label + ' y'); });
  }
  if (s.type === 'dumbbell') {
    if (!s.rows?.length || !s.aLabel || !s.bLabel) fail('needs rows, aLabel and bLabel');
    s.rows!.forEach((r) => { if (!r.label) fail('a row needs a label'); finite(r.a, r.label + ' a'); finite(r.b, r.label + ' b'); });
  }
  if (s.type === 'bars') {
    if (!s.cats?.length || !s.series?.length) fail('needs cats and series');
    if (s.mode !== 'group' && s.mode !== 'stack') fail('mode must be "group" or "stack"');
    for (const se of s.series!) { if (se.values?.length !== s.cats!.length) fail(`series ${se.name} length differs from cats`); se.values.forEach((v) => { finite(v, se.name); if (s.mode === 'stack' && v < 0) fail('stacked values must be nonnegative'); }); }
  }
  if (s.type === 'timeline') {
    finite(s.start, 'start'); finite(s.end, 'end');
    if (!(s.end! > s.start!)) fail('end must be after start');
    if (!s.lanes?.length) fail('needs lanes');
    for (const l of s.lanes!) {
      if (!l.label) fail('a lane needs a label');
      l.spans?.forEach((sp) => { finite(sp.from, l.label); finite(sp.to, l.label); if (sp.to < sp.from || sp.from < s.start! || sp.to > s.end!) fail(`${l.label}: span ${sp.label} outside the timeline`); });
      l.marks?.forEach((m) => { finite(m.at, l.label); if (m.at < s.start! || m.at > s.end!) fail(`${l.label}: mark ${m.label} outside the timeline`); });
    }
  }
  if (s.provenance) {
    const p = s.provenance;
    if (!/^nito-zenin\/tools\/export_technical_data\.py (sim|eval|status)$/.test(p.generated_by ?? '') || !p.inputs?.length || !/^\d{4}-\d{2}-\d{2}$/.test(p.generated ?? '')) fail('provenance needs generated_by (the export tool), inputs and a generated date');
  }
}

// Every number a chart draws, so the build can check each against the pinned-numbers registry.
export function chartNumbers(s: ChartSpec): number[] {
  const out: number[] = [];
  const row = (r: Row) => { if (r.value !== undefined) out.push(r.value); if (r.lo !== undefined) out.push(r.lo); if (r.hi !== undefined) out.push(r.hi); };
  s.rows?.forEach(row);
  s.panels?.forEach((p) => p.rows.forEach(row));
  if (s.type !== 'xy') s.series?.forEach((se) => out.push(...se.values));
  s.heat?.forEach((h) => out.push(...h.values));
  if (s.target) out.push(s.target.value);
  if (s.type === 'xy') s.series?.forEach((se) => { (se as XYSeries).points?.forEach((p) => out.push(p[1])); (se as XYSeries).band?.forEach((b) => out.push(b[1], b[2])); });
  s.hlines?.forEach((h) => out.push(h.y));
  s.points?.forEach((p) => out.push(p.x, p.y));
  if (s.type === 'dumbbell') s.rows?.forEach((r) => out.push(r.a!, r.b!));
  if (s.type === 'timeline') s.lanes?.forEach((l) => { l.spans?.forEach((sp) => out.push(sp.from, sp.to)); l.marks?.forEach((m) => out.push(m.at)); });
  return out.filter((n) => n !== undefined);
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
  const div = !!s.diverging;
  const max = Math.max(div ? 1e-9 : 1, ...rows.flatMap((r) => r.values.map((v) => (div ? Math.abs(v) : v))));
  const head = s.colsTitle ? 24 : 0;
  const lw = 132, cw = (W - lw) / cols.length, ch = 46, top = 36 + head, h = top + rows.length * ch + 6;
  // sequential: one hue, light to dark (5 steps). Diverging: orange below zero, blue above, 4 steps a side.
  // Text switches to white on the two darkest steps (bold 20px text, the large-text contrast rule).
  const steps = ['#dbe9fb', '#a9cbf3', '#6fa6e8', '#2f78cf', '#14509a'];
  const neg = ['#fbe3d6', '#f4b892', '#d9733f', '#a63c10'];
  const parts = [`<defs><pattern id="${id}-zero" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" class="viz-zero-bg"/><line x1="0" y1="0" x2="0" y2="8" class="viz-zero-line"/></pattern></defs>`];
  if (s.colsTitle) parts.push(`<text class="viz-tick viz-axtitle" x="${r1(lw + (W - lw) / 2)}" y="18" text-anchor="middle">${esc(s.colsTitle)}</text>`);
  if (s.rowsTitle) parts.push(`<text class="viz-tick viz-axtitle" x="4" y="${24 + head}">${esc(s.rowsTitle)}</text>`);
  cols.forEach((c, j) => parts.push(`<text class="viz-tick" x="${r1(lw + cw * j + cw / 2)}" y="${24 + head}" text-anchor="middle">${esc(c)}</text>`));
  rows.forEach((r, i) => {
    const y = top + i * ch;
    parts.push(`<text class="viz-label" x="4" y="${y + 30}">${esc(r.label)}</text>`);
    r.values.forEach((v, j) => {
      const x = lw + cw * j;
      let fill: string, dark: boolean;
      if (v === 0 && !div) { fill = `url(#${id}-zero)`; dark = false; }
      else if (div && v < 0) { const k = Math.min(3, Math.floor((-v / max) * 3.999)); fill = neg[k]; dark = k >= 3; }
      else if (div) { const k = Math.min(3, Math.floor((v / max) * 3.999)) + 1; fill = steps[k]; dark = k >= 3; }
      else { const k = Math.min(4, Math.floor((v / max) * 4.999)); fill = steps[k]; dark = k >= 3; }
      parts.push(`<rect x="${r1(x + 1)}" y="${y + 1}" width="${r1(cw - 2)}" height="${ch - 2}" fill="${fill}" class="viz-cell"><title>${esc(r.label)}, ${esc(cols[j])}: ${esc(fmt(s, v))}</title></rect>`);
      parts.push(`<text class="${dark ? 'viz-cellv viz-cellv-dark' : 'viz-cellv'}" x="${r1(x + cw / 2)}" y="${y + 30}" text-anchor="middle">${v === 0 && !div ? esc(s.zeroLabel ?? '0') : esc(fmt(s, v))}</text>`);
    });
  });
  return shell(id, s, h, parts.join(''));
}


// ---------------------------------------------------------------------------------------- technical chart types
const CHAR = 11.6; // approximate advance of one 20px mono character in viewBox units
const TCHAR = 10.5; // same for the 17px tick/note font
const tickFmt = (v: number) => {
  const a = Math.abs(v);
  const t = a !== 0 && a < 0.01 ? String(Number(v.toPrecision(2))) : String(Math.round(v * 1000) / 1000);
  return t.replace(/^-/, '−');
};
const SUP: Record<string, string> = {'-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹'};
const logFmt = (v: number) => (v >= 0.001 ? tickFmt(v) : '10' + String(Math.round(Math.log10(v))).split('').map((c) => SUP[c] ?? c).join(''));
function decades(lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) { const v = 10 ** e; if (v >= lo * 0.999 && v <= hi * 1.001) out.push(Number(v.toPrecision(1))); }
  return out;
}
function axisScale(lo: number, hi: number, a: number, b: number, log?: boolean) {
  if (log) { const l0 = Math.log10(lo), l1 = Math.log10(hi); return (v: number) => a + ((Math.log10(Math.max(v, lo * 1e-3)) - l0) / (l1 - l0 || 1)) * (b - a); }
  return (v: number) => a + ((v - lo) / (hi - lo || 1)) * (b - a);
}
// Legend row: a swatch that repeats the mark's dash pattern or shape, and the name. Wraps to the width.
function legendRow(items: {name: string; swatch: (x: number, y: number) => string}[], y0 = 16) {
  const parts: string[] = [];
  let lx = 4, ly = y0;
  for (const it of items) {
    const wdt = 34 + it.name.length * CHAR;
    if (lx + wdt > W && lx > 4) { lx = 4; ly += 26; }
    parts.push(it.swatch(lx, ly - 6) + `<text class="viz-label" x="${lx + 30}" y="${ly}">${esc(it.name)}</text>`);
    lx += wdt + 16;
  }
  return {parts, bottom: items.length ? ly : 0};
}
const lineSwatch = (tone: Tone) => (x: number, y: number) => `<line class="${lineCls(tone)}" x1="${x}" x2="${x + 24}" y1="${y}" y2="${y}"/>`;
const dotSwatch = (tone: Tone, open = false) => (x: number, y: number) => `<circle class="${open ? 'viz-open ' + cls(tone) + '-ring' : cls(tone)}" cx="${x + 12}" cy="${y}" r="6"/>`;

type Frame = {left: number; right: number; top: number; base: number; X: (v: number) => number; Y: (v: number) => number; parts: string[]; h: number};
// Axes, ticks, grid and the axis titles for the numeric chart types.
function frame(id: string, s: ChartSpec, legendBottom: number, xs: number[], ys: number[]): Frame {
  const pad = (lo: number, hi: number) => (hi - lo) * 0.05 || 1;
  let xlo = s.xmin ?? Math.min(...xs), xhi = s.xmax ?? Math.max(...xs);
  let ylo = s.ymin ?? Math.min(...ys), yhi = s.ymax ?? Math.max(...ys);
  if (s.xmin === undefined && !s.xlog) xlo -= pad(xlo, xhi);
  if (s.xmax === undefined && !s.xlog) xhi += pad(xlo, xhi);
  if (s.ymin === undefined && !s.ylog) ylo -= pad(ylo, yhi);
  if (s.ymax === undefined && !s.ylog) yhi += pad(ylo, yhi);
  const yt = s.ylog ? decades(ylo, yhi) : niceTicks(ylo, yhi, 5);
  const yf = s.ylog ? logFmt : tickFmt;
  const left = 14 + Math.max(...yt.map((t) => yf(t).length)) * TCHAR, right = W - 16;
  const top = legendBottom + 46, base = top + 250, h = base + 66;
  const X = axisScale(xlo, xhi, left, right, s.xlog), Y = axisScale(ylo, yhi, base, top, s.ylog);
  const parts: string[] = [`<defs><clipPath id="${id}-clip"><rect x="${left}" y="${top - 2}" width="${right - left}" height="${base - top + 4}"/></clipPath></defs>`];
  for (const t of yt) parts.push(`<line class="viz-grid" x1="${left}" x2="${right}" y1="${r1(Y(t))}" y2="${r1(Y(t))}"/><text class="viz-tick" x="${r1(left - 8)}" y="${r1(Y(t) + 6)}" text-anchor="end">${yf(t)}</text>`);
  const xt = s.xlog ? decades(xlo, xhi) : niceTicks(xlo, xhi, 5);
  xt.forEach((t, i) => {
    const x = X(t);
    const anchor = x - left < 16 ? 'start' : right - x < 16 ? 'end' : 'middle';
    const skip = s.xlog && xt.length > 5 && (xt.length - 1 - i) % 2 === 1;
    parts.push(`<line class="viz-grid" x1="${r1(x)}" x2="${r1(x)}" y1="${top}" y2="${base}"/>${skip ? '' : `<text class="viz-tick" x="${r1(x)}" y="${base + 24}" text-anchor="${anchor}">${s.xlog ? logFmt(t) : tickFmt(t)}</text>`}`);
  });
  parts.push(`<line class="viz-axis" x1="${left}" x2="${right}" y1="${base}" y2="${base}"/><line class="viz-axis" x1="${left}" x2="${left}" y1="${top}" y2="${base}"/>`);
  parts.push(`<text class="viz-tick viz-axtitle" x="4" y="${top - 16}">↑ ${esc(s.ylabel ?? '')}</text>`);
  parts.push(`<text class="viz-tick viz-axtitle" x="${right}" y="${base + 52}" text-anchor="end">${esc(s.xlabel ?? '')} →</text>`);
  return {left, right, top, base, X, Y, parts, h};
}

function xy(id: string, s: ChartSpec): string {
  const series = s.series as unknown as XYSeries[];
  const lg = legendRow(series.map((se) => ({name: se.name, swatch: s.dots ? dotSwatch(se.tone) : lineSwatch(se.tone)})));
  const xs = series.flatMap((se) => se.points.map((p) => p[0])).concat((s.vlines ?? []).map((v) => v.x));
  const ys = series.flatMap((se) => se.points.map((p) => p[1]).concat((se.band ?? []).flatMap((b) => [b[1], b[2]]))).concat((s.hlines ?? []).map((h) => h.y));
  const f = frame(id, s, lg.bottom, xs, ys);
  const {X, Y, left, right, top, base} = f;
  const parts = [...lg.parts, ...f.parts];
  const plot: string[] = [];
  if (s.diagonal) {
    const lo = Math.max(s.xmin ?? Math.min(...xs), s.ymin ?? Math.min(...ys)), hi = Math.min(s.xmax ?? Math.max(...xs), s.ymax ?? Math.max(...ys));
    const pts = Array.from({length: 41}, (_, i) => (s.xlog ? lo * (hi / lo) ** (i / 40) : lo + ((hi - lo) * i) / 40));
    plot.push(`<path class="viz-diag" d="${pts.map((v, i) => `${i ? 'L' : 'M'}${r1(X(v))} ${r1(Y(v))}`).join('')}"><title>Diagonal: no skill (ROC) or perfect calibration (reliability)</title></path>`);
  }
  for (const se of series) if (se.band?.length) {
    const up = se.band.map((b) => `${r1(X(b[0]))} ${r1(Y(b[2]))}`), dn = se.band.slice().reverse().map((b) => `${r1(X(b[0]))} ${r1(Y(b[1]))}`);
    plot.push(`<path class="viz-band viz-band-${se.tone ?? 'main'}" d="M${up.join('L')}L${dn.join('L')}Z"><title>${esc(se.name)}: 95% interval band</title></path>`);
  }
  for (const se of series) {
    const c = lineCls(se.tone);
    const d = se.points.map((p, i) => (i === 0 ? `M${r1(X(p[0]))} ${r1(Y(p[1]))}` : s.step ? `H${r1(X(p[0]))}V${r1(Y(p[1]))}` : `L${r1(X(p[0]))} ${r1(Y(p[1]))}`)).join('');
    const first = se.points[0], last = se.points[se.points.length - 1];
    plot.push(`<path class="${c}" d="${d}"><title>${esc(se.name)}: ${se.points.length} points, x ${tickFmt(first[0])} to ${tickFmt(last[0])}, y ${esc(fmt(s, first[1]))} to ${esc(fmt(s, last[1]))}</title></path>`);
    if (s.dots || se.points.length <= 14) se.points.forEach((p) => plot.push(`<circle class="${c}-dot" cx="${r1(X(p[0]))}" cy="${r1(Y(p[1]))}" r="4.5"><title>${esc(se.name)}, ${tickFmt(p[0])}: ${esc(fmt(s, p[1]))}</title></circle>`));
  }
  parts.push(`<g clip-path="url(#${id}-clip)">${plot.join('')}</g>`);
  const taken: Box[] = [];
  for (const hl of s.hlines ?? []) {
    const y = r1(Y(hl.y)), w = hl.label.length * TCHAR + 8;
    taken.push({x: left + 6, y: y - 24, w, h: 20});
    parts.push(`<line class="viz-target" x1="${left}" x2="${right}" y1="${y}" y2="${y}"><title>${esc(hl.label)}</title></line><text class="viz-tick viz-halo" x="${left + 6}" y="${r1(y - 8)}">${esc(hl.label)}</text>`);
  }
  for (const vl of s.vlines ?? []) {
    const x = r1(X(vl.x)), w = vl.label.length * TCHAR + 8;
    parts.push(`<line class="viz-vline" x1="${x}" x2="${x}" y1="${top}" y2="${base}"><title>${esc(vl.label)}</title></line>`);
    let placed: [number, string, number] | null = null;
    for (let row = 0; row < 6 && !placed; row++) {
      for (const side of ['start', 'end']) {
        const bx = side === 'start' ? x + 5 : x - 5 - w, y = top + 4 + row * 22;
        if (bx < left || bx + w > right + 4) continue;
        const box = {x: bx, y, w, h: 20};
        if (taken.some((b) => hits(b, box))) continue;
        taken.push(box); placed = [side === 'start' ? x + 5 : x - 5, side, y + 15]; break;
      }
    }
    const [tx, anchor, ty] = placed ?? [x + 5, 'start', top + 18];
    parts.push(`<text class="viz-tick viz-halo" x="${r1(tx)}" y="${r1(ty)}" text-anchor="${anchor}">${esc(vl.label)}</text>`);
  }
  return shell(id, s, f.h, parts.join(''));
}

type Box = {x: number; y: number; w: number; h: number};
const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function scatter(id: string, s: ChartSpec): string {
  const pts = s.points!;
  const f = frame(id, s, 0, pts.map((p) => p.x), pts.map((p) => p.y));
  const {X, Y, left, right, top, base} = f;
  const parts = [...f.parts];
  const joined = pts.filter((p) => !p.alone);
  if (s.path && joined.length > 1) parts.push(`<path class="viz-line-main viz-thin" d="${joined.map((p, i) => `${i ? 'L' : 'M'}${r1(X(p.x))} ${r1(Y(p.y))}`).join('')}"/>`);
  const placed: Box[] = pts.map((p) => ({x: X(p.x) - 9, y: Y(p.y) - 9, w: 18, h: 18}));
  for (const p of pts) {
    const cx = X(p.x), cy = Y(p.y);
    parts.push(`<circle class="${cls(p.tone)}${p.alone ? ' viz-alone' : ''}" cx="${r1(cx)}" cy="${r1(cy)}" r="${p.tone === 'accent' ? 8 : 6.5}"><title>${esc(p.label)}: ${esc(s.xlabel ?? 'x')} ${esc(fmt(s, p.x))}, ${esc(s.ylabel ?? 'y')} ${esc(fmt(s, p.y))}</title></circle>`);
  }
  for (const p of pts) {
    const cx = X(p.x), cy = Y(p.y), w = p.label.length * TCHAR + 8, hh = 20;
    // Try the eight positions around the point, then the same directions further out with a leader line.
    const dirs: [number, number, string][] = [[1, 0, 'start'], [-1, 0, 'end'], [0, -1, 'middle'], [0, 1, 'middle'], [1, -1, 'start'], [-1, -1, 'end'], [1, 1, 'start'], [-1, 1, 'end']];
    let pick: [number, number, string, number] | null = null;
    for (const k of [1, 2.4, 3.8, 5.2]) {
      for (const [dx, dy, anchor] of dirs) {
        const ox = cx + dx * 11 * k, oy = cy + (dy < 0 ? -13 * k : dy > 0 ? 26 * k : 6);
        const bx = anchor === 'start' ? ox : anchor === 'end' ? ox - w : ox - w / 2;
        const box = {x: bx, y: oy - 15, w, h: hh};
        if (bx < left + 2 || bx + w > right + 14 || box.y < top - 30 || box.y + hh > base - 2) continue;
        if (placed.some((b) => hits(b, box))) continue;
        pick = [ox, oy, anchor, k]; placed.push(box); break;
      }
      if (pick) break;
    }
    const [tx, ty, anchor, k] = pick ?? [cx + 11, cy + 6, 'start', 1];
    if (k > 1) parts.push(`<line class="viz-leader" x1="${r1(cx)}" y1="${r1(cy)}" x2="${r1(tx)}" y2="${r1(ty - 5)}"/>`);
    parts.push(`<text class="viz-tick viz-halo${p.tone === 'accent' ? ' viz-strong' : ''}" x="${r1(tx)}" y="${r1(ty)}" text-anchor="${anchor}">${esc(p.label)}</text>`);
  }
  return shell(id, s, f.h, parts.join(''));
}

function dumbbell(id: string, s: ChartSpec): string {
  const rows = s.rows!;
  const lg = legendRow([{name: s.aLabel!, swatch: dotSwatch(undefined, true)}, {name: s.bLabel!, swatch: dotSwatch(undefined)}]);
  const all = rows.flatMap((r) => [r.a!, r.b!]);
  const lo = s.min ?? Math.min(...all), hi = s.max ?? Math.max(...all);
  const x0 = 8, x1 = W - 170, X = (v: number) => x0 + ((v - lo) / (hi - lo || 1)) * (x1 - x0);
  const RH = 60, top = lg.bottom + 16, h = top + rows.length * RH + 34;
  const parts = [...lg.parts];
  for (const t of niceTicks(lo, hi)) parts.push(`<line class="viz-grid" x1="${r1(X(t))}" x2="${r1(X(t))}" y1="${top + 22}" y2="${h - 30}"/><text class="viz-tick" x="${r1(X(t))}" y="${h - 8}" text-anchor="middle">${tickFmt(t)}</text>`);
  rows.forEach((r, i) => {
    const y = top + i * RH, cy = y + 40, c = cls(r.tone);
    parts.push(`<text class="viz-label viz-halo" x="${x0}" y="${y + 18}">${esc(r.label)}</text>`);
    parts.push(`<line class="viz-db" x1="${r1(X(r.a!))}" x2="${r1(X(r.b!))}" y1="${cy}" y2="${cy}"/>`);
    parts.push(`<circle class="viz-open ${c}-ring" cx="${r1(X(r.a!))}" cy="${cy}" r="7"><title>${esc(r.label)}, ${esc(s.aLabel!)}: ${esc(fmt(s, r.a!))}</title></circle>`);
    parts.push(`<circle class="${c}" cx="${r1(X(r.b!))}" cy="${cy}" r="7"><title>${esc(r.label)}, ${esc(s.bLabel!)}: ${esc(fmt(s, r.b!))}</title></circle>`);
    parts.push(`<text class="viz-value" x="${x1 + 16}" y="${cy - 2}">${esc(fmt(s, r.b!))}</text><text class="viz-note" x="${x1 + 16}" y="${cy + 18}">from ${esc(fmt(s, r.a!))}</text>`);
  });
  return shell(id, s, h, parts.join(''));
}

function bars(id: string, s: ChartSpec): string {
  const cats = s.cats!, series = s.series!, stack = s.mode === 'stack';
  const lg = legendRow(series.map((se) => ({name: se.name, swatch: (x: number, y: number) => `<rect class="${cls(se.tone)}" x="${x}" y="${y - 8}" width="24" height="16" rx="2"/>`})));
  const totals = cats.map((_, j) => series.reduce((a, se) => a + se.values[j], 0));
  const max = s.max ?? (stack ? Math.max(...totals) : Math.max(...series.flatMap((se) => se.values))) * 1.04;
  const x0 = 4, x1 = W - 96, X = (v: number) => x0 + (Math.max(0, v) / (max || 1)) * (x1 - x0);
  const bh = stack ? 26 : 16, gap = 4, block = stack ? bh : series.length * (bh + gap) - gap;
  const RH = 30 + block + 18, top = lg.bottom + 16, h = top + cats.length * RH;
  const parts = [...lg.parts];
  cats.forEach((cat, j) => {
    const y = top + j * RH;
    parts.push(`<text class="viz-label" x="${x0}" y="${y + 20}">${esc(cat)}</text>`);
    if (stack) {
      let acc = 0;
      series.forEach((se) => {
        const v = se.values[j], a = X(acc), b = X(acc + v);
        parts.push(`<rect class="${cls(se.tone)} viz-seg" x="${r1(a)}" y="${y + 30}" width="${r1(Math.max(b - a, 0))}" height="${bh}"><title>${esc(cat)}, ${esc(se.name)}: ${esc(fmt(s, v))}</title></rect>`);
        acc += v;
      });
      parts.push(`<text class="viz-value" x="${r1(X(acc) + 8)}" y="${y + 30 + bh - 6}">${esc(fmt(s, acc))}</text>`);
    } else {
      series.forEach((se, k) => {
        const v = se.values[j], yy = y + 30 + k * (bh + gap);
        parts.push(`<rect class="${cls(se.tone)}" x="${x0}" y="${yy}" width="${r1(Math.max(X(v) - x0, 2))}" height="${bh}" rx="2"><title>${esc(cat)}, ${esc(se.name)}: ${esc(fmt(s, v))}</title></rect><text class="viz-tick" x="${r1(X(v) + 6)}" y="${yy + bh - 2}">${esc(fmt(s, v))}</text>`);
      });
    }
  });
  return shell(id, s, h, parts.join(''));
}

function timeline(id: string, s: ChartSpec): string {
  const lanes = s.lanes!, lo = s.start!, hi = s.end!;
  const x0 = 6, x1 = W - 12, X = (v: number) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0);
  const parts: string[] = [];
  const ticks = niceTicks(lo, hi, 6);
  for (const t of ticks) parts.push(`<text class="viz-tick" x="${r1(X(t))}" y="18" text-anchor="${X(t) - x0 < 12 ? 'start' : x1 - X(t) < 12 ? 'end' : 'middle'}">${tickFmt(t)}</text>`); // the unit goes under the last lane, so it never collides with a tick
  let y = 30;
  for (const lane of lanes) {
    parts.push(`<text class="viz-label" x="${x0}" y="${y + 20}">${esc(lane.label)}</text>`);
    const sy = y + 30, sh = 30;
    parts.push(`<line class="viz-axis" x1="${x0}" x2="${x1}" y1="${sy + sh / 2}" y2="${sy + sh / 2}"/>`);
    for (const t of ticks) parts.push(`<line class="viz-grid" x1="${r1(X(t))}" x2="${r1(X(t))}" y1="${sy - 4}" y2="${sy + sh + 4}"/>`);
    for (const sp of lane.spans ?? []) {
      const a = X(sp.from), b = X(sp.to), w = Math.max(b - a, 3), tone = sp.tone ?? 'main';
      parts.push(`<rect class="viz-span viz-span-${tone}" x="${r1(a)}" y="${sy}" width="${r1(w)}" height="${sh}" rx="3"><title>${esc(sp.label)}: ${tickFmt(sp.from)} to ${tickFmt(sp.to)}${s.unit ? ' ' + esc(s.unit) : ''}</title></rect>`);
      if (sp.label.length * TCHAR + 8 < w) parts.push(`<text class="viz-tick viz-spantext" x="${r1(a + w / 2)}" y="${sy + 21}" text-anchor="middle">${esc(sp.label)}</text>`);
    }
    const placed: Box[] = [];
    let rows = 0;
    for (const m of lane.marks ?? []) {
      const x = X(m.at), w = m.label.length * TCHAR + 6;
      parts.push(`<path class="viz-mark" d="M${r1(x)} ${sy - 6}V${sy + sh + 6}M${r1(x - 6)} ${sy - 10}L${r1(x)} ${sy - 3}L${r1(x + 6)} ${sy - 10}Z"><title>${esc(m.label)}: ${tickFmt(m.at)}${s.unit ? ' ' + esc(s.unit) : ''}</title></path>`);
      const anchor = x - w / 2 < x0 ? 'start' : x + w / 2 > x1 ? 'end' : 'middle';
      const bx = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
      let k = 0;
      while (placed.some((b) => hits(b, {x: bx, y: sy + sh + 8 + k * 21, w, h: 19}))) k++;
      placed.push({x: bx, y: sy + sh + 8 + k * 21, w, h: 19});
      rows = Math.max(rows, k + 1);
      parts.push(`<text class="viz-tick viz-halo" x="${r1(x)}" y="${sy + sh + 24 + k * 21}" text-anchor="${anchor}">${esc(m.label)}</text>`);
    }
    y = sy + sh + 14 + rows * 21 + 10;
  }
  if (s.unit) { parts.push(`<text class="viz-tick" x="${x1}" y="${y + 14}" text-anchor="end">${esc(s.unit)} →</text>`); y += 22; }
  return shell(id, s, y + 4, parts.join(''));
}

function table(s: ChartSpec): string {
  let cols: string[], rows: string[][];
  if (s.type === 'xy') { cols = ['Series', s.xlabel ?? 'x', s.ylabel ?? 'y', '95% band']; rows = (s.series as unknown as XYSeries[]).flatMap((se) => se.points.map((p) => { const b = se.band?.find((q) => q[0] === p[0]); return [se.name, tickFmt(p[0]), fmt(s, p[1]), b ? `${fmt(s, b[1])} to ${fmt(s, b[2])}` : '']; })); if (!rows.some((r) => r[3])) { cols = cols.slice(0, 3); rows = rows.map((r) => r.slice(0, 3)); } }
  else if (s.type === 'scatter') { cols = ['', s.xlabel ?? 'x', s.ylabel ?? 'y']; rows = s.points!.map((p) => [p.label, fmt(s, p.x), fmt(s, p.y)]); }
  else if (s.type === 'dumbbell') { cols = ['', s.aLabel!, s.bLabel!]; rows = s.rows!.map((r) => [r.label, fmt(s, r.a!), fmt(s, r.b!)]); }
  else if (s.type === 'bars') { cols = ['', ...s.series!.map((se) => se.name), ...(s.mode === 'stack' ? ['Total'] : [])]; rows = s.cats!.map((c, j) => [c, ...s.series!.map((se) => fmt(s, se.values[j])), ...(s.mode === 'stack' ? [fmt(s, s.series!.reduce((a, se) => a + se.values[j], 0))] : [])]); }
  else if (s.type === 'timeline') { cols = ['Lane', 'Item', 'From', 'To']; rows = s.lanes!.flatMap((l) => [...(l.spans ?? []).map((sp) => [l.label, sp.label, tickFmt(sp.from), tickFmt(sp.to)]), ...(l.marks ?? []).map((m) => [l.label, m.label, tickFmt(m.at), ''])]); }
  else if (s.type === 'line') { cols = ['', ...s.x!]; rows = s.series!.map((se) => [se.name, ...se.values.map((v) => fmt(s, v))]); }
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
  const draw = {hbar, vbar, line, dotci, multiples, heat, xy, scatter, dumbbell, bars, timeline}[s.type];
  const tag = `<span class="tag tag-${s.status}">${TAGS[s.status]}</span>`;
  const src = `<a href="${esc(link(s.source.href))}">${esc(s.source.label)}</a>`;
  return `<figure class="chart" id="${id}">${draw(id, s)}<figcaption>${tag} ${caption ? caption + ' ' : ''}<span class="viz-src">Source: ${src}.</span></figcaption>${table(s)}</figure>`;
}
