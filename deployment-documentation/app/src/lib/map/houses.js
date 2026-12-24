// The buildings. What is true of each one comes from the city's files: outline, height, what it is, the names on its signs.
// Large ones come in the levels that were measured, and landmarks in the parts that were mapped: each is a building of its own here, that begins at its `base` and belongs `of` another.
// What nobody recorded is drawn to suit that: paint, windows, balconies, shutters and what stands on the roof.
import * as THREE from 'three';
import { SHADE, heap, rgb } from './print.js';
import { box, crown, rise, shaped, peak } from './roofs.js';

const FLOOR = 3.1, Z = 15, FAR = 12;
/** The same number for the same place every time, from 0 to 1. */
export const chance = (a, b, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
const pick = (list, r) => list[Math.floor(r * list.length) % list.length];

// house paint as it is sold and seen in Indian cities, the common ones more than once
const HOME = ['#F4E8CB', '#F4E8CB', '#F6F2E6', '#F6F2E6', '#EFD9A7', '#F0C9A0', '#E9B48C', '#E8D27E', '#C7D3A5', '#B4CDBE', '#AFCBD8', '#D3C3DA', '#E6B5AC', '#CF7F55', '#B9603F', '#D5CFC3', '#D9A24A'];
const FLATS = ['#F6F2E6', '#F1E6CF', '#EADBC0', '#E9C9A4', '#D9D4C8', '#C98A62', '#BFC9C4', '#E2BE8A'], OFFICE = ['#DADFDD', '#C9D3D4', '#EDEAE0', '#B9C3C6', '#D8CBB8'];
const TRIM = ['#A9492F', '#C98A2D', '#6D7F86', '#7E5A46', '#3F6F7A', '#8C9A6A', '#FFFFFF', '#FFFFFF'];
const ROOF = ['#D8D2C6', '#CFC8BB', '#E6E1D6', '#C9C4BA', '#C4704F', '#DDD6C8'], BOARD = ['#C9302C', '#1F4E9E', '#1E7A4C', '#F2C230', '#22252B', '#E9762B', '#7A2B6B', '#F6F2E6'];
const PAINT = { hospital: ['#F8F8F4', '#EAF1EE', '#F6F2E6'], school: ['#F0D08A', '#E9B48C', '#F4E8CB', '#D98F63'], temple: ['#F1E3C4'], mosque: ['#F4F4EA', '#DDE9D8'], church: ['#F8F6EE', '#F1E3C4'], shed: ['#B9C2C4', '#9FB3BB', '#C7B79C', '#A8B79E'], station: ['#E8DCC0'], public: ['#E9D3A4', '#F1E6CF', '#C97F5B'], roof: ['#C3CACB'], monument: ['#DCC9A3', '#E3D6BA'] };
/** How the walls are drawn: the numbers are read in print.js. */
export const STYLE = { plain: 0, home: 1, flats: 2, office: 3, glass: 4, shed: 5, school: 6, hospital: 7, temple: 8, roof: 9, solar: 10, arch: 11 };
const LOOK = { home: 1, shop: 1, flats: 2, hotel: 2, mall: 4, office: 3, hospital: 7, school: 6, public: 6, temple: 8, mosque: 0, church: 0, station: 6, shed: 5, roof: 0, monument: 11 };

/** The online copy of the app sends the files packed. */
export async function open(bytes) {
  const [a, b] = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  return a === 31 && b === 139 ? new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : bytes;
}
/** A file of india/buildings.py. */
export function unpack(bytes) {
  const size = new DataView(bytes).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, size))), a = {};
  let at = 4 + size;
  for (const [name, type, n] of head.arrays) { a[name] = new { uint16: Uint16Array, uint8: Uint8Array }[type](bytes, at, n); at += a[name].byteLength; }
  // corners are kept as steps, the four bytes of each number apart: first all to the east, then all to the north
  const n = a.step.length / 8, far = (from) => { const out = new Float64Array(n); let v = 0; for (let i = 0; i < n; i++) out[i] = (v += a.step[from + i] | (a.step[from + n + i] << 8) | (a.step[from + 2 * n + i] << 16) | (a.step[from + 3 * n + i] << 24)) / 1e6; return out; }, east = far(0), north = far(4 * n);
  let ring = 0, corner = 0;
  const some = (name, i) => head[name]?.[i], out = Array.from({ length: head.count }, (_, i) => {
    const rings = [];
    for (let r = 0; r < a.ring[i]; r++) { const one = []; for (const end = corner + a.corner[ring++]; corner < end; corner++) one.push([east[corner], north[corner]]); rings.push(one); }
    return { rings, height: a.height[i] / 10, kind: head.kinds[a.kind[i]], shops: a.shops[i], signs: some('signs', i) ?? [], paint: some('paint', i), roof: some('roof', i), rise: some('rise', i), cap: some('cap', i), lie: some('lie', i), across: some('across', i), bare: some('bare', i), base: 0 };
  });
  for (const [i, [base, of]] of Object.entries(head.up ?? {})) { out[i].base = base; if (of !== undefined) { out[i].of = out[of]; out[of].levels = true; } }
  return out;
}

