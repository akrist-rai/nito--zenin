// The city around the driver, from the tiles the map has already loaded: buildings, trees where the map has green, and traffic.
import * as THREE from 'three';
import { chance, hang, inside, mason, plan, raise, together } from './houses.js';
import { plain } from './towers.js';
import { lights, net, paint, shade, surface } from './roads.js';
import { traffic } from './traffic.js';

const BUSY = 480, NEAR = 260, CELL = 6, BLOCK = 64, LOT = 20; // metres
const rings = (f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []);
const paths = (f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : []);

/** kit: the shaders. metres and globe: longitude and latitude to metres and back. route: the trip in metres, or null for the plan, which has no trees and no traffic.
    reach: how far buildings are drawn. stretch: how much taller than real. files: the buildings of the city, those of the map if it has none. Without files only what is given to `add` is drawn.
    floor: the scene for what lies flat on the ground. streets: the street files of the city. road: the streets of the trip, as the route server names them, and scale: how much larger than real vehicles are drawn. */
export function town({ map, scene, kit, things, metres, globe, floor = null, streets = null, road = [], scale = 1, route = null, reach = 1150, stretch = 1, files = null }) {
  const known = new Map(), trees = new Map(), queue = [[], [], []];
  const blocks = new Map(), roads = new Map(), done = kit.uniforms.done.value;
  let last = null, dead = false, busy = false;
  const tiles = (layer, filter) => map.querySourceFeatures('omt', { sourceLayer: layer, filter });
  const web = net(metres), painted = new Map(), taken = new Set(road.map((r) => r[1])), crossings = []; let lamps = []; let bridges = shade([]), cars = null, asking = new Set(), signals = [], clock = 0;
  /** Is this spot within some metres of the trip? */
  const onRoute = (x, y, near = 13) => route.some((q, i) => { if (!i) return false; const p = route[i - 1], dx = q[0] - p[0], dy = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] + dx * t - x, p[1] + dy * t - y) < near; });

  // the trip every few metres, to find what stands over it
  const steps = []; if (route) for (let i = 1; i < route.length; i++) { const [p, q] = [route[i - 1], route[i]], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6) || 1; for (let k = 0; k < n; k++) steps.push([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]); }
  const half = Math.min(9, Math.max(4, ...road.map((r) => r[3])) / 2);
  /** A building over the road or on it, such as a metro station or its entrance: it would hide the trip and is left out. */
  const over = (b) => steps.some((p) => Math.abs(p[0] - b.x) < b.reach + half && Math.abs(p[1] - b.y) < b.reach + half && (inside(p, b.rings[0]) || Math.hypot(p[0] - b.x, p[1] - b.y) < half - 0.5));
  // Work that would hold up the picture is cut in pieces: a few milliseconds of it before each picture. turn: 0 what is near the driver, 1 what is further away, 2 what only fills the distance.
  const left = (upTo = 2) => queue.slice(0, upTo + 1).reduce((n, q) => n + q.length, 0);
  let opening = true; // until everything stood once, there is little to look at and more of each picture goes into building
  function later(job, turn = 0) {
    queue[turn].push(job); if (busy) return;
    const go = () => {
      if (dead) return;
      const start = performance.now(), spent = () => performance.now() - start;
      while (left() && spent() < (left(1) ? (opening ? 40 : 10) : opening ? 16 : 6)) queue.find((q) => q.length).shift()();
      map.triggerRepaint(); if (left()) requestAnimationFrame(go); else { busy = false; opening &&= !known.size || ![...known.values()].every((t) => t.all); }
    };
    busy = true; requestAnimationFrame(go);
  }
  /** Is this file or tile one of those around the driver? */
  const close = (book, name) => !!last && book.around(...globe(last.x, last.y), (NEAR + 60) / 111195).includes(name);
  function put(built, far) {
    const { wall, edge } = built.done(), end = far ? 'Far' : '', parts = [new THREE.Mesh(wall, kit[`wall${end}`]), new THREE.LineSegments(edge, kit[`edge${end}`]), new THREE.Mesh(wall, kit[`wallShade${end}`])];
    parts.forEach((o, i) => { o.renderOrder = [5, 6, 8][i]; scene.add(o); });
    return parts;
  }
  const take = (parts) => parts.forEach((o) => { scene.remove(o); o.geometry.dispose(); o.material.uniforms.picture?.value.dispose(); });

  const block = (v) => Math.floor(v / BLOCK), key = (i, j) => i * 100003 + j;
  function note(map, k, b) { const l = map.get(k); if (l) l.push(b); else map.set(k, [b]); }
  /** The buildings of one file. First it is only worked out where they are, for the detailed ones near the driver; then they are drawn plainly, some hundred at a time. A part goes where its building goes. */
  function stock(name, raw) {
    const mine = known.get(name); if (!mine || mine.all) return;
    raw = together(raw); const all = [], own = new Map(), lots = new Map(), now = () => known.get(name) === mine;
    const turn = route && !close(files, name) ? 1 : 0;
    for (let i = 0; i < raw.length; i += 600) later(() => {
      if (!now()) return;
      for (const r of raw.slice(i, i + 600)) {
        const b = plan(r, metres); if (!b) continue;
        b.main = r.of ? plan(r.of, metres) ?? b : b; if (route && (over(b) || (b.main !== b && over(b.main)))) continue;
        all.push(b); if (!route) continue;
        note(own, key(block(b.x), block(b.y)), b);
        const xs = b.rings[0].map((p) => p[0]), ys = b.rings[0].map((p) => p[1]);
        for (let x = Math.floor(Math.min(...xs) / LOT); x <= Math.max(...xs) / LOT; x++) for (let y = Math.floor(Math.min(...ys) / LOT); y <= Math.max(...ys) / LOT; y++) note(lots, key(x, y), b);
      }
    }, turn);
    later(() => {
      if (!now()) return;
      Object.assign(mine, { all, own, lots }); if (route) surround();
      for (let i = 0; i < all.length; i += 250) later(() => { if (!now()) return; const it = mason(); for (const b of all.slice(i, i + 250)) raise(it, b, { stretch }); if (!it.empty) mine.parts.push(...put(it, true)); }, 2);
    }, turn);
  }

  /** Where the streets run near the driver: 2 a main road, 1 any other. */
  function pave() {
    roads.clear(); const R = NEAR + 170;
    for (const p of web.pieces()) {
      if (p.level || Math.hypot(p.x - last.x, p.y - last.y) > R + p.reach) continue;
      const v = p.rank > 1 ? 2 : 1;
      for (let i = 1; i < p.line.length; i++) {
        const [a, b] = [p.line[i - 1], p.line[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5) || 1;
        for (let k = 0; k <= n; k++) { const c = key(Math.floor((a[0] + ((b[0] - a[0]) * k) / n) / CELL), Math.floor((a[1] + ((b[1] - a[1]) * k) / n) / CELL)); if (!(roads.get(c) >= v)) roads.set(c, v); }
      }
    }
  }
  /** Brings in the streets around the driver, and paints those that are near once everything next to them is there. */
  function lay() {
    const at = globe(last.x, last.y), want = streets.around(...at, 1250 / 111195), near = streets.around(...at, 560 / 111195); let less = false;
    for (const name of [...web.tiles.keys()]) if (!want.includes(name)) { web.drop(name); unpaint(name); less = true; }
    if (less) spread();
    for (const name of want) if (!web.has(name) && !asking.has(name)) { asking.add(name); streets.tile(name).then((t) => { asking.delete(name); if (dead || !t) return; later(() => { web.add(name, t); if (!asking.size) { spread(); ready(); } else if (!roads.size && streets.around(...at, (NEAR + 60) / 111195).every((n) => web.has(n))) { spread(); pave(); surround(); } }, close(streets, name) ? 0 : 1); }); }
    for (const name of [...painted.keys()]) if (!near.includes(name)) unpaint(name);
    furniture(); if (!asking.size) ready();
  }
  /** The surfaces of all streets: tunnels under the rest, bridges with their shadow above it. */
  let ways = [];
  function spread() {
    map.getSource('roads')?.setData(web.named()); bridges = shade([...web.pieces()].filter((p) => p.level === 1));
    const old = ways; ways = [];
    [2, 0, 1].forEach((level, n) => { const g = surface(web, level); if (g) kit.levels[level].forEach((m, i) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = n + i * 0.1; floor.add(o); ways.push(o); }); });
    for (const o of old) { floor.remove(o); o.geometry.dispose(); }
  }
  function unpaint(name) { const t = painted.get(name); if (!t) return; if (t.mesh) { floor.remove(t.mesh); t.mesh.geometry.dispose(); } painted.delete(name); }
  function ready() {
    if (!last || !web.tiles.size) return;
    pave(); surround();
    crossings.length = 0; for (const p of web.pieces()) if (taken.has(p.id)) for (const end of [0, 1]) if (web.end(p, end).big) { const [x, y] = end ? p.line.at(-1) : p.line[0]; crossings.push({ x, y, turn: web.leave(p, end) }); }
    cars ??= traffic(web, { taken, go: (...a) => lights(crossings)(...a), scale }); cars.fill(last);
    for (const name of streets.around(...globe(last.x, last.y), 560 / 111195)) if (!painted.has(name) && web.has(name)) {
      painted.set(name, { stand: null });
      later(() => { const mine = painted.get(name); if (!mine) return; const { geometry, stand } = paint(web, name, bridges); mine.stand = stand; if (geometry) { mine.mesh = new THREE.Mesh(geometry, kit.ground); mine.mesh.frustumCulled = false; mine.mesh.renderOrder = 1.6; floor.add(mine.mesh); } furniture(); });
    }
    later(() => plant(last), 2);
  }
  /** Where the light of a lamp hangs, from its post. */
  const heads = (sides) => (t) => sides.map((s) => ({ x: t.x - Math.sin(t.turn) * s * 2.1, y: t.y + Math.cos(t.turn) * s * 2.1 }));
  function furniture() { const all = [...painted.values()].map((t) => t.stand).filter(Boolean); lamps = [...all.flatMap((t) => t.lamp).flatMap(heads([1])), ...all.flatMap((t) => t.lamps).flatMap(heads([1, -1]))]; for (const k of ['bush', 'lamp', 'lamps']) things.fill(k, all.flatMap((t) => t[k]).filter((t) => Math.hypot(t.x - last.x, t.y - last.y) < 460).map((t) => ({ ...t, z: 0 }))); signals = all.flatMap((t) => t.signal); }

  /** Which sides of a building look at a street: 2 a main road, 1 any other, 0 none, -1 another building. */
  const sides = (b) => b.rings[0].map((a, i, o) => {
    const c = o[(i + 1) % o.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, out = [(c[1] - a[1]) / l, -(c[0] - a[0]) / l], mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], at = (d) => [mid[0] + out[0] * d, mid[1] + out[1] * d];
    const hit = (d) => { const p = at(d), k = key(Math.floor(p[0] / LOT), Math.floor(p[1] / LOT)); for (const t of known.values()) for (const q of t.lots?.get(k) ?? []) if (q.main !== b.main && q.height > Math.max(b.base, b.height * 0.5) && inside(p, q.rings[0])) return true; return false; };
    if (hit(0.8)) return -1;
    let best = 0; for (const d of [3, 7, 11, 15]) { if (hit(d)) break; const p = at(d); best = Math.max(best, roads.get(key(Math.floor(p[0] / CELL), Math.floor(p[1] / CELL))) ?? 0); }
    return best;
  });

  const mark = (i, j, v) => { done.image.data[(((j % 64) + 64) % 64) * 64 + (((i % 64) + 64) % 64)] = v ? 255 : 0; done.needsUpdate = true; };
  const forget = (k) => { const b = blocks.get(k); take(b.parts); if (b.up) mark(b.i, b.j, 0); blocks.delete(k); };
  /** The blocks around the driver, with everything that belongs on the buildings. Each is built once, the nearest first. */
  function surround() {
    if (streets && !roads.size) return; // the roads say where the shops are and what stands in the way
    const reach = Math.ceil(NEAR / BLOCK), ci = block(last.x), cj = block(last.y), want = [];
    for (const [k, b] of blocks) if (Math.hypot(b.x - last.x, b.y - last.y) > NEAR + 110) forget(k);
    for (let i = ci - reach; i <= ci + reach; i++) for (let j = cj - reach; j <= cj + reach; j++) {
      const x = (i + 0.5) * BLOCK, y = (j + 0.5) * BLOCK, far = Math.hypot(x - last.x, y - last.y); if (far > NEAR + 30 || blocks.has(key(i, j))) continue;
      // wait until the streets here are known, and every file that has a part of this block and its neighbours
      if (streets && streets.around(...globe(x, y), 0).some((n) => !web.has(n))) continue;
      if (files && [[-60, -60], [60, -60], [60, 60], [-60, 60]].some(([a, b]) => files.around(...globe(x + a, y + b), 0).some((n) => !known.get(n)?.all))) continue;
      want.push({ i, j, x, y, far, parts: [] });
    }
    for (const w of want.sort((a, b) => a.far - b.far)) { const k = key(w.i, w.j); blocks.set(k, w); later(() => { if (blocks.get(k) === w) furnish(w, k); }); }
  }
  /** A building in the middle of a main road, such as the way down to a metro station. */
  function inTheWay(b) {
    const i = Math.floor(b.x / CELL), j = Math.floor(b.y / CELL); let close = false;
    for (let u = -2; u < 3; u++) for (let v = -2; v < 3; v++) close ||= roads.get(key(i + u, j + v)) === 2;
    if (close) for (const p of web.pieces()) if (p.rank > 1 && !p.level && Math.hypot(p.x - b.x, p.y - b.y) < p.reach + 12) {
      const on = ([x, y], half) => p.line.some((r, n) => { if (!n) return false; const q = p.line[n - 1], dx = r[0] - q[0], dy = r[1] - q[1], t = Math.max(0, Math.min(1, ((x - q[0]) * dx + (y - q[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(q[0] + dx * t - x, q[1] + dy * t - y) < half; });
      if (on([b.x, b.y], p.width / 2) || (b.area < 250 && b.rings[0].filter((c) => on(c, p.width / 2 - 0.4)).length > 1)) return true;
    }
    return false;
  }
  function furnish(w, k) {
    const it = mason(), boards = [];
    for (const t of known.values()) for (const b of t.own?.get(k) ?? []) if (!inTheWay(b.main)) boards.push(...raise(it, b, { near: true, faces: sides(b) }));
    if (!it.empty) w.parts = put(it, false);
    const names = hang(boards, kit); if (names) { names.frustumCulled = false; names.renderOrder = 7; scene.add(names); w.parts.push(names); }
    w.up = true; mark(w.i, w.j, 1);
  }

  const drop = (name) => { take(known.get(name).parts); known.delete(name); };
  async function build(me) {
    if (!files) return;
    const [lon, lat] = globe(me.x, me.y), want = files.around(lon, lat, reach / 111195);
    for (const name of [...known.keys()]) if (!want.includes(name)) drop(name);
    await Promise.all(want.filter((name) => !known.has(name)).map((name) => { known.set(name, { parts: [] }); return files.tile(name).then((raw) => { if (!dead) stock(name, raw); }); }));
    if (dead || !files.none?.()) return;
    files = plain(map); for (const name of [...known.keys()]) drop(name); for (const k of [...blocks.keys()]) forget(k);
    build(last);
  }

  function plant(me) {
    const G = 15, R = 750;
    for (const layer of ['landcover', 'park']) for (const f of tiles(layer)) for (const poly of rings(f)) {
      const ring = poly[0].map(metres), xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
      for (let i = Math.floor(Math.max(Math.min(...xs), me.x - R) / G); i * G < Math.min(Math.max(...xs), me.x + R); i++) for (let j = Math.floor(Math.max(Math.min(...ys), me.y - R) / G); j * G < Math.min(Math.max(...ys), me.y + R); j++) {
        const id = `${i},${j}`, x = (i + chance(i, j) * 0.8) * G, y = (j + chance(j, i) * 0.8) * G;
        if (!trees.has(id) && trees.size < 2000 && inside([x, y], ring) && !onRoute(x, y) && ![[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].some(([a, b]) => roads.has(key(Math.floor((x + a) / CELL), Math.floor((y + b) / CELL))))) trees.set(id, { x, y, z: 0, turn: chance(i, j, 1) * 6, size: 2.6 + chance(i, j, 2) * 1.8 });
      }
    }
    for (const [k, dark] of [['tree', false], ['dark tree', true]]) things.fill(k, [...trees.values()].filter((t) => t.turn > 3.6 === dark));
  }

  return {
    drop() { dead = true; for (const t of known.values()) take(t.parts); for (const k of [...blocks.keys()]) forget(k); for (const k of [...painted.keys()]) unpaint(k); },
    /** Draws a list of buildings under a name, and `keep` drops every name that is not in a list. */
    add(name, list) { if (known.has(name)) return; known.set(name, { parts: [] }); stock(name, list); },
    keep(names) { for (const name of [...known.keys()]) if (!names.includes(name)) drop(name); },
    /** Adds what has come near since the last time, and drops what is far behind. */
    grow(me, force = false) {
      const moved = last ? Math.hypot(me.x - last.x, me.y - last.y) : Infinity;
      if (!force && moved < (route ? 80 : reach * 0.25)) return;
      last = { x: me.x, y: me.y };
      build(me);
      if (!route) return;
      surround();
      for (const [k, t] of trees) if (Math.hypot(t.x - me.x, t.y - me.y) > 900) trees.delete(k);
      lay();
    },
    /** Moves the traffic by some seconds and hands every vehicle to `put`. */
    move(seconds, me, put) {
      if (!cars) return;
      clock += seconds; cars.move(seconds, clock, me);
      cars.each((c, x, y, turn, size, p) => { if (Math.hypot(x - me.x, y - me.y) < BUSY && (p.level || !bridges.has(x, y))) put(c.kind, x, y, turn, size, c.hue); });
      const go = lights(crossings), near = signals.filter((s) => Math.hypot(s.x - me.x, s.y - me.y) < 480).map((s) => ({ ...s, z: 0, on: go(s.x, s.y, s.turn, clock, me) }));
      things.fill('go', near.filter((s) => s.on)); things.fill('halt', near.filter((s) => !s.on));
    },
    get lamps() { return lamps; },
    get counts() { return { buildings: [...known.values()].reduce((s, t) => s + (t.all?.length ?? 0), 0), waiting: left(), soon: left(1), blocks: [...blocks.values()].filter((b) => b.up).length, trees: trees.size, streets: [...web.tiles.values()].flat().length, cars: cars ? [...cars.lines.values()].reduce((s, q) => s + q.list.length, 0) : 0 }; }
  };
}
