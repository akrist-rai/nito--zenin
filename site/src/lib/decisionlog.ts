// Splits the rendered decision-log page into the text before the table, the table's rows and the text after it,
// so the Svelte component can draw the table (and its theme buttons) itself. The rows are produced by
// decisionListHtml() in generated.ts; this parser accepts exactly that shape and throws on anything else.
export type DecisionRow = {id: string; themes: string[]; when: string; main: string; cost: string};
export type DecisionLogParts = {before: string; after: string; rows: DecisionRow[]};

const START = '<div class="declog">';
const TABLE_END = '</tbody></table></div>';
const ROW = /<tr class="dec" id="(D\d+)" data-themes="([^"]*)"><td data-label="ID and date">([\s\S]*?)<\/td><td data-label="Decision">([\s\S]*?)<\/td><td data-label="Cost if wrong">([\s\S]*?)<\/td><\/tr>/g;

export function splitDecisionLog(html: string): DecisionLogParts {
  const start = html.indexOf(START);
  const end = html.indexOf(TABLE_END, start);
  if (start < 0 || end < 0) throw new Error('decision log: the rendered page has no decision table');
  const table = html.slice(start, end + TABLE_END.length);
  const rows = [...table.matchAll(ROW)].map((m) => ({id: m[1], themes: m[2].split(' ').filter(Boolean), when: m[3], main: m[4], cost: m[5]}));
  const trs = (table.match(/<tr class="dec"/g) ?? []).length;
  if (!rows.length || rows.length !== trs) throw new Error(`decision log: parsed ${rows.length} of ${trs} rows`);
  return {before: html.slice(0, start), after: html.slice(end + TABLE_END.length), rows};
}