const spin = (ring) => ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

/** The same building in metres around the trip, with everything about it that is drawn decided. The same building is always decided the same way. */
export function plan(b, metres) {
  const rings = b.rings.map((r) => r.map(metres)), outer = rings[0]; if (outer.length < 3) return null;
  rings.forEach((r, i) => { if (spin(r) > 0 === (i > 0)) r.reverse(); }); // the outline runs left around, so that outside is to the right
  const self = b.of ?? b, high = b.height - (b.base ?? 0); // a part is painted like the building it belongs to
  const x = Math.fround(outer.reduce((s, p) => s + p[0], 0) / outer.length), y = Math.fround(outer.reduce((s, p) => s + p[1], 0) / outer.length), [lon, lat] = self.rings[0][0], seed = chance(Math.round(lon * 1e5) % 9973, Math.round(lat * 1e5) % 9967), r = (n) => chance(seed * 97, n * 3.7, 5);
  const area = Math.abs(spin(outer)), floors = Math.max(1, Math.round(high / FLOOR)), glass = b.kind === 'mall' || (b.kind === 'office' && r(1) < 0.55);
  const mapped = (c) => /^#[0-9a-f]{6}$/i.test(c ?? ''), paint = mapped(b.paint) ? b.paint : pick(PAINT[b.kind] ?? (b.kind === 'flats' || b.kind === 'hotel' ? FLATS : b.kind === 'office' || b.kind === 'mall' ? OFFICE : HOME), r(2));
  return { ...b, rings, x, y, seed, area, floors, paint, reach: Math.max(...outer.map((p) => Math.hypot(p[0] - x, p[1] - y))) + 9, trim: pick(TRIM, r(3)), top: mapped(b.cap) ? b.cap : b.kind === 'monument' ? '#D9CDB2' : pick(ROOF, r(4)), cap: mapped(b.cap) ? b.cap : null, style: (b.bare && (high < 3.2 || LOOK[b.kind] === STYLE.temple)) || (b.kind === 'monument' && (b.base || high < 7)) ? STYLE.plain : glass ? STYLE.glass : LOOK[b.kind] ?? 1 };
}

/** The buildings of a file, neighbours one after the other: what is drawn in one piece is then in one place, and can be left out when it is behind the driver. */
export function together(raw, side = 0.0022) {
  const at = new Map(raw.map((b) => { const [x, y] = b.rings[0][0], i = Math.floor(x / side), j = Math.floor(y / side); return [b, [i, i % 2 ? -j : j]]; }));
  return [...raw].sort((a, b) => at.get(a)[0] - at.get(b)[0] || at.get(a)[1] - at.get(b)[1]);
}
/** Tells a piece how far it reaches, with its shadow on the ground. */
function reach(g) {
  g.computeBoundingBox(); const { min, max } = g.boundingBox; max.x += SHADE[0] * max.z; max.y += SHADE[1] * max.z; min.z = Math.min(min.z, 0);
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere()); return g;
}

