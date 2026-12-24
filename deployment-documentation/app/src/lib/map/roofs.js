// Roofs that were mapped: OpenStreetMap says which shape a roof has, how high it is and which way it lies. The shapes follow its rules for simple 3D buildings.
import { ShapeUtils, Vector2 } from 'three';

const ARC = Array.from({ length: 9 }, (_, i) => Math.cos((1 - i / 8) * Math.PI)); // across a barrel roof
/** Across the roof, from one eave (-1) to the other (1): how high it is there, of 1. */
const ACROSS = {
  gabled: [[-1, 0], [0, 1], [1, 0]], skillion: [[-1, 1], [1, 0]], saltbox: [[-1, 0], [-0.35, 1], [1, 0]], gambrel: [[-1, 0], [-0.55, 0.65], [0, 1], [0.55, 0.65], [1, 0]],
  round: ARC.map((v) => [v, Math.sqrt(Math.max(0, 1 - v * v))]), sawtooth: [[-1, 0], [-0.34, 1], [-0.33, 0], [0.33, 1], [0.34, 0], [1, 1]]
};
/** From the eaves to the top: how much of the outline is left, and how high that is. */
const INWARD = {
  dome: [0, 1, 2, 3, 4, 5].map((i) => [Math.cos((i * Math.PI) / 10), Math.sin((i * Math.PI) / 10)]), onion: [[0.86, 0], [1.04, 0.14], [1.08, 0.3], [0.94, 0.48], [0.62, 0.64], [0.26, 0.77], [0.08, 0.86], [0, 1]],
  pyramidal: [[1, 0], [0, 1]], cone: [[1, 0], [0, 1]], mansard: [[1, 0], [0.8, 0.85], [0.7, 1]], hipped: [[1, 0], [0.3, 1]], half_hipped: [[1, 0], [0.4, 1]]
};
export const shaped = (roof) => roof in ACROSS || roof in INWARD;

/** The narrowest box around an outline: the way it runs, its middle and half its length and width. */
export function box(ring) {
  let best = null;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.3) return;
    const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], s = ring.map((p) => p[0] * u[0] + p[1] * u[1]), t = ring.map((p) => p[1] * u[0] - p[0] * u[1]), [s0, s1, t0, t1] = [Math.min(...s), Math.max(...s), Math.min(...t), Math.max(...t)];
    if (!best || (s1 - s0) * (t1 - t0) < best.size - 1e-6) best = { size: (s1 - s0) * (t1 - t0), u, s: (s0 + s1) / 2, t: (t0 + t1) / 2, long: (s1 - s0) / 2, wide: (t1 - t0) / 2 };
  });
  if (!best) return null;
  if (best.wide > best.long) best = { ...best, u: [-best.u[1], best.u[0]], s: best.t, t: -best.s, long: best.wide, wide: best.long };
  return best;
}

const domed = (b) => b.base > 0 && (b.roof === 'dome' || b.roof === 'onion');
/** The top of a building in metres. A dome that was mapped as a thin slab only says where the dome begins. */
export const peak = (b, frame) => (frame && domed(b) && !b.rise && b.height - b.base < frame.wide * 0.3 ? b.base + frame.wide : b.height);
/** How much of a building of some height is its roof, where nobody has said. A dome that was mapped as a part of its own has no walls. */
export function rise(b, frame, room) {
  const w = frame.wide, own = { dome: w, onion: w * 2.1, round: w * 0.6, pyramidal: w * 0.7, cone: w * 0.9, skillion: w * 0.35, mansard: 3 }[b.roof] ?? w * 0.5;
  return b.rise ? Math.min(b.rise, room) : Math.min(own, room * (domed(b) ? 1 : INWARD[b.roof] ? 0.75 : 0.45));
}

/** The part of an outline between two lines. at: how far across a corner lies. */
function between(ring, at, lo, hi) {
  const cut = (list, keep, edge) => list.flatMap((p, i) => { const q = list[(i + 1) % list.length], [a, b] = [at(p), at(q)], out = keep(a) ? [p] : []; if (keep(a) !== keep(b)) { const t = (edge - a) / (b - a); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } return out; });
  return cut(cut(ring, (v) => v >= lo - 1e-9, lo), (v) => v <= hi + 1e-9, hi);
}

