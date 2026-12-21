// Pages whose body is generated from a source file, never typed by hand:
//   decision log  <- repository-root decision.md (copied into content/generated/ by tools/sync-decision-log.mjs)
//   data status   <- content/data/data-status.json (written by `python -m india.status_snapshot`)
// Both return Markdown for the renderer in markdown.ts.

import {inline, type RenderOptions} from './markdown';

export const THEMES = ['data', 'detector', 'routing', 'forecasting', 'site', 'process'] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_LABELS: Record<Theme, string> = {
  data: 'Data collection', detector: 'Detector', routing: 'Routing and coordination',
  forecasting: 'Forecasting', site: 'This site', process: 'Process',
};

export type Decision = {id: string; when: string; title: string; body: string; themes: Theme[]};

// Keyword fallback for an entry with no [tag] in its title and no row in decision-themes.json.
const KEYWORDS: [Theme, RegExp][] = [
  ['detector', /detector|cusum|false.alarm|avoidance monitor/i],
  ['forecasting', /forecast|st-mamba|metr-la|risk head|combiner/i],
  ['routing', /baseline|softmax|logit|herd|allocat|split|coordinat|route lab/i],
  ['data', /collector|archive|snapshot|feed|pairs|city data|cloud/i],
  ['site', /site|page|documentation|docs|guide|decision log/i],
];

export function themesFor(id: string, title: string, body: string, table: Record<string, string[]>): {themes: Theme[]; title: string} {
  const tagged = title.match(/^\[([a-z, ]+)\]\s*(.+)$/);
  const valid = (list: string[]) => list.filter((t): t is Theme => (THEMES as readonly string[]).includes(t));
  if (tagged) {
    const themes = valid(tagged[1].split(',').map((t) => t.trim()));
    if (themes.length) return {themes, title: tagged[2].trim()};
  }
  if (table[id]?.length) return {themes: valid(table[id]), title};
  const themes = KEYWORDS.filter(([, re]) => re.test(title) || re.test(body.split('\n').slice(0, 2).join(' '))).map(([t]) => t);
  return {themes: themes.length ? themes.slice(0, 2) : ['process'], title};
}

const HEADER = /^## (D\d{2,}) · (\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2})?) · (.+)$/;