/** Collects walls, roofs and lines of many buildings. */
export function mason() {
  const wall = heap({ position: 3, normal: 3, on: 4, look: 4, paint: 3, trim: 3, middle: 4 }), edge = heap({ position: 3, paint: 3, middle: 4 }), known = new Map();
  const colour = (c) => { let v = known.get(c); if (!v) { const k = rgb(c); known.set(c, (v = [k.r, k.g, k.b])); } return v; };
  let m = [0, 0, 1, 1], ink = [0, 0, 0];
  const { position: P, normal: N, on: O, look: L, paint: C, trim: T, middle: M } = wall.lists, { position: EP, paint: EC, middle: EM } = edge.lists;
  const at = (p, n, on, look, paint, trim) => { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); O.push(on[0], on[1], on[2], on[3]); L.push(look[0], look[1], look[2], look[3]); C.push(paint[0], paint[1], paint[2]); T.push(trim[0], trim[1], trim[2]); M.push(m[0], m[1], m[2], m[3]); };
  const it = {
    begin(b, h) { m = [b.x, b.y, b.reach, h + 2]; const c = colour(b.paint); ink = c.map((v, i) => v * [0.36, 0.34, 0.38][i]); },
    line(...points) { for (const p of points) { EP.push(p[0], p[1], p[2]); EC.push(ink[0], ink[1], ink[2]); EM.push(m[0], m[1], m[2], m[3]); } },
    /** An upright wall from a to b. floors, seed and shops steer what the shader draws on it. */
    wall(a, b, z0, z1, style, paint, trim, { floors = 1, seed = 0, shops = 0 } = {}) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) return;
      const n = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l, 0], h = z1 - z0, look = [style, floors, seed, shops], c = colour(paint), t = colour(trim);
      for (const [p, u, z] of [[a, 0, 0], [b, l, 0], [b, l, h], [a, 0, 0], [b, l, h], [a, 0, h]]) at([p[0], p[1], z0 + z], n, [u, l, h, z], look, c, t);
    },
    /** A flat or sloping face with corners that run left around, seen from outside. */
    face(points, paint, style = 0) {
      const [a, b, c] = points, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
      for (let i = 2; i < points.length; i++) for (const p of [points[0], points[i - 1], points[i]]) at(p, n.map((q) => q / l), [p[0], p[1], 0, 0], [style, 1, 0, 0], colour(paint), colour(paint));
    },
    roof(rings, z, paint, style = STYLE.roof) {
      const shape = rings.map((r) => r.map((p) => new THREE.Vector2(p[0], p[1]))), all = shape.flat(), c = colour(paint);
      for (const t of THREE.ShapeUtils.triangulateShape(shape[0], shape.slice(1))) for (const i of t) at([all[i].x, all[i].y, z], [0, 0, 1], [all[i].x, all[i].y, 0, 0], [style, 1, 0, 0], c, c);
    },
    /** A block that stands along a direction. at: the middle of its foot. */
    block([x, y], z, along, l, w, h, paint, { lines = true, top = paint, style = 0 } = {}) {
      const [ax, ay] = along, p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + (ax * i * l) / 2 - (ay * j * w) / 2, y + (ay * i * l) / 2 + (ax * j * w) / 2]);
      p.forEach((a, i) => { const b = p[(i + 1) % 4]; it.wall(a, b, z, z + h, style, paint, paint); if (lines) it.line([...a, z + h], [...b, z + h], [...a, z], [...a, z + h]); });
      it.face(p.map((q) => [...q, z + h]), top);
    },
    /** A round body from a list of [radius, height above its foot]. */
    round([x, y], z, rings, paint, sides = 10) {
      for (let i = 1; i < rings.length; i++) for (let k = 0; k < sides; k++) {
        const c = (r, q) => [x + Math.cos((q / sides) * 6.2832) * r, y + Math.sin((q / sides) * 6.2832) * r], [r0, h0] = rings[i - 1], [r1, h1] = rings[i];
        const f = [[...c(r0, k), z + h0], [...c(r0, k + 1), z + h0], [...c(r1, k + 1), z + h1], [...c(r1, k), z + h1]]; it.face(r1 < 0.01 ? f.slice(0, 3) : r0 < 0.01 ? [f[0], f[2], f[3]] : f, paint);
      }
    },
    get empty() { return wall.empty; },
    done: () => ({ wall: reach(wall.done()), edge: reach(edge.done()) })
  };
  return it;
}

/** Is a spot inside an outline? */
export function inside(p, ring) {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > p[1] !== ring[j][1] > p[1] && p[0] < ((ring[j][0] - ring[i][0]) * (p[1] - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) on = !on;
  return on;
}
/** Metres from a spot to the nearest side of an outline. */
const rim = (p, ring) => Math.min(...ring.map((a, i) => { const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]); }));