/** Builds the roof of one outline on walls that end at z, `up` metres high. face(points, wall): a flat piece, with corners that run left around, seen from outside; wall: it goes on the wall below. */
export function crown(b, ring, z, up, face) {
  const f = box(ring); if (!f) return;
  const inward = INWARD[b.roof];
  if (inward && !(b.roof.endsWith('hipped') && ring.length === 4)) {
    const c = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length], at = ([r, h]) => ring.map((p) => [c[0] + (p[0] - c[0]) * r, c[1] + (p[1] - c[1]) * r, z + h * up]);
    for (let i = 1; i < inward.length; i++) { const [low, high] = [at(inward[i - 1]), at(inward[i])], tip = inward[i][0] < 0.001; low.forEach((p, k) => { const q = (k + 1) % low.length; face(tip ? [p, low[q], high[k]] : [p, low[q], high[q], high[k]]); }); }
    if (inward.at(-1)[0] > 0.001) lid(at(inward.at(-1)), face);
    return;
  }
  if (inward) { // four sides and a ridge
    const l = (i) => Math.hypot(ring[(i + 1) % 4][0] - ring[i][0], ring[(i + 1) % 4][1] - ring[i][1]), q = l(0) >= l(1) ? ring : [ring[1], ring[2], ring[3], ring[0]], mid = (p, s) => [(p[0] + s[0]) / 2, (p[1] + s[1]) / 2], e = mid(q[1], q[2]), g = mid(q[3], q[0]), d = Math.hypot(e[0] - g[0], e[1] - g[1]) || 1, back = Math.min(f.wide, d * 0.48) * (b.roof === 'half_hipped' ? 0.5 : 1);
    const r = [e[0] + ((g[0] - e[0]) * back) / d, e[1] + ((g[1] - e[1]) * back) / d, z + up], s = [g[0] + ((e[0] - g[0]) * back) / d, g[1] + ((e[1] - g[1]) * back) / d, z + up], low = q.map((p) => [...p, z]);
    face([low[0], low[1], r, s]); face([low[1], low[2], r]); face([low[2], low[3], s, r]); face([low[3], low[0], s]); return;
  }
  // `lie` is where the roof falls towards, as on a compass; without it a ridge runs along the building
  let v = b.across ? f.u : [-f.u[1], f.u[0]];
  if (Number.isFinite(b.lie)) v = [Math.sin((b.lie * Math.PI) / 180), Math.cos((b.lie * Math.PI) / 180)];
  const on = ring.map((p) => p[0] * v[0] + p[1] * v[1]), lo = Math.min(...on), hi = Math.max(...on), at = (p) => ((p[0] * v[0] + p[1] * v[1] - lo) / (hi - lo || 1)) * 2 - 1, line = ACROSS[b.roof];
  for (let i = 1; i < line.length; i++) {
    const [[v0, h0], [v1, h1]] = [line[i - 1], line[i]], piece = between(ring, at, v0, v1), top = (p) => z + up * (h0 + ((h1 - h0) * (at(p) - v0)) / (v1 - v0)); if (piece.length < 3) continue;
    lid(piece.map((p) => [...p, top(p)]), face);
    // the gable, and any other wall that goes up to the roof
    piece.forEach((p, k) => { const q = piece[(k + 1) % piece.length], [a, c] = [at(p), at(q)], inner = [v0, v1].some((e) => Math.abs(e) < 0.999 && Math.abs(a - e) < 1e-6 && Math.abs(c - e) < 1e-6); if (inner || Math.max(top(p), top(q)) < z + 0.02) return; face([[...p, z], [...q, z], [...q, top(q)], [...p, top(p)]].filter((c2, n, all) => n < 2 || c2[2] > all[3 - n][2] + 0.01), true); });
  }
}
/** A flat piece over any outline, also one with corners that go in. */
function lid(points, face) {
  for (const t of ShapeUtils.triangulateShape(points.map((p) => new Vector2(p[0], p[1])), [])) {
    const [a, b, c] = t.map((i) => points[i]); face((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0 ? [a, b, c] : [a, c, b]);
  }
}
