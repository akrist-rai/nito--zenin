// The other traffic. It is drawn, not measured: it keeps left, stays in its lane and behind the one in front, and stops at red.
import { halt, lane } from './roads.js';
import { chance } from './houses.js';
import { along } from './ride.js';
import { LENGTH } from './models.js';

const SPEED = [0, 4.5, 7, 8, 9.5, 12], SPACE = [0, 80, 27, 21, 20, 23]; // by how large the street is: metres in a second, and between two vehicles
const MIX = { small: [['bike', 34], ['scooter', 24], ['hatch', 14], ['auto', 14], ['sedan', 5], ['suv', 5], ['van', 4]], large: [['bike', 24], ['scooter', 13], ['hatch', 17], ['auto', 13], ['sedan', 11], ['suv', 11], ['bus', 5], ['van', 3], ['truck', 3]] };
const CAR = ['#F4F4F1', '#F4F4F1', '#F4F4F1', '#F4F4F1', '#C6CACE', '#C6CACE', '#C6CACE', '#8D9297', '#8D9297', '#3C4048', '#A92A2B', '#B8462F', '#2F5E9E', '#6E4C39', '#D8C9A6'], CLOTH = ['#D9512C', '#2F6DB5', '#F4F1E8', '#3E8E6A', '#8A3D6B', '#E0B13A', '#5A6472', '#C9D7E3'], CABIN = ['#D9722C', '#2F6DB5', '#C8372D', '#E0B13A', '#3E8E6A'];

/** A kind of vehicle and its colour, from two numbers between 0 and 1. */
export function vehicle(r, s, large = true) {
  const mix = MIX[large ? 'large' : 'small']; let left = r * mix.reduce((t, m) => t + m[1], 0), kind = mix[0][0];
  for (const [k, n] of mix) { kind = k; left -= n; if (left < 0) break; }
  const from = kind === 'bike' || kind === 'scooter' ? CLOTH : kind === 'truck' || kind === 'van' ? CABIN : CAR;
  return { kind, hue: from[Math.floor(s * from.length) % from.length] };
}

/** web: the streets. taken: the streets of the trip, where this traffic does not go. go: whether a signal is green. scale: how much larger than real they are drawn. */
export function traffic(web, { taken, go, scale = 1, busy = 430 }) {
  const lines = new Map(); let number = 0;
  const key = (p, dir, k) => (p.id * 2 + (dir > 0 ? 0 : 1)) * 16 + k;
  /** Straight on, or nearly: the street that follows at the end of this one, and the direction to drive it. */
  function follow(p, dir) {
    const end = dir > 0 ? 1 : 0, mine = web.leave(p, end) + Math.PI; let best = 0.85, out = null;
    for (const o of web.at(end ? p.b : p.a)) { if (o.p === p || taken.has(o.p.id) || (o.end && o.p.oneway)) continue; const t = web.leave(o.p, o.end) - mine, bend = Math.abs(Math.atan2(Math.sin(t), Math.cos(t))); if (bend < best) { best = bend; out = { p: o.p, dir: o.end ? -1 : 1 }; } }
    return out;
  }
  const make = (p, d) => { const n = ++number, v = vehicle(chance(n, p.id % 977), chance(p.id % 991, n), p.rank > 2); return { ...v, d, from: d, long: LENGTH[v.kind] * scale, lean: (chance(n, 3) - 0.5) * 0.4 * (v.kind === 'bike' || v.kind === 'scooter' ? 1 : 0), quick: 0.9 + chance(n, 7) * 0.2 }; };
  const gap = (p, n) => SPACE[p.rank] * scale * (0.65 + chance(p.id % 953, n, 2) * 0.9);
  function open(p) {
    const l = lane(p.lanes, p.width, p.oneway);
    for (const dir of p.oneway ? [1] : [1, -1]) for (let k = 0; k < l.own; k++) {
      const id = key(p, dir, k); if (lines.has(id)) continue;
      const end = dir > 0 ? 1 : 0, back = web.at(end ? p.a : p.b).some((o) => o.p !== p && !taken.has(o.p.id) && !(!o.end && o.p.oneway) && follow(o.p, o.end ? 1 : -1)?.p === p);
      const q = { p, dir, k, l, end, back, next: follow(p, dir), list: [], n: 0 };
      for (let d = p.long - chance(p.id % 967, k, dir) * gap(p, 0); d > 0; d -= gap(p, ++q.n) + 3) q.list.push(make(p, d)); // the first in front
      lines.set(id, q);
    }
  }
  return {
    lines,
    /** Fills the streets that have come near, and forgets those that are far behind. */
    fill(me) {
      for (const [id, q] of lines) if (Math.hypot(q.p.x - me.x, q.p.y - me.y) > busy * 1.5 + q.p.reach) lines.delete(id);
      for (const p of web.pieces()) if (p.level < 2 && p.long > 6 && !taken.has(p.id) && Math.hypot(p.x - me.x, p.y - me.y) < busy + p.reach) open(p);
    },
    move(seconds, time, me) {
      for (const q of lines.values()) {
        const { p, dir, list } = q, e = web.end(p, q.end), stop = halt(p, e), line = p.long - stop, a = stop ? along(p.line, p.far, dir > 0 ? line : stop) : null, red = stop > 0 && !go(a.x, a.y, a.turn + (dir > 0 ? 0 : Math.PI), time, me);
        let limit = Infinity;
        for (let i = 0; i < list.length; i++) {
          const c = list[i]; let d = c.d + SPEED[p.rank] * c.quick * seconds;
          if (red && c.d < line + 0.5) d = Math.min(d, line - c.long / 2);
          d = Math.max(c.d, Math.min(d, limit - c.long / 2 - 1.6));
          if (d >= p.long) {
            const to = q.next && lines.get(key(q.next.p, q.next.dir, Math.min(q.k, lane(q.next.p.lanes, q.next.p.width, q.next.p.oneway).own - 1))), last = to?.list.at(-1), room = last ? last.d - last.long / 2 - c.long / 2 - 1.6 : Infinity;
            if (!to) { list.splice(i--, 1); continue; }
            if (room > 0) { list.splice(i--, 1); c.d = Math.min(d - p.long, room, to.p.long); c.from = -99; to.list.push(c); continue; }
            d = p.long;
          }
          c.d = d; limit = d - c.long / 2;
        }
        // where no street leads into this one, new ones come in at its start
        if (!q.back && seconds) { const last = list.at(-1); if (!last || last.d > gap(p, q.n) + 4) { q.n++; list.push(make(p, 0)); } }
      }
    },
    /** Hands every vehicle to `put`: it, where it is, its direction and its size. */
    each(put) {
      for (const { p, dir, k, l, list, next } of lines.values()) for (const c of list) {
        const at = along(p.line, p.far, dir > 0 ? c.d : p.long - c.d), turn = at.turn + (dir > 0 ? 0 : Math.PI), off = l.at(k) + c.lean * l.wide;
        put(c, at.x - Math.sin(turn) * off, at.y + Math.cos(turn) * off, turn, Math.min(1, (c.d - c.from) / 6 + (c.from > 0 ? 1 : 0), next ? 1 : (p.long - c.d) / 8), p);
      }
    }
  };
}
