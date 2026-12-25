// The ways of a plan against each other: one vehicle on each, or a hundred drivers who are shared out.
import { place } from './ride.js';

export const TOGETHER = 300; // seconds in which the hundred leave, as in route-server/lib/share.ts

/** ways: how many minutes each takes, and how many of the hundred it gets. Returns the vehicles: their way and when they leave. */
export const field = (ways, crowd) => ways.flatMap((w, way) => Array.from({ length: crowd ? w.cars : 1 }, (_, i) => ({ way, start: crowd ? (i / w.cars) * TOGETHER : 0 })));

/** Seconds until the last one is there. */
export const over = (ways, crowd) => Math.max(...ways.map((w) => (w.cars || !crowd ? w.minutes * 60 : 0))) + (crowd ? TOGETHER : 0);

/** Metres driven on a way after some seconds, or null before the start and after the end. clock: when each point is reached, without one the speed is steady. */
export function reached({ far, clock, minutes }, seconds) {
  const all = far.at(-1), end = clock?.at(-1) ?? minutes * 60;
  if (seconds < 0 || seconds > end) return null;
  return clock ? place(clock, far, seconds) : (all * seconds) / end;
}

const list = (n) => (n.length < 2 ? `${n[0] ?? 'none'}` : `${n.slice(0, -1).join(', ')} and ${n.at(-1)}`);
/** What the race shows, in words. */
export function told({ minutes, others }, hot, cars) {
  if (!hot) return [`${cars[0]} of 100`, `drivers who leave together take this way, ${list(cars.slice(1))} the ${cars.length > 2 ? 'others' : 'other'}. a simulation: how much traffic a road takes is assumed.`];
  const ahead = Math.min(...others.map((o) => o.minutes)) - minutes;
  return ['every way at once:', `${ahead > 0 ? `this one is ${ahead} min ahead of the next` : 'the next one takes as long'}. the others are drawn at one steady speed.`];
}
