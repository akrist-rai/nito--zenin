// Splits the rendered decision-log page into the text before the table, the table's rows and the text after it,
// so the Svelte component can draw the table (and its theme buttons) itself. The markup is produced by
// decisionListHtml() in generated.ts; this parser accepts exactly that shape and throws on anything else:
//   <div class="declog"><fieldset>..</fieldset>
//     <table class="dec-table"><thead>..</thead><tbody>[design rows]</tbody></table>
//     [<details class="dec-process"><summary>..</summary><table class="dec-table"><thead>..</thead><tbody>[process rows]</tbody></table></details>]
//   </div>
export type DecisionRow = {id: string; themes: string[]; when: string; main: string; cost: string};
export type DecisionLogParts = {before: string; after: string; rows: DecisionRow[]; process: DecisionRow[]; processSummary: string};

const START = '<div class="declog">';
const TABLE = /^<fieldset[\s\S]*?<\/fieldset><table class="dec-table"><thead>[\s\S]*?<\/thead><tbody>([\s\S]*?)<\/tbody><\/table>(?:<details class="dec-process"><summary>([\s\S]*?)<\/summary><table class="dec-table"><thead>[\s\S]*?<\/thead><tbody>([\s\S]*?)<\/tbody><\/table><\/details>)?<\/div>/;
const ROW = /<tr class="dec" id="(D\d+)" data-themes="([^"]*)"><td data-label="ID and date">([\s\S]*?)<\/td><td data-label="Decision">([\s\S]*?)<\/td><td data-label="Cost if wrong">([\s\S]*?)<\/td><\/tr>/g;

function parseRows(tbody: string, where = ''): DecisionRow[] {
  const rows = [...tbody.matchAll(ROW)].map((m) => ({id: m[1], themes: m[2].split(' ').filter(Boolean), when: m[3], main: m[4], cost: m[5]}));
  const trs = (tbody.match(/<tr class="dec"/g) ?? []).length;
  if (rows.length !== trs) throw new Error(`decision log: parsed ${rows.length} of ${trs} rows${where}`);
  return rows;
}

export function splitDecisionLog(html: string): DecisionLogParts {
  const start = html.indexOf(START);
  if (start < 0) throw new Error('decision log: the rendered page has no decision table');
  const m = TABLE.exec(html.slice(start + START.length));
  if (!m) throw new Error('decision log: the rendered page has no decision table in the expected shape');
  const rows = parseRows(m[1]);
  const process = m[3] === undefined ? [] : parseRows(m[3], ' in the folded process table');
  if (!rows.length) throw new Error('decision log: parsed 0 of 0 rows');
  if (m[3] !== undefined && !process.length) throw new Error('decision log: the folded process table has no rows');
  return {before: html.slice(0, start), after: html.slice(start + START.length + m[0].length), rows, process, processSummary: m[2] ?? ''};
}
