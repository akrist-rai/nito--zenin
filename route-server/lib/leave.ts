// When to leave: the same trip at different times of the day, and which of them to suggest.
// The numbers here come from replaying about 22,000 trips on days the hourly pattern had not seen (experiments/leave_time.py).
import type { Graph, Spot } from './graph.ts';
import { quickest, type Cost } from './search.ts';

const MINUTE = 60, HOUR = 3600, INDIA = 5.5 * HOUR;
/** Leaving later saves about 0.7 of what the pattern promises, so only that much is shown. */
export const KEEPS = 0.7;
/** Promises below this were too often wrong. */
export const LEAST = 5 * MINUTE;
/** Waiting has a small price, half an hour for one minute on the road, so that of two good times the earlier one wins. Our choice, not measured.
    Whether the wait is worth it is for the traveller to say: the page writes "if you can wait". */
const PATIENCE = 1 / 30;
/** Times this close to the best one are as good, and the suggestions are shared out over them. */
const CLOSE = 2 * MINUTE;
/** Room for an arrival. One trip in ten took longer than this times the pattern. Set on earlier days it held for 80 to 92% of the trips of the last two days,
    so the page promises 8 in 10. */
export const SLACK: Record<string, number> = { bengaluru: 1.12, chennai: 1.16, delhi: 1.21, hyderabad: 1.27, mumbai: 1.18 };
const SLACKEST = 1.27, AHEAD = 4 * HOUR;

export type Slot = { at: number; cost: number };
const hour = (at: number) => (((at + INDIA) / HOUR) % 24 + 24) % 24;
/** Between midnight and five hardly a bus runs, so there is no pattern to stand on. */
export const known = (at: number) => hour(at) >= 5;

/** Now, and then every `step` seconds on the clock for four hours. */
export function times(now: number, step: number): number[] {
  const out = [now];
  for (let t = Math.ceil((now + step / 2) / step) * step; t <= now + AHEAD; t += step) if (known(t)) out.push(t);
  return out;
}

export function slots(g: Graph, cost: Cost, start: Spot, end: Spot, at: number[], floor: number): Slot[] {
  const out: Slot[] = [];
  for (const t of at) { const way = quickest(g, cost, start, end, t, floor); if (way) out.push({ at: t, cost: way.cost }); }
  return out;
}

/** The seconds to show: a later time is only believed in part. */
export const believed = (first: Slot, s: Slot) => first.cost - KEEPS * (first.cost - s.cost);

/** The time to suggest, or null when going now is as good. given: how often a time was suggested before.
    If everyone got the same time, that time would be the next rush. */
export function suggest([first, ...later]: Slot[], given: (at: number) => number, dice = Math.random): Slot | null {
  if (!first) return null;
  const gain = (s: Slot) => first.cost - believed(first, s) - PATIENCE * (s.at - first.at);
  const fit = later.filter((s) => first.cost - s.cost >= LEAST && gain(s) > 0);
  if (!fit.length) return null;
  const best = Math.max(...fit.map(gain)), good = fit.filter((s) => gain(s) >= best - CLOSE), least = Math.min(...good.map((s) => given(s.at))), free = good.filter((s) => given(s.at) === least);
  return free[Math.min(free.length - 1, Math.floor(dice() * free.length))];
}

/** "09:30" as the next time the clock in India shows it. Null when it is not a time. */
export function next(words: unknown, now: number): number | null {
  const m = typeof words === 'string' && /^([01]\d|2[0-3]):([0-5]\d)$/.exec(words);
  if (!m) return null;
  const t = Math.floor((now + INDIA) / (24 * HOUR)) * 24 * HOUR - INDIA + Number(m[1]) * HOUR + Number(m[2]) * MINUTE;
  return t > now ? t : t + 24 * HOUR;
}

/** The latest time to leave, on the five minutes, that leaves this much room. It may lie in the past. */
export function latest(g: Graph, cost: Cost, start: Spot, end: Spot, by: number, slack: number, floor: number): Slot | null {
  const step = 5 * MINUTE;
  let way = quickest(g, cost, start, end, by - HOUR, floor);
  if (!way) return null;
  let at = Math.floor((by - way.cost * slack * 0.6) / step) * step;
  for (let n = 0; n < 60; n++) {
    way = quickest(g, cost, start, end, at, floor)!;
    const over = at + way.cost * slack - by;
    if (over <= 0) return { at, cost: way.cost };
    at -= Math.max(step, Math.floor(over / 2 / step) * step);
  }
  return null;
}
export const slackOf = (city: string) => SLACK[city] ?? SLACKEST;