export function parseDecisions(source: string, table: Record<string, string[]> = {}): {intro: string; entries: Decision[]} {
  const lines = source.replaceAll('\r\n', '\n').split('\n');
  const intro: string[] = [];
  const entries: Decision[] = [];
  let current: Decision | null = null;
  for (const line of lines) {
    const m = line.match(HEADER);
    if (m) {
      current = {id: m[1], when: m[2], title: m[3].trim(), body: '', themes: []};
      entries.push(current);
    } else if (current) current.body += line + '\n';
    else intro.push(line);
  }
  // Two agents once wrote D33 at the same time: ids must be unique and strictly ascending.
  entries.reduce((prev, e) => {
    const n = Number(e.id.slice(1));
    if (n <= prev) throw new Error(`decision.md: ${e.id} is ${n === prev ? 'a duplicate' : 'out of order'} (after D${String(prev).padStart(2, '0')}); numbers must be unique and ascending`);
    return n;
  }, 0);
  const clean = (text: string) => text.split('\n').filter((l) => !/^---+\s*$/.test(l) && !/^# /.test(l)).join('\n').trim();
  return {
    intro: clean(intro.join('\n')),
    entries: entries.map((e) => {
      const body = clean(e.body);
      const t = themesFor(e.id, e.title, body, table);
      return {...e, body, title: t.title, themes: t.themes};
    }),
  };
}

// Link "D09" style references to their entries, outside code spans and existing links.
function linkRefs(text: string, ids: Set<string>): string {
  return text.split(/(`[^`]*`|\[[^\]]*\]\([^)]*\))/).map((part, i) =>
    i % 2 ? part : part.replace(/\bD(\d{2,})\b/g, (all) => (ids.has(all) ? `[${all}](#${all})` : all))).join('');
}

// "**Label.** text" paragraphs of one entry, in order. Text before the first label is kept as 'Note'.
export function entryFields(body: string): {label: string; text: string}[] {
  const out: {label: string; text: string}[] = [];
  for (const line of body.split('\n')) {
    const m = line.match(/^\*\*([^*]+?)\.\*\*\s*(.*)$/);
    if (m) out.push({label: m[1], text: m[2]});
    else if (line.trim()) {
      if (!out.length) out.push({label: 'Note', text: ''});
      out[out.length - 1].text += (out[out.length - 1].text ? ' ' : '') + line.trim();
    }
  }
  return out;
}

// One short line a reader can scan: the first sentence of "Decision.", at most 220 characters.
export function summaryLine(body: string): string {
  const text = entryFields(body).find((f) => f.label === 'Decision')?.text ?? '';
  const first = text.match(/^(.+?[.!?])(?=\s+[A-Z`"(]|$)/)?.[1] ?? text;
  if (first.length <= 220) return first;
  return first.slice(0, 217).replace(/\s+\S*$/, '') + '…';
}

// The log is written for the team; the public page must not carry a personal account name or a machine path.
// Redaction happens only when rendering. decision.md itself is never edited.
const REDACTIONS: [RegExp, string][] = [
  [/`?akrist-rai\/nito-zenin-collector`?/g, 'the private collector repository'],
  [/akrist-rai\/[\w.-]+/g, 'a private repository'],
  [/\/(?:run\/media|home)\/[^\s`'")]+/g, '(a local path)'],
];
export const redact = (text: string): string => REDACTIONS.reduce((t, [re, to]) => t.replace(re, to), text);

const attr = (s: string) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

// The decision table: one row per entry, a stable anchor (#D36), a one-line summary, the reasoning folded
// away, a "Cost if wrong" column, and CSS-only radio filters by theme (no script, works from the keyboard).
export type DecisionKind = 'design' | 'process';
export function decisionListHtml(source: string, o: RenderOptions, table: Record<string, string[]> = {}, kinds?: Record<string, DecisionKind>): string {
  const {entries} = parseDecisions(source, table);
  if (kinds) for (const e of entries) if (kinds[e.id] !== 'design' && kinds[e.id] !== 'process') throw new Error(`${e.id} has no kind (design or process) in content/data/decision-kinds.json`);
  const ids = new Set(entries.map((e) => e.id));
  const counts = new Map<Theme, number>();
  for (const e of entries) for (const t of e.themes) counts.set(t, (counts.get(t) ?? 0) + 1);
  const shown = THEMES.filter((t) => counts.get(t));
  const radio = (id: string, label: string, checked = false) =>
    `<span class="dec-opt"><input type="radio" name="dec-theme" id="dec-${id}"${checked ? ' checked' : ''}><label for="dec-${id}">${label}</label></span>`;
  const row = (e: Decision) => {
    const f = entryFields(e.body);
    const text = (label: string) => f.find((x) => x.label === label)?.text;
    const md = (t: string) => inline(linkRefs(redact(t), ids), o);
    const fold = f.filter((x) => x.label !== 'Decision' && x.label !== 'Cost if wrong' && x.text)
      .map((x) => `<p><strong>${attr(x.label)}.</strong> ${md(x.text)}</p>`).join('');
    const full = text('Decision') ? `<p><strong>Decision.</strong> ${md(text('Decision') as string)}</p>` : '';
    const chips = e.themes.map((t) => `<span class="dec-theme">${THEME_LABELS[t]}</span>`).join(' ');
    return `<tr class="dec" id="${e.id}" data-themes="${e.themes.join(' ')}">`
      + `<td data-label="ID and date"><a class="dec-id" href="#${e.id}">${e.id}</a><br><time datetime="${e.when.slice(0, 10)}">${e.when}</time></td>`
      + `<td data-label="Decision"><strong class="dec-title">${md(e.title)}</strong><br><span class="dec-sum">${md(summaryLine(e.body))}</span><div class="dec-chips">${chips}</div>`
      + `<details><summary>Full entry: decision, why, what else was considered</summary>${full}${fold}</details></td>`
      + `<td data-label="Cost if wrong">${text('Cost if wrong') ? md(text('Cost if wrong') as string) : 'Not stated.'}</td></tr>`;
  };
  const head = '<thead><tr><th scope="col">ID and date (IST)</th><th scope="col">Decision</th><th scope="col">Cost if wrong</th></tr></thead>';
  const design = kinds ? entries.filter((e) => kinds[e.id] === 'design') : entries;
  const process = kinds ? entries.filter((e) => kinds[e.id] === 'process') : [];
  // Process entries (how the work was run) stay in the journal but are folded away by default.
  const folded = process.length
    ? `<details class="dec-process"><summary>${process.length} process entries (how the work was run), folded</summary><table class="dec-table">${head}<tbody>${process.map(row).join('')}</tbody></table></details>`
    : '';
  return `<div class="declog"><fieldset class="dec-filter"><legend>Filter by theme</legend>${radio('all', `All (${entries.length})`, true)}`
    + shown.map((t) => radio(t, `${THEME_LABELS[t]} (${counts.get(t)})`)).join('')
    + `</fieldset><table class="dec-table">${head}<tbody>${design.map(row).join('')}</tbody></table>${folded}</div>`;
}

export function decisionLogMarkdown(source: string): string {
  const {intro, entries} = parseDecisions(source);
  if (!entries.length) throw new Error('decision.md has no entries in the form "## Dnn · date · title"');
  const last = entries[entries.length - 1];
  return [
    ':::callout note | About this journal', intro, ':::', '',
    `${entries.length} entries so far, latest **${last.id}** (${last.when}). New entries are added at the bottom. Each row has a stable link (for example \`#${last.id}\`), a one-line summary, the cost if the decision was wrong, and a folded full entry. Use the theme filter to read one thread at a time.`, '',
    '## All decisions {#index}', '',
    '::decisionlog', '',
  ].join('\n');
}

export type CityStatus = {
  city: string; snapshots: number; first_source: string | null; last_source: string | null; usable_pairs: number;
  pairs_by_day_part: number[]; days: number; has_weekday: boolean; has_weekend: boolean; tier: number;
};
export type DataStatus = {schema: number; generated_at: string; required_pairs: number; day_parts: string[]; cities: CityStatus[]};

const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const when = (iso: string | null) => (iso ? iso.replace('T', ' ').replace(/\+05:30$/, '') : '–');

export function dataStatusMarkdown(d: DataStatus): string {
  if (d.schema !== 1) throw new Error('Unknown data-status schema ' + d.schema);
  const out: string[] = [];
  out.push(`Counts below were taken on **${when(d.generated_at)} IST** from the saved archive. They are a snapshot, not a live feed: the collector keeps running, so today's numbers are higher.`, '');
  out.push('## Hourly pairs per city {#pairs}', '');
  out.push(`| City | Snapshots | Usable pairs | Needed | Distinct days | Weekday and weekend | Tier |`, '|---|---|---|---|---|---|---|');
  for (const c of d.cities) {
    out.push(`| ${title(c.city)} | ${c.snapshots} | ${c.usable_pairs} | ${d.required_pairs} (${Math.round((100 * c.usable_pairs) / d.required_pairs)}% there) | ${c.days} | ${c.has_weekday && c.has_weekend ? 'both' : 'missing one'} | ${c.tier} |`);
  }
  out.push('');
  out.push('## Which hours of the day are covered {#day-parts}', '');
  out.push('Usable pairs by the Indian clock time of the earlier snapshot. A zero means no pair exists for that part of the day, so nothing there can be tested.', '');
  out.push(`| City | ${d.day_parts.join(' | ')} |`, `|---|${d.day_parts.map(() => '---').join('|')}|`);
  for (const c of d.cities) out.push(`| ${title(c.city)} | ${c.pairs_by_day_part.map((n) => (n === 0 ? '**0**' : String(n))).join(' | ')} |`);
  out.push('');
  out.push('## Collection window {#window}', '');
  out.push('| City | First source time (IST) | Latest source time (IST) |', '|---|---|---|');
  for (const c of d.cities) out.push(`| ${title(c.city)} | ${when(c.first_source)} | ${when(c.last_source)} |`);
  out.push('');
  return out.join('\n');
}