/** One building. near: with everything that stands out of its walls and on its roof.
    faces: for each side of the outline 0 a side street or yard, 1 a street, 2 a main road, -1 the wall of a neighbour. Returns where its signs hang. */
export function raise(it, b, { near = false, stretch = 1, faces = [] } = {}) {
  const outer = b.rings[0], foot = (b.base ?? 0) * stretch, r = (n) => chance(b.seed * 97, n * 3.7, 5), boards = [], n = outer.length;
  // a roof whose shape was mapped takes its part of the height
  const frame = shaped(b.roof) && b.kind !== 'roof' ? box(outer) : null, full = peak(b, frame), up = frame ? rise(b, frame, full - (b.base ?? 0)) * stretch : 0, h = full * stretch - up, high = h - foot;
  it.begin(b, h + up);
  if (b.kind === 'roof') { // a canopy on posts
    it.roof(b.rings, h, b.paint, 0);
    outer.forEach((a, i) => { const c = outer[(i + 1) % n]; it.wall(a, c, h - 0.5, h, 0, b.paint, b.paint); it.line([...a, h], [...c, h]); if (near && !foot) it.block(a, 0, [1, 0], 0.3, 0.3, h - 0.5, '#8E979A', { lines: false }); });
    return boards;
  }
  // the roof lies a little lower than the top of the walls, as on nearly every house here
  const worship = b.kind === 'temple' || b.kind === 'mosque' || b.kind === 'church', pitched = !frame && !b.bare && !b.of && near && outer.length === 4 && b.rings.length === 1 && (b.kind === 'shed' || b.kind === 'church');
  const rail = near && !frame && !b.bare && !pitched && b.style !== STYLE.shed ? Math.min(1, high * 0.2) : 0, base = b.kind === 'temple' && b.area < 500 && !b.bare && !frame ? Math.min(h, 4) : h, walls = (base - foot) / stretch;
  if (high > 0.05) b.rings.forEach((ring, k) => ring.forEach((a, i) => {
    const c = ring[(i + 1) % ring.length], f = k ? 0 : faces[i] ?? 0, l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l < 0.05) return;
    const shops = !foot && !b.bare && f > 0 && (b.shops || b.kind === 'shop' || b.kind === 'mall' || (f === 2 && !worship && !['school', 'hospital', 'public', 'shed', 'monument'].includes(b.kind) && r(6) < 0.7)) ? 1 : 0;
    it.wall(a, c, foot, base + rail, f < 0 || (b.style === STYLE.arch && l < walls * 0.4) ? STYLE.plain : b.style, b.paint, b.trim, { floors: Math.max(1, Math.round(walls / FLOOR)) + rail / (walls / Math.max(1, Math.round(walls / FLOOR))), seed: b.seed, shops });
    it.line([...a, base + rail], [...c, base + rail], [...a, foot], [...a, base + rail]);
    if (!near || f < 0 || k) return;
    const d = [(c[0] - a[0]) / l, (c[1] - a[1]) / l], out = [d[1], -d[0]], spot = (u, o) => [a[0] + d[0] * u + out[0] * o, a[1] + d[1] * u + out[1] * o];
    if (f > 0 && b.signs.length) boards.push({ a, d, out, l, shops, h: base + rail, b });
    // balconies: a slab and a rail in front of the same bays that the wall shows as doors
    const bay = b.style === STYLE.flats ? 3.6 : 3.2, bays = Math.max(1, Math.round(l / bay)), wide = l / bays, storey = high / b.floors;
    if (!b.bare && (b.style === STYLE.flats || (b.style === STYLE.home && b.floors > 1 && f > 0)) && l > 4) for (let q = 0; q < bays; q++) {
      if (b.style === STYLE.flats ? (q + Math.floor(b.seed * 3)) % 3 !== 0 : chance(q, b.seed * 31, 2) > 0.55) continue;
      for (let s = shops || b.style === STYLE.home ? 1 : 0; s < Math.min(b.floors, 24); s++) {
        const z = foot + s * storey, deep = b.style === STYLE.flats ? 1.3 : 1.05; if (z < 2) continue;
        it.block(spot((q + 0.5) * wide, deep / 2), z - 0.12, d, wide * 0.92, deep, 0.16, '#F2EDE0', { lines: false });
        const e = [spot((q + 0.04) * wide, deep), spot((q + 0.96) * wide, deep)]; it.wall(e[0], e[1], z, z + 0.95, 0, b.style === STYLE.flats ? b.trim : pick([b.trim, b.paint, '#F6F2E6'], r(7)), b.paint); it.line([...e[0], z + 0.95], [...e[1], z + 0.95], [...e[0], z], [...e[1], z]);
      }
    }
  }));
  if (foot > 2 && b.bare) it.roof(b.rings, foot, b.paint, STYLE.plain); // seen from below
  if (frame) {
    const tiles = b.cap ?? (['dome', 'onion', 'cone'].includes(b.roof) || b.bare ? b.paint : pick(['#A65A3C', '#8FA3AB', '#B9C2C4', '#A9492F'], r(8)));
    crown(b, outer, h, up, (points, wall) => it.face(points, wall ? b.paint : tiles, !wall && b.kind === 'shed' ? STYLE.shed : STYLE.plain)); return boards;
  }
  if (pitched) {
    const L = (i) => Math.hypot(outer[(i + 1) % 4][0] - outer[i][0], outer[(i + 1) % 4][1] - outer[i][1]), q = L(0) >= L(1) ? outer : [outer[1], outer[2], outer[3], outer[0]], mid = (p, s) => [(p[0] + s[0]) / 2, (p[1] + s[1]) / 2];
    const up = Math.min(L(0), L(1)) * (b.kind === 'church' ? 0.45 : 0.16), e = mid(q[1], q[2]), g = mid(q[3], q[0]), c = b.kind === 'church' ? '#A9492F' : pick(['#8FA3AB', '#A65A3C', '#B9C2C4', '#6F8C8E'], r(8));
    it.face([[...q[0], h], [...q[1], h], [...e, h + up], [...g, h + up]], c, STYLE.shed); it.face([[...q[2], h], [...q[3], h], [...g, h + up], [...e, h + up]], c, STYLE.shed);
    it.face([[...q[1], h], [...q[2], h], [...e, h + up]], b.paint); it.face([[...q[3], h], [...q[0], h], [...g, h + up]], b.paint);
    it.line([...g, h + up], [...e, h + up], [...q[1], h], [...e, h + up], [...e, h + up], [...q[2], h], [...q[3], h], [...g, h + up], [...g, h + up], [...q[0], h]);
    if (b.kind === 'church') { const t = spotIn(g, e, 1.6), s = Math.min(4, Math.min(L(0), L(1)) * 0.4), way = dir(g, e); it.block(t, 0, way, s, s, h + up + 3, b.paint); it.round(t, h + up + 3, [[s * 0.62, 0], [0, s * 1.6]], '#A9492F', 4); it.block(t, h + up + 3 + s * 1.5, way, 0.2, 0.2, 2, '#FDFDFB', { lines: false }); it.block(t, h + up + 4.1 + s * 1.5, way, 0.2, 1.2, 0.2, '#FDFDFB', { lines: false }); }
    return boards;
  }
  it.roof(b.rings, base, b.style === STYLE.shed ? b.cap ?? '#A9B4B6' : b.top);
  if (b.bare) return boards;
  const mid = [b.x, b.y], ok = inside(mid, outer), first = dir(outer[0], outer[1]);
  if (b.kind === 'temple' && ok) { // a tower of painted storeys that gets smaller, with a barrel on top
    const s = Math.min(9, Math.sqrt(b.area) * 0.8), steps = near ? 5 : 3, tall = Math.max(5, Math.min(b.height * stretch * 1.1, s * 1.7)); let z = base;
    for (let i = 0; i < steps; i++) { const w = s * (1 - i * (0.62 / steps)), d = tall / steps; it.block(mid, z, first, w, w * 0.72, d, pick(['#E9A13B', '#4FA3A5', '#D9644A', '#E8C75A', '#6FA86B', '#D98AA0'], chance(i, b.seed * 9)), { style: STYLE.temple }); z += d; }
    it.block(mid, z, first, s * 0.42, s * 0.3, s * 0.2, '#E9A13B'); for (const o of [-1, 0, 1]) it.round([mid[0] + first[0] * o * s * 0.14, mid[1] + first[1] * o * s * 0.14], z + s * 0.2, [[0.28, 0], [0.34, 0.4], [0.05, 0.9]], '#D8A21E', 6);
    return boards;
  }
  if (!near || (!b.of && b.levels)) return boards; // the middle of a building with levels is under the next one
  if (b.kind === 'mosque' && ok) {
    const s = Math.min(6, Math.sqrt(b.area) * 0.28); it.round(mid, base, [[s, 0], [s, 0.6], [s * 1.08, s * 0.4], [s * 0.94, s * 0.8], [s * 0.6, s * 1.15], [s * 0.12, s * 1.4], [0, s * 1.75]], '#4E8F6B', 14);
    outer.slice(0, 4).forEach((p) => it.round(spotIn(p, mid, 1), 0, [[0.8, 0], [0.7, h + 5], [1, h + 5.2], [0.8, h + 6], [0, h + 7.6]], '#F6F6EE', 8)); return boards;
  }
  // on the roof: the head of the stairs, the tank on it, water heaters that look south, machines on offices
  const inner = (px, py, d) => inside([px, py], outer) && rim([px, py], outer) > d, side = [-first[1], first[0]];
  const place = (u, v) => [mid[0] + first[0] * u + side[0] * v, mid[1] + first[1] * u + side[1] * v], span = Math.sqrt(b.area);
  if (b.style === STYLE.glass || b.style === STYLE.office || b.kind === 'hospital') {
    for (let i = 0; i < Math.min(7, 2 + b.area / 260); i++) { const p = place((r(20 + i) - 0.5) * span * 0.75, (r(30 + i) - 0.5) * span * 0.75); if (inner(...p, 2.4)) it.block(p, base, first, 2.2 + r(40 + i) * 3, 1.8 + r(50 + i) * 1.6, 1.3 + r(60 + i) * 1.3, pick(['#C9CDCB', '#AEB6B8', '#DAD6CA'], r(70 + i))); }
    if (b.kind === 'hospital') { const p = place(0, 0); if (inner(...p, 1.5)) { it.block(p, base, first, 3.6, 0.5, 3.6, '#FDFDFB'); it.block(p, base + 1.4, first, 2.6, 0.62, 0.8, '#D8322B', { lines: false }); it.block(p, base + 0.5, first, 0.8, 0.62, 2.6, '#D8322B', { lines: false }); } }
  } else if (b.area > 28 && b.style !== STYLE.shed) {
    const lots = b.style === STYLE.flats ? Math.min(3, 1 + Math.floor(b.area / 500)) : 1;
    for (let i = 0; i < lots; i++) {
      const p = place((r(11 + i) - 0.5) * span * 0.6, (r(14 + i) - 0.5) * span * 0.6), w = Math.min(3, span * 0.3); if (!inner(...p, w * 0.62)) continue;
      const tall = 2.3; it.block(p, base, first, w * 1.25, w, tall, b.paint, { top: b.top });
      const c = pick(['#2A2C33', '#2A2C33', '#F3F3EE', '#3C6FB0'], r(17 + i)); it.round(p, base + tall, [[0.75, 0], [0.75, 1.15], [0.35, 1.45], [0, 1.5]], c, 9);
    }
    for (let i = 0; i < 2; i++) { const p = place((r(80 + i) - 0.5) * span * 0.7, (r(84 + i) - 0.5) * span * 0.7); if (r(88 + i) > 0.5 || !inner(...p, 1.7)) continue; const [x, y] = p, z = base + 0.35; it.face([[x - 1, y - 0.9, z], [x + 1, y - 0.9, z], [x + 1, y + 0.7, z + 1.1], [x - 1, y + 0.7, z + 1.1]], '#27406B', STYLE.solar); it.block([x, y + 0.85], z + 1, [1, 0], 2.1, 0.5, 0.5, '#E9ECEA', { lines: false }); }
  }
  return boards;
}
function dir(a, b) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }
function spotIn(a, b, d) { const u = dir(a, b); return [a[0] + u[0] * d, a[1] + u[1] * d]; }

