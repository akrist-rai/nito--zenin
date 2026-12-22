import {describe, expect, test} from 'bun:test';
import {splitDecisionLog} from '../src/lib/decisionlog';

const row = (id: string, themes: string) => `<tr class="dec" id="${id}" data-themes="${themes}"><td data-label="ID and date"><a class="dec-id" href="#${id}">${id}</a></td><td data-label="Decision"><strong>t ${id}</strong></td><td data-label="Cost if wrong">cost</td></tr>`;
const page = (rows: string) => `<p>before</p><div class="declog"><fieldset></fieldset><table class="dec-table"><thead></thead><tbody>${rows}</tbody></table></div><p>after</p>`;

describe('splitDecisionLog', () => {
  test('returns the text around the table and one entry per row', () => {
    const r = splitDecisionLog(page(row('D01', 'data') + row('D02', 'site process')));
    expect(r.before).toBe('<p>before</p>');
    expect(r.after).toBe('<p>after</p>');
    expect(r.rows.map((x) => [x.id, x.themes])).toEqual([['D01', ['data']], ['D02', ['site', 'process']]]);
    expect(r.rows[0].main).toBe('<strong>t D01</strong>');
    expect(r.rows[0].cost).toBe('cost');
  });

  test('throws when there is no table or a row has an unexpected shape', () => {
    expect(() => splitDecisionLog('<p>no table</p>')).toThrow(/no decision table/);
    expect(() => splitDecisionLog(page(row('D01', 'data') + '<tr class="dec" id="D02"><td>odd</td></tr>'))).toThrow(/parsed 1 of 2 rows/);
  });
});

import {chooseTheme, foldIsOpen, foldStart, foldToggled, revealRow} from '../src/lib/decisionlog';

describe('the process fold', () => {
  test('is closed at the start, opened by a filter that matches process rows, and closed again by the next choice', () => {
    expect(foldIsOpen(foldStart, 13)).toBe(false);
    let s = chooseTheme(foldStart, 'process');
    expect(foldIsOpen(s, 13)).toBe(true);
    // the browser reports the toggle the filter caused: that is not the reader's choice and must not stick
    s = foldToggled(s, true, 13);
    expect(s.userOpen).toBe(false);
    s = chooseTheme(s, 'all');
    expect(foldIsOpen(s, 13)).toBe(false);
    // a theme with no process rows leaves the fold as it was
    expect(foldIsOpen(chooseTheme(foldStart, 'data'), 0)).toBe(false);
  });
  test('a reader who opens the fold keeps it open until they choose a theme; a link to a process row opens it', () => {
    let s = foldToggled(foldStart, true, 13);
    expect(foldIsOpen(s, 13)).toBe(true);
    s = chooseTheme(s, 'all');
    expect(foldIsOpen(s, 13)).toBe(false);
    s = revealRow(chooseTheme(foldStart, 'data'), true);
    expect(s.active).toBe('all');
    expect(foldIsOpen(s, 13)).toBe(true);
    expect(foldIsOpen(revealRow(foldStart, false), 13)).toBe(false);
  });
});
