// The streets around the driver as they are: lanes, widths, junctions, bridges and the strip between two sides, from the route server.
// Lane counts are recorded for many main roads and usual for the rest. Paint on the road, kerbs, lamps and signals are drawn to suit.
import { around } from './houses.js';
import * as THREE from 'three';
import { heap, rgb } from './print.js';
import { along, measure } from './ride.js';

const RANK = { motorway: 5, trunk: 5, primary: 4, secondary: 3, tertiary: 2 };
const WHITE = rgb('#F8F6EF').toArray(), YELLOW = rgb('#F2C230').toArray(), GREEN = rgb('#8FB374').toArray(), STONE = rgb('#CFC9BD').toArray();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** The lanes one can drive in from here on, the first at the right. at: how far left of the middle of the street a lane runs. mine: the one the trip takes. */
export function lane(lanes, width, oneway) {
  const own = oneway ? Math.max(1, lanes) : Math.max(1, lanes >> 1), wide = (oneway ? width : width / 2) / own;
  return { own, wide, at: (k) => (k + 0.5) * wide - (oneway ? width / 2 : 0), mine: oneway ? (own - 1) >> 1 : 0 };
}

/** Moves a trip from the middle of the street into its lane. road: from which point on, number, lanes, width, one way.
    old: metres along the trip as it came, for `now`, which says how far that is on the new line. */
export function shift(line, clock, road) {
  const far = measure(line), total = far.at(-1), knots = [];
  road.forEach(([i, , lanes, width, oneway], n) => {
    const l = lane(lanes, width, oneway), v = l.at(l.mine), a = far[i], b = n + 1 < road.length ? far[road[n + 1][0]] : total, ease = Math.min(12, (b - a) / 3);
    knots.push([a + (n ? ease : 0), v], [b - ease, v]);
  });
  let k = 0; const side = (s) => { while (k < knots.length - 1 && knots[k + 1][0] <= s) k++; const [a, b] = [knots[k], knots[Math.min(knots.length - 1, k + 1)]]; return s <= a[0] || b[0] <= a[0] ? a[1] : a[1] + (b[1] - a[1]) * Math.min(1, (s - a[0]) / (b[0] - a[0])); };
  const out = [], time = [], old = [], put = (p, n, s, t) => { const o = side(s); out.push([p[0] + n[0] * o, p[1] + n[1] * o]); time.push(t); old.push(s); };
  const way = (i) => { const [p, q] = [line[i - 1], line[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; }, left = (d) => [-d[1], d[0]];
  let next = 0;
  for (let i = 0; i < line.length; i++) {
    const before = i ? way(i) : way(1), after = i < line.length - 1 ? way(i + 1) : before;
    for (; i && next < knots.length && knots[next][0] < far[i]; next++) { const s = knots[next][0]; if (s <= far[i - 1] + 0.5 || s >= far[i] - 0.5) continue; const u = (s - far[i - 1]) / (far[i] - far[i - 1]); put([line[i - 1][0] + (line[i][0] - line[i - 1][0]) * u, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * u], left(before), s, clock[i - 1] + (clock[i] - clock[i - 1]) * u); }
    const dot = before[0] * after[0] + before[1] * after[1];
    if (dot < -0.2) { put(line[i], left(before), far[i], clock[i]); put(line[i], left(after), far[i], clock[i]); continue; } // turning back: round the point
    const m = [before[0] + after[0], before[1] + after[1]], l = Math.hypot(...m) || 1, bend = Math.sqrt((1 + dot) / 2); put(line[i], left([m[0] / l / bend, m[1] / l / bend]), far[i], clock[i]);
  }
  // on the inside of a sharp corner the line would run backwards for a moment
  for (let i = 1; i < out.length; i++) { const j = Math.min(line.length - 1, 1 + far.findLastIndex((f) => f <= old[i - 1])), d = way(Math.max(1, j)); if (old[i] > old[i - 1] && (out[i][0] - out[i - 1][0]) * d[0] + (out[i][1] - out[i - 1][1]) * d[1] < 0) out[i] = [...out[i - 1]]; }
  const long = measure(out);
  return { line: out, clock: time, far: long, now: (at) => { let i = 1; while (i < old.length - 1 && old[i] < at) i++; const u = Math.max(0, Math.min(1, (at - old[i - 1]) / (old[i] - old[i - 1] || 1))); return long[i - 1] + (long[i] - long[i - 1]) * u; } };
}

/** The street files of a city, asked for once. */
export function atlas(city, send = fetch) {
  const held = new Map();
  return {
    tile(name) { if (!held.has(name)) held.set(name, send(`/api/roads?city=${city}&tile=${name}`).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.json(); }).catch(() => { held.delete(name); return null; })); return held.get(name); },
    around: (lon, lat, d) => around(16, lon, lat, d)
  };
}