/** The boards with names, all on one picture. They hang over the shops, or stand on the roof of a large building. */
export function hang(boards, kit, most = 12) {
  if (!boards.length) return null;
  const W = 1536, H = 64, rows = 4, cols = 3, canvas = document.createElement('canvas'), h = heap({ position: 3, uv: 2, middle: 4, normal: 3 }), taken = new Map(); canvas.width = W; canvas.height = H * rows;
  const c = canvas.getContext('2d'); let k = 0;
  c.font = '700 38px "NL Grot"'; c.textBaseline = 'middle';
  for (const o of boards) {
    const used = taken.get(o.b) ?? 0; if (used >= o.b.signs.length || k >= most) continue;
    const large = !used && !o.shops && o.h > 9, tall = large ? 2.4 : 1.35; let u = 0.4;
    for (let i = used; i < o.b.signs.length && k < most; i++) {
      const text = o.b.signs[i].toLowerCase(), px = Math.min(W / cols, c.measureText(text).width + 40), w = (px / H) * tall; if (w > o.l - u - 0.2 && !(large && w < o.l * 1.4)) break;
      const x = (k % cols) * (W / cols), y = Math.floor(k / cols) * H, back = large ? '#F6F2E6' : pick(BOARD, chance(o.b.seed * 50, i, 9)), z = large ? o.h + 0.15 : 2.75; k++;
      c.fillStyle = back; c.fillRect(x, y, px, H); c.fillStyle = ['#F2C230', '#F6F2E6'].includes(back) ? '#1B1D22' : '#FFFFFF'; c.fillText(text, x + 20, y + H / 2 + 2, px - 40);
      const s = large ? (o.l - w) / 2 : u, p = (d, q) => [o.a[0] + o.d[0] * d + o.out[0] * 0.35, o.a[1] + o.d[1] * d + o.out[1] * 0.35, z + q], t = [x / W, (x + px) / W, 1 - (y + H) / canvas.height, 1 - y / canvas.height];
      for (const [d, q, tu, tv] of [[s, 0, t[0], t[2]], [s + w, 0, t[1], t[2]], [s + w, tall, t[1], t[3]], [s, 0, t[0], t[2]], [s + w, tall, t[1], t[3]], [s, tall, t[0], t[3]]]) { h.push('position', ...p(d, q)); h.push('uv', tu, tv); h.push('middle', o.b.x, o.b.y, o.b.reach, o.b.height + 2); h.push('normal', o.out[0], o.out[1], 0); }
      u += w + 0.5; taken.set(o.b, i + 1); if (large) break;
    }
  }
  if (h.empty) return null;
  const picture = new THREE.CanvasTexture(canvas); picture.colorSpace = THREE.NoColorSpace; picture.anisotropy = 4;
  return new THREE.Mesh(h.done(), kit.board(picture));
}

