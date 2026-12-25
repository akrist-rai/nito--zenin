// When to leave: the words, the bars and the reminder.
import { clock } from './words.js';

const stamp = (seconds) => new Date(seconds * 1000).toISOString().replace(/[-:]|\.\d+/g, '');
const plain = (words) => String(words).replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');
/** Lines of a calendar file hold 75 bytes at most; longer ones go on after a space. */
function fold(line) {
  const out = []; let now = '';
  for (const c of line) { if (new TextEncoder().encode(now + c).length > 73) { out.push(now); now = ' '; } now += c; }
  return [...out, now].join('\r\n');
}

/** A calendar entry that rings ten minutes before it is time to go. */
export function reminder({ at, minutes, from, to, link }, id = crypto.randomUUID(), now = Date.now() / 1000) {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//nito zenin//leave//EN', 'BEGIN:VEVENT', `UID:${id}`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(at)}`, `DTEND:${stamp(at + minutes * 60)}`,
    `SUMMARY:${plain(`Leave for ${to}`)}`, `DESCRIPTION:${plain(`From ${from}, about ${minutes} min.\nCheck the way before you go: ${link}`)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${plain(`Leave for ${to} in 10 minutes`)}`, 'TRIGGER:-PT10M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

/** What to do, in a word for the box and a sentence. */
export function advice({ slots, best, now: free = true }) {
  const than = free ? 'now' : `at ${clock(slots[0].at)}`, go = free ? 'go now' : `leave at ${clock(slots[0].at)}`;
  if (best) return ['if you can wait', `leave at ${clock(best.at)}: about ${best.minutes} min on the road, ${best.saves} less than ${than}.`];
  const [now, ...later] = slots, worst = later.reduce((a, b) => (b.minutes > a.minutes ? b : a), now);
  if (worst.minutes - now.minutes >= 5) return [go, `it gets slower: about ${worst.minutes} min at ${clock(worst.at)}.`];
  return ['go when you like', `about ${now.minutes} min on the road ${than}. waiting saves too little to count on.`];
}

export function arrival({ by, at, minutes, late, there, thin }) {
  const night = thin ? ' few buses run at that hour, so this is a rough guess.' : '';
  if (late) return ['go now', `you would be there at about ${clock(there)}, too close to ${clock(by)} to be sure.${night}`];
  return [`leave at ${clock(at)}`, `about ${minutes} min on the road, with room for a slow day. at least 8 trips in 10 were in time for ${clock(by)} in our tests.${night}`];
}

/** Height of each bar in percent. The shortest trip still has a bar, and small differences stay small. */
export function heights(slots) {
  const top = Math.max(...slots.map((s) => s.minutes));
  return slots.map((s) => Math.round((100 * s.minutes) / top));
}
