import { expect, test } from 'bun:test';
import { advice, arrival, heights, reminder } from './leave.js';

const SIX = Date.UTC(2026, 11, 23, 12, 30) / 1000; // 18:00 in India
const day = (...m) => m.map((minutes, i) => ({ at: SIX + i * 900, minutes }));

test('it says when to leave, or that waiting is not worth it', () => {
  expect(advice({ slots: day(49, 40), best: { at: SIX + 900, minutes: 40, saves: 9 } })).toEqual(['if you can wait', 'leave at 18:15: about 40 min on the road, 9 less than now.']);
  expect(advice({ slots: day(30, 34, 41), best: null })).toEqual(['go now', 'it gets slower: about 41 min at 18:30.']);
  expect(advice({ slots: day(30, 31, 29), best: null })[0]).toBe('go when you like');
  expect(advice({ slots: day(30), best: null })[0]).toBe('go when you like');
});

test('someone who is free later is told about that time, not about now', () => {
  expect(advice({ slots: day(49, 40), best: { at: SIX + 900, minutes: 40, saves: 9 }, now: false })[1]).toContain('9 less than at 18:00');
  expect(advice({ slots: day(30, 41), best: null, now: false })[0]).toBe('leave at 18:00');
});

test('for an arrival it says what the time stands on, and when it is too late', () => {
  const s = { by: SIX + 3600, at: SIX, minutes: 40, late: false, there: SIX + 2400, thin: false };
  expect(arrival(s)[0]).toBe('leave at 18:00'); expect(arrival(s)[1]).toContain('8 trips in 10 were in time for 19:00');
  expect(arrival({ ...s, late: true })).toEqual(['go now', 'you would be there at about 18:40, too close to 19:00 to be sure.']);
  expect(arrival({ ...s, thin: true })[1]).toContain('rough guess');
});

test('the reminder is a calendar file that rings ten minutes before', () => {
  const file = reminder({ at: SIX, minutes: 40, from: 'Silk Board, HSR', to: 'ಬೆಂಗಳೂರು ಅರಮನೆ; '.repeat(6), link: 'https://a.b/map/#x=1,2' }, 'one', SIX), lines = file.split('\r\n');
  expect(lines[0]).toBe('BEGIN:VCALENDAR'); expect(file).toContain('DTSTART:20261223T123000Z'); expect(file).toContain('DTEND:20261223T131000Z'); expect(file).toContain('TRIGGER:-PT10M');
  expect(lines.every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  expect(file.replace(/\r\n /g, '')).toContain('Silk Board\\, HSR'); expect(file.replace(/\r\n /g, '')).toContain('\\;');
});

test('bars start at nothing, so half the time is half the bar', () => {
  expect(heights(day(40, 20, 30))).toEqual([100, 50, 75]);
});