/** The names of the map tiles of one level within some degrees of a spot, the nearest first. */
export function around(z, lon, lat, d) {
  const n = 2 ** z, col = (v) => ((v + 180) / 360) * n, row = (v) => ((1 - Math.asinh(Math.tan((v * Math.PI) / 180)) / Math.PI) / 2) * n, u = col(lon) - 0.5, v = row(lat) - 0.5, out = [];
  for (let x = Math.floor(col(lon - d)); x <= Math.floor(col(lon + d)); x++) for (let y = Math.floor(row(lat + d)); y <= Math.floor(row(lat - d)); y++) out.push([`${x}-${y}`, Math.hypot(x - u, y - v)]);
  return out.sort((a, b) => a[1] - b[1]).map(([name]) => name);
}

/** The way the files are written. Browsers keep them for a day, so a new way needs a new address. */
const WRITTEN = 2;
/** The files of a city, each asked for once: its houses in tiles of level 15, and only the high ones, for a wide view, in tiles of level 12. */
export function library(city, send = fetch) {
  const held = new Map(); let some = false, asked = 0;
  const tile = (name) => { if (!held.has(name)) held.set(name, send(`/api/buildings?city=${city}&tile=${name}&v=${WRITTEN}`).then(async (r) => { const list = r.ok ? unpack(await open(await r.arrayBuffer())) : []; asked++; some ||= list.length > 0; return list; }).catch(() => { held.delete(name); return []; })); return held.get(name); };
  return {
    tile,
    /** Does this city have no buildings of its own? Known once a tile was asked for. */
    none: () => asked > 0 && !some,
    around: (lon, lat, d) => around(Z, lon, lat, d),
    /** The tiles of high buildings within some degrees of a line. */
    far: (line, d) => [...new Set(line.flatMap(([lon, lat]) => around(FAR, lon, lat, d)))].map((n) => `far-${n}`)
  };
}