/** The streets of some tiles, joined at their junctions. */
export function net(metres) {
  const tiles = new Map(), nodes = new Map(); let ends = new Map();
  const at = (n) => nodes.get(n) ?? [];
  /** The direction in which a street leaves its first junction, or its last. */
  const leave = (p, end) => { const d = Math.min(12, p.long), a = along(p.line, p.far, end ? p.long : 0), b = along(p.line, p.far, end ? p.long - d : d); return Math.atan2(b.y - a.y, b.x - a.x); };
  return {
    tiles, at, leave,
    has: (name) => tiles.has(name),
    add(name, { kinds, names, rows }) {
      const list = rows.map(([id, kind, lanes, width, gap, oneway, level, called, a, b, flat]) => {
        const globe = []; for (let i = 0; i < flat.length; i += 2) globe.push([flat[i], flat[i + 1]]);
        const line = globe.map(metres), far = measure(line), long = far.at(-1), xs = line.map((p) => p[0]), ys = line.map((p) => p[1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2, plain = kinds[kind].replace('_link', '');
        return { id, rank: RANK[plain] ?? 1, link: plain !== kinds[kind], lanes, width, gap, oneway: !!oneway, level, name: names[called], a, b, globe, line, far, long, x, y, reach: Math.max(...line.map((p) => Math.hypot(p[0] - x, p[1] - y))) };
      });
      tiles.set(name, list); ends = new Map();
      for (const p of list) for (const [n, end] of [[p.a, 0], [p.b, 1]]) { const l = nodes.get(n); if (l) l.push({ p, end }); else nodes.set(n, [{ p, end }]); }
    },
    drop(name) { const gone = new Set(tiles.get(name)); tiles.delete(name); ends = new Map(); for (const p of gone) for (const n of [p.a, p.b]) { const l = at(n).filter((o) => !gone.has(o.p)); if (l.length) nodes.set(n, l); else nodes.delete(n); } },
    *pieces() { for (const l of tiles.values()) yield* l; },
    /** What crosses a street at one of its ends. all, left and right: metres to keep free of paint. big: two main roads meet, so there is a crossing and a signal. */
    end(p, end) {
      const key = p.id * 2 + end; let out = ends.get(key); if (out) return out;
      out = { all: 0, left: 0, right: 0, big: false }; const mine = leave(p, end);
      for (const o of at(end ? p.b : p.a)) {
        if (o.p === p) continue; const turn = wrap(leave(o.p, o.end) - mine), bend = Math.abs(turn); if (bend > 2.6 || bend < 0.5) continue; // straight on, or alongside
        const free = Math.min(22, o.p.width / 2 / Math.max(0.45, Math.abs(Math.sin(turn))) + 1.2), side = turn > 0 === !end ? 'left' : 'right';
        out[side] = Math.max(out[side], free); if (o.p.rank > 1 || p.rank < 2) out.all = Math.max(out.all, free); if (p.rank > 1 && o.p.rank > 1 && !p.link && !o.p.link) out.big = true;
      }
      ends.set(key, out); return out;
    },
    /** For the map: the names of the streets. */
    named: () => ({ type: 'FeatureCollection', features: [...tiles.values()].flat().filter((p) => p.name && p.level < 2).map((p) => ({ type: 'Feature', properties: { n: p.name }, geometry: { type: 'LineString', coordinates: p.globe } })) })
  };
}
export const footpath = (p) => (p.link ? 0.5 : p.level === 1 ? 0.6 : p.rank > 2 ? 2.4 : p.rank === 2 ? 1.8 : 0.9);
/** The surface of all streets on one level: a rounded strip for every piece of line, the large streets last. Null if there are none. */
export function surface(web, level) {
  const list = [...web.pieces()].filter((p) => p.level === level).sort((a, b) => a.rank - b.rank), seg = [], size = [], ends = [];
  // where a street goes on narrower, its round end is no wider than what follows
  const last = (p, end) => { const mine = web.leave(p, end), on = web.at(end ? p.b : p.a).filter((o) => o.p !== p && Math.abs(wrap(web.leave(o.p, o.end) - mine)) > 2.6).map((o) => o.p); return on.length ? [Math.min(p.width, ...on.map((o) => o.width)) / 2, Math.min(footpath(p), ...on.map(footpath))] : [p.width / 2, footpath(p)]; };
  for (const p of list) for (let i = 1, n = p.line.length - 1, full = [p.width / 2, footpath(p)]; i <= n; i++) { seg.push(...p.line[i - 1], ...p.line[i]); size.push(...full, p.rank); ends.push(...(i === 1 ? last(p, 0) : full), ...(i === n ? last(p, 1) : full)); }
  if (!seg.length) return null;
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setAttribute('seg', new THREE.InstancedBufferAttribute(new Float32Array(seg), 4)); g.setAttribute('size', new THREE.InstancedBufferAttribute(new Float32Array(size), 3)); g.setAttribute('ends', new THREE.InstancedBufferAttribute(new Float32Array(ends), 4)); g.instanceCount = seg.length / 4;
  return g;
}
/** Where traffic stops at the end of a street, in metres before it. 0: it does not. */
export const halt = (p, e) => (e.big && p.long > e.all + 26 ? e.all + 5.6 : 0);

const CELL = 3, spot = (x, y) => Math.floor(x / CELL) * 100003 + Math.floor(y / CELL);
/** The ground under bridges, in small squares: nothing that lies on a lower road is drawn there. */
export function shade(bridges) {
  const set = new Set();
  for (const p of bridges) for (let d = 0; d <= p.long; d += 2) { const c = along(p.line, p.far, d), n = Math.ceil((p.width / 2 + 0.8) / 2); for (let k = -n; k <= n; k++) { const o = (k / n) * (p.width / 2 + 0.8); set.add(spot(c.x - Math.sin(c.turn) * o, c.y + Math.cos(c.turn) * o)); } }
  return { size: set.size, has: (x, y) => set.has(spot(x, y)) };
}

// what the shader draws along a strip
const SOLID = 0, DASH = 1, KERB = 2, BARS = 3;
/** Everything painted on the streets of one tile, and what stands beside them: a list for each model. */
export function paint(web, name, under) {
  const h = heap({ position: 3, paint: 3, run: 1, kind: 1 }), stand = { bush: [], lamp: [], lamps: [], signal: [] }, lit = new Set();
  const put = (q, c, r, kind) => { for (const i of [0, 1, 2, 0, 2, 3]) { h.push('position', q[i][0], q[i][1], 0.05); h.push('paint', ...c); h.push('run', r[i]); h.push('kind', kind); } };
  for (const p of web.tiles.get(name) ?? []) {
    if (p.level === 2 || p.long < 4) continue;
    const low = under.size && !p.level, at = (d, o) => { const a = along(p.line, p.far, d); return [a.x - Math.sin(a.turn) * o, a.y + Math.cos(a.turn) * o]; };
    const normal = (i) => { const f = (k) => { const [a, b] = [p.line[k - 1], p.line[k]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; }, u = f(i), v = f(i + 1), m = [u[0] + v[0], u[1] + v[1]], l = Math.hypot(...m) || 1, c = Math.max(0.5, l / 2); return [m[0] / l / c, m[1] / l / c]; };
    /** A strip along the street, some metres left of its middle. */
    const strip = (a, b, off, half, colour, kind) => {
      if (b - a < 1) return;
      const cuts = [[a, null], ...p.far.flatMap((f, i) => (i && i < p.far.length - 1 && f > a + 0.2 && f < b - 0.2 ? [[f, i]] : [])), [b, null]];
      if (low) for (let d = a + 4; d < b - 2; d += 4) cuts.push([d, null]);
      cuts.sort((x, y) => x[0] - y[0]);
      let last = null;
      for (const [d, i] of cuts) {
        const o = i === null ? null : normal(i), side = (v) => (o ? [p.line[i][0] + o[0] * v, p.line[i][1] + o[1] * v] : at(d, v)), now = { d, l: side(off + half), r: side(off - half), out: low && under.has(...side(off)) };
        if (last && !(last.out || now.out)) put([last.r, now.r, now.l, last.l], colour, [last.d, now.d, now.d, last.d], kind);
        last = now;
      }
    };
    /** A strip across the street, from one side to the other. */
    const across = (a, b, from, to, colour, kind = SOLID) => { if (low && under.has(...at((a + b) / 2, (from + to) / 2))) return; put([at(a, from), at(b, from), at(b, to), at(a, to)], colour, [from, from, to, to], kind); };

    const W = p.width, l = lane(p.lanes, W, p.oneway), A = web.end(p, 0), B = web.end(p, 1), stopA = halt(p, A), stopB = halt(p, B), a = stopA ? stopA + 0.6 : A.all, b = p.long - (stopB ? stopB + 0.6 : B.all), left = [A.left, p.long - B.left], right = [A.right, p.long - B.right];
    if (p.gap) { // the strip in the middle, half of it from each side
      const inner = W / 2 + 0.25, outer = p.gap / 2 + 0.05, green = outer - inner > 0.7 && !p.level;
      strip(right[0], right[1], -(inner + outer) / 2, (outer - inner) / 2, green ? GREEN : STONE, SOLID); strip(right[0], right[1], -W / 2 - 0.12, 0.2, YELLOW, KERB);
      if (green) for (let d = right[0] + 3; d < right[1] - 2; d += 4.2) { const q = at(d, -p.gap / 2 + 0.2); if (!low || !under.has(...q)) stand.bush.push({ x: q[0], y: q[1], turn: d, size: Math.min(1.5, outer - inner) }); }
    }
    if (p.rank > 2 && !p.link) { strip(left[0], left[1], W / 2 + 0.12, 0.2, p.rank > 3 ? YELLOW : WHITE, KERB); strip(a, b, W / 2 - 0.35, 0.08, WHITE, SOLID); if (p.oneway) strip(a, b, -W / 2 + 0.35, 0.08, p.gap ? YELLOW : WHITE, SOLID); else strip(right[0], right[1], -W / 2 - 0.12, 0.2, p.rank > 3 ? YELLOW : WHITE, KERB); }
    if (!p.oneway && p.rank > 1 && W > 6) { if (p.lanes > 3) for (const o of [0.2, -0.2]) strip(a, b, o, 0.08, YELLOW, SOLID); else strip(a, b, 0, 0.08, WHITE, DASH); }
    for (let k = 1; k < l.own; k++) { const o = l.at(k) - l.wide / 2; strip(a, b, o, 0.08, WHITE, DASH); if (!p.oneway) strip(a, b, -o, 0.08, WHITE, DASH); }
    for (const [stop, e, end] of [[stopA, A, 0], [stopB, B, 1]]) {
      if (!stop) continue;
      const on = (d) => (end ? p.long - d : d), arrive = end === 1 || !p.oneway, way = end ? 1 : -1; // way: along the street or against it
      across(on(e.all + 0.8), on(e.all + 4), -W / 2 + 0.3, W / 2 - 0.3, WHITE, BARS);
      if (!arrive) continue;
      const from = p.oneway ? -W / 2 + 0.3 : 0.2, to = W / 2 - 0.3; across(on(stop - 0.2), on(stop + 0.3), from * way, to * way, WHITE);
      for (let k = 0; k < l.own && p.rank > 2 && l.wide > 2.4; k++) { const o = l.at(k) * way, t = (d, s) => at(on(stop + d), o + s); if (low && under.has(...t(7, 0))) continue; put([t(9.5, -0.13), t(5.8, -0.13), t(5.8, 0.13), t(9.5, 0.13)], WHITE, [0, 0, 0, 0], SOLID); put([t(6, -0.5), t(4, 0), t(4, 0), t(6, 0.5)], WHITE, [0, 0, 0, 0], SOLID); }
      const post = at(on(stop - 0.4), (W / 2 + 0.7) * way), turn = along(p.line, p.far, on(stop)).turn + (end ? 0 : Math.PI); if (p.rank > 2 && (!low || !under.has(...post))) stand.signal.push({ x: post[0], y: post[1], turn, size: 1 });
    }
    if (p.rank > 1 && !p.link) { // a lamp every 32 metres: in the middle strip for both sides, or on the footpath
      const mid = p.gap && p.gap / 2 - W / 2 > 0.4;
      for (let d = Math.max(a, 8); d < b - 6; d += 32) { const o = mid ? -p.gap / 2 : W / 2 + 0.9, q = at(d, o), key = `${Math.round(q[0] / 15)},${Math.round(q[1] / 15)}`; if (lit.has(key) || (low && under.has(...q))) continue; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) lit.add(`${Math.round(q[0] / 15) + i},${Math.round(q[1] / 15) + j}`); stand[mid ? 'lamps' : 'lamp'].push({ x: q[0], y: q[1], turn: along(p.line, p.far, d).turn + (mid ? 0 : Math.PI), size: 1 }); }
    }
  }
  return { geometry: h.empty ? null : h.done(), stand };
}

/** Signals. Roads that cross never have green together. crossings: the junctions of the trip as {x, y, turn}: the driver finds them green. */
export function lights(crossings) {
  const axis = (turn) => (((turn % Math.PI) + Math.PI) % Math.PI < Math.PI / 2 ? 0 : 1), square = (v) => Math.floor(v / 70);
  return (x, y, turn, seconds, me) => {
    const mine = crossings.find((c) => Math.abs(c.x - x) < 45 && Math.abs(c.y - y) < 45);
    if (mine && Math.hypot(mine.x - me.x, mine.y - me.y) < 190) return axis(turn) === axis(mine.turn);
    const wait = Math.abs(Math.sin(square(x) * 12.9 + square(y) * 78.2)) * 32, now = (seconds + wait) % 32;
    return now % 16 < 13 && now < 16 === (axis(turn) === 0);
  };
}
