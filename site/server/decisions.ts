export type Decision = {
  n: number;
  date: string;
  title: string;
  decision: string;
  why: string;
  considered: string;
  cost: string;
};

const HEADING = /^## D(\d+) · (\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2})?) · (\S.*)$/;
const DECISION_START = /^## D\d/;
const LABEL = /^\*\*([^*]+?)\.\*\*[ \t]*(.*)$/;
const FIELDS: Record<string, 'decision' | 'why' | 'considered' | 'cost'> = {
  decision: 'decision',
  why: 'why',
  considered: 'considered',
  'cost if wrong': 'cost',
};

/**
 * Parse the repo's decision.md.
 *
 * Entries look like `## D12 · 2026-12-21 · title` (or `... 08:45 · title`), followed by
 * `**Decision.**`, `**Why.**`, `**Considered.**` and `**Cost if wrong.**` paragraphs. A missing
 * paragraph is an empty string; other labels (Evidence, Caveat, ...) are ignored. Headings
 * inside code fences are ignored. A malformed heading, a duplicate number or a number lower than
 * an earlier one throws an Error naming the (1-based) line.
 */
export function parseDecisions(markdown: string): Decision[] {
  const lines = markdown.split(/\r?\n/);
  const out: Decision[] = [];
  const firstLine = new Map<number, number>();
  let highest = 0;
  let fenced = false;
  let current: Decision | null = null;
  let field: keyof Decision | null = null;
  let buffer: string[] = [];

  const flush = () => {
    if (current && field) (current[field] as string) = buffer.join('\n').trim();
    buffer = [];
    field = null;
  };

  lines.forEach((line, i) => {
    const lineNo = i + 1;
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      if (field) buffer.push(line);
      return;
    }
    if (fenced) {
      if (field) buffer.push(line);
      return;
    }
    if (DECISION_START.test(line)) {
      flush();
      const m = HEADING.exec(line);
      if (!m) throw new Error(`decision.md line ${lineNo}: malformed decision heading "${line.slice(0, 80)}" (expected "## Dnn · YYYY-MM-DD[ HH:MM] · title")`);
      const n = Number(m[1]);
      const earlier = firstLine.get(n);
      if (earlier !== undefined) throw new Error(`decision.md line ${lineNo}: duplicate decision number D${m[1]} (first used on line ${earlier})`);
      if (n < highest) throw new Error(`decision.md line ${lineNo}: decision number D${m[1]} is lower than an earlier D${String(highest).padStart(2, '0')}; numbers must be ascending`);
      firstLine.set(n, lineNo);
      highest = n;
      current = {n, date: m[2], title: m[3].trim(), decision: '', why: '', considered: '', cost: ''};
      out.push(current);
      return;
    }
    if (!current) return;
    if (/^#{1,6}\s/.test(line) || /^---+\s*$/.test(line)) {
      flush();
      return;
    }
    const label = LABEL.exec(line);
    if (label) {
      flush();
      field = FIELDS[label[1].trim().toLowerCase()] ?? null;
      if (field) buffer.push(label[2]);
      return;
    }
    if (field) buffer.push(line);
  });
  flush();
  return out;
}
