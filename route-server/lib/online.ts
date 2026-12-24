// What changes when the server can be reached from the internet. The bus speeds are private: many small questions must not be able to rebuild them.
import { createHash, timingSafeEqual } from 'node:crypto';
import { apart, type Point } from './graph.ts';

/** Set when the copy for the internet is built, see scripts/online.py. Without it only this machine is answered. */
export const online = () => process.env.ONLINE === '1';

/** Seconds at every point of a line at one steady speed. It says no more than the total does. */
export function steady(line: Point[], total: number): number[] {
  const far = [0];
  for (let i = 1; i < line.length; i++) far.push(far[i - 1] + apart(line[i - 1], line[i]));
  const all = far[far.length - 1] || 1;
  return far.map((d) => (d / all) * total);
}

const hash = (s: string) => createHash('sha256').update(s).digest();
/** May this one keep roads clear for itself? Without a code on the server nobody may. */
export const crew = (code: unknown) => typeof code === 'string' && !!process.env.CREW_CODE && timingSafeEqual(hash(code), hash(process.env.CREW_CODE));

/** Questions of each address in the last minute and the last day. In memory, so each copy of the server counts for itself. */
export const limits = new Map<string, number[]>();
const MINUTE = 30, DAY = 500;
export function allowed(address: string, now: number): boolean {
  if (limits.size > 5000) for (const [k, list] of limits) if (list[list.length - 1] < now - 86400) limits.delete(k);
  const list = (limits.get(address) ?? []).filter((t) => t > now - 86400);
  if (list.length >= DAY || list.filter((t) => t > now - 60).length >= MINUTE) return false;
  list.push(now); limits.set(address, list);
  return true;
}
