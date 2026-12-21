// Pages whose body is generated from a source file, never typed by hand:
//   decision log  <- repository-root decision.md (copied into content/generated/ by tools/sync-decision-log.mjs)
//   data status   <- content/data/data-status.json (written by `python -m india.status_snapshot`)
// Both return Markdown for the renderer in markdown.ts.

export type Decision = {id: string; when: string; title: string; body: string};

const HEADER = /^## (D\d{2,}) · (\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2})?) · (.+)$/;

export function parseDecisions(source: string): {intro: string; entries: Decision[]} {
  const lines = source.replaceAll('\r\n', '\n').split('\n');
  const intro: string[] = [];
  const entries: Decision[] = [];
  let current: Decision | null = null;
  for (const line of lines) {
    const m = line.match(HEADER);
    if (m) {
      current = {id: m[1], when: m[2], title: m[3].trim(), body: ''};
      entries.push(current);
    } else if (current) current.body += line + '\n';
    else intro.push(line);
  }
  const clean = (text: string) => text.split('\n').filter((l) => !/^---+\s*$/.test(l) && !/^# /.test(l)).join('\n').trim();
  return {intro: clean(intro.join('\n')), entries: entries.map((e) => ({...e, body: clean(e.body)}))};
}

// Link "D09" style references to their entries, outside code spans and existing links.
function linkRefs(text: string, ids: Set<string>): string {
  return text.split(/(`[^`]*`|\[[^\]]*\]\([^)]*\))/).map((part, i) =>
    i % 2 ? part : part.replace(/\bD(\d{2,})\b/g, (all) => (ids.has(all) ? `[${all}](#${all})` : all))).join('');
}

export function decisionLogMarkdown(source: string): string {
  const {intro, entries} = parseDecisions(source);
  if (!entries.length) throw new Error('decision.md has no entries in the form "## Dnn · date · title"');
  const ids = new Set(entries.map((e) => e.id));
  const out: string[] = [];
  out.push(intro, '');
  out.push(`${entries.length} entries so far, latest **${entries[entries.length - 1].id}** (${entries[entries.length - 1].when}). New entries are added at the bottom.`, '');
  out.push('## All decisions {#index}', '');
  out.push('| ID | When (IST) | Decision |', '|---|---|---|');
  for (const e of entries) out.push(`| [${e.id}](#${e.id}) | ${e.when} | ${e.title.replaceAll('|', '/')} |`);
  out.push('');
  for (const e of entries) {
    out.push(`## ${e.id} · ${e.when} · ${e.title} {#${e.id}}`, '');
    // Each "**Label.**" line is its own paragraph.
    out.push(linkRefs(e.body, ids).split('\n').map((l) => (/^\*\*/.test(l) ? '\n' + l : l)).join('\n'), '');
  }
  return out.join('\n');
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
