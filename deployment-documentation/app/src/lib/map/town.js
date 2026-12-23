// The city around the driver, from the tiles the map has already loaded: buildings, trees where the map has green, and traffic.
import * as THREE from 'three';
import { chance, hang, inside, mason, plan, raise } from './houses.js';
import { along, measure } from './ride.js';

const BUSY = 480, NEAR = 260, CELL = 6, BLOCK = 64, LOT = 20; // metres
const rings = (f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []);
const paths = (f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : []);

/** kit: the shaders. metres and globe: longitude and latitude to metres and back. route: the trip in metres, or null for the plan, which has no trees and no traffic.
    reach: how far buildings are drawn. stretch: how much taller than real. files: the buildings of the city. list: these buildings and no others. */
export function town({ map, scene, kit, things, metres, globe, route = null, reach = 1150, stretch = 1, files = null, list = null }) {
  const known = new Map(), trees = new Map(), cars = new Map(), jobs = [];
  const blocks = new Map(), roads = new Map(), done = kit.uniforms.done.value;
  let last = null, dead = false, busy = false;
  const tiles = (layer, filter) => map.querySourceFeatures('omt', { sourceLayer: layer, filter });
  /** Is this spot within some metres of the trip? */
  const onRoute = (x, y, near = 13) => route.some((q, i) => { if (!i) return false; const p = route[i - 1], dx = q[0] - p[0], dy = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] + dx * t - x, p[1] + dy * t - y) < near; });

  // the lane of the trip in small squares: other traffic is not drawn on it
  const lane = new Set(); if (route) for (let i = 1; i < route.length; i++) { const [p, q] = [route[i - 1], route[i]], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2) || 1; for (let k = 0; k <= n; k++) for (const [a, b] of [[0, 0], [2.6, 0], [-2.6, 0], [0, 2.6], [0, -2.6]]) lane.add(Math.floor((p[0] + ((q[0] - p[0]) * k) / n + a) / 3) * 100003 + Math.floor((p[1] + ((q[1] - p[1]) * k) / n + b) / 3)); }
  // the trip every few metres, to find what stands over it
  const steps = []; if (route) for (let i = 1; i < route.length; i++) { const [p, q] = [route[i - 1], route[i]], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6) || 1; for (let k = 0; k < n; k++) steps.push([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]); }
  /** A building over the road, such as a metro station: it would hide the trip and is left out. */
  const over = (b) => steps.some((p) => Math.abs(p[0] - b.x) < b.reach && Math.abs(p[1] - b.y) < b.reach && inside(p, b.rings[0]));
  // work that would hold up the picture is cut in pieces: a few milliseconds of it before each picture
  function later(job) {
    jobs.push(job); if (busy) return;
    const go = () => { if (dead) return; const end = performance.now() + 6; while (jobs.length && performance.now() < end) jobs.shift()(); map.triggerRepaint(); if (jobs.length) requestAnimationFrame(go); else busy = false; };
    busy = true; requestAnimationFrame(go);
  }
  function put(built, far) {
    const { wall, edge } = built.done(), end = far ? 'Far' : '', parts = [new THREE.Mesh(wall, kit[`wall${end}`]), new THREE.LineSegments(edge, kit[`edge${end}`]), new THREE.Mesh(wall, kit[`wallShade${end}`])];
    parts.forEach((o, i) => { o.frustumCulled = false; o.renderOrder = [5, 6, 8][i]; scene.add(o); });
    return parts;
  }
  const take = (parts) => parts.forEach((o) => { scene.remove(o); o.geometry.dispose(); o.material.uniforms.picture?.value.dispose(); });

  const block = (v) => Math.floor(v / BLOCK), key = (i, j) => i * 100003 + j;
  function note(map, k, b) { const l = map.get(k); if (l) l.push(b); else map.set(k, [b]); }
  /** Plain buildings of one file, some hundred at a time. */
  function stock(name, raw) {
    const mine = known.get(name); if (!mine || mine.all) return;
    const some = 250, all = [], own = new Map(), lots = new Map(), now = () => known.get(name) === mine;
    for (let i = 0; i < raw.length; i += some) later(() => {
      if (!now()) return;
      const it = mason();
      for (const r of raw.slice(i, i + some)) {
        const b = plan(r, metres); if (!b || (route && over(b))) continue;
        all.push(b); raise(it, b, { stretch }); if (!route) continue;
        note(own, key(block(b.x), block(b.y)), b);
        const xs = b.rings[0].map((p) => p[0]), ys = b.rings[0].map((p) => p[1]);
        for (let x = Math.floor(Math.min(...xs) / LOT); x <= Math.max(...xs) / LOT; x++) for (let y = Math.floor(Math.min(...ys) / LOT); y <= Math.max(...ys) / LOT; y++) note(lots, key(x, y), b);
      }
      if (!it.empty) mine.parts.push(...put(it, true));
    });
    later(() => { if (now()) { Object.assign(mine, { all, own, lots }); if (route) surround(); } });
  }

  /** Where the streets run near the driver: 2 a main road, 1 any other. */
  function pave() {
    roads.clear(); const R = NEAR + 170;
    for (const f of tiles('transportation', ['match', ['get', 'class'], ['primary', 'secondary', 'tertiary', 'trunk', 'minor'], true, false])) for (const l of paths(f)) {
      const v = f.properties.class === 'minor' ? 1 : 2; let p = metres(l[0]);
      for (let i = 1; i < l.length; i++) {
        const q = metres(l[i]), long = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(long / 5);
        if (Math.hypot(p[0] - last.x, p[1] - last.y) < R + long) for (let k = 0; k <= n; k++) { const x = p[0] + ((q[0] - p[0]) * k) / (n || 1), y = p[1] + ((q[1] - p[1]) * k) / (n || 1), c = key(Math.floor(x / CELL), Math.floor(y / CELL)); if (!(roads.get(c) >= v)) roads.set(c, v); }
        p = q;
      }
    }
  }
  /** Which sides of a building look at a street: 2 a main road, 1 any other, 0 none, -1 another building. */
  const sides = (b) => b.rings[0].map((a, i, o) => {
    const c = o[(i + 1) % o.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, out = [(c[1] - a[1]) / l, -(c[0] - a[0]) / l], mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], at = (d) => [mid[0] + out[0] * d, mid[1] + out[1] * d];
    const hit = (d) => { const p = at(d), k = key(Math.floor(p[0] / LOT), Math.floor(p[1] / LOT)); for (const t of known.values()) for (const q of t.lots?.get(k) ?? []) if (q !== b && inside(p, q.rings[0])) return true; return false; };
    if (hit(0.8)) return -1;
    let best = 0; for (const d of [3, 7, 11, 15]) { if (hit(d)) break; const p = at(d); best = Math.max(best, roads.get(key(Math.floor(p[0] / CELL), Math.floor(p[1] / CELL))) ?? 0); }
    return best;
  });

  const mark = (i, j, v) => { done.image.data[(((j % 64) + 64) % 64) * 64 + (((i % 64) + 64) % 64)] = v; done.needsUpdate = true; };
  const forget = (k) => { const b = blocks.get(k); take(b.parts); if (b.up) mark(b.i, b.j, 0); blocks.delete(k); };
  /** The blocks around the driver, with everything that belongs on the buildings. Each is built once, the nearest first. */
  function surround() {
    const reach = Math.ceil(NEAR / BLOCK), ci = block(last.x), cj = block(last.y), want = [];
    for (const [k, b] of blocks) if (Math.hypot(b.x - last.x, b.y - last.y) > NEAR + 110) forget(k);
    for (let i = ci - reach; i <= ci + reach; i++) for (let j = cj - reach; j <= cj + reach; j++) {
      const x = (i + 0.5) * BLOCK, y = (j + 0.5) * BLOCK, far = Math.hypot(x - last.x, y - last.y); if (far > NEAR + 30 || blocks.has(key(i, j))) continue;
      // wait until every file that has a part of this block and its neighbours is here
      if (files && [[-60, -60], [60, -60], [60, 60], [-60, 60]].some(([a, b]) => files.around(...globe(x + a, y + b), 0).some((n) => !known.get(n)?.all))) continue;
      want.push({ i, j, x, y, far, parts: [] });
    }
    for (const w of want.sort((a, b) => a.far - b.far)) { const k = key(w.i, w.j); blocks.set(k, w); later(() => { if (blocks.get(k) === w) furnish(w, k); }); }
  }
  function furnish(w, k) {
    const it = mason(), boards = [];
    for (const t of known.values()) for (const b of t.own?.get(k) ?? []) boards.push(...raise(it, b, { near: true, faces: sides(b) }));
    if (!it.empty) w.parts = put(it, false);
    const names = hang(boards, kit); if (names) { names.frustumCulled = false; names.renderOrder = 7; scene.add(names); w.parts.push(names); }
    w.up = true; mark(w.i, w.j, 1);
  }

  /** The buildings the map itself has, for a city without files: outlines, and few heights. */
  const mapped = () => { const seen = new Set(), out = []; for (const f of tiles('building')) for (const poly of rings(f)) { const h = Number(f.properties.render_height) || 6, key = `${poly[0][0]}`; if (seen.has(key)) continue; seen.add(key); out.push({ rings: poly.map((r) => r.slice(0, -1)), height: Math.max(3, h), kind: h > 14 ? 'flats' : 'home', shops: 0, signs: [] }); } return out; };

  async function build(me) {
    const drop = (name) => { take(known.get(name).parts); known.delete(name); };
    if (list) { if (!known.size) { known.set('list', { parts: [] }); stock('list', list); } return; }
    if (!(await files?.has())) { if (dead) return; if (known.has('map')) drop('map'); known.set('map', { parts: [] }); files = null; stock('map', mapped().filter((b) => { const p = metres(b.rings[0][0]); return Math.hypot(p[0] - me.x, p[1] - me.y) < reach; })); return; }
    if (dead) return;
    const [lon, lat] = globe(me.x, me.y), want = files.around(lon, lat, reach / 111195);
    for (const name of [...known.keys()]) if (!want.includes(name)) drop(name);
    for (const name of want) if (!known.has(name)) { known.set(name, { parts: [] }); files.tile(name).then((raw) => { if (!dead) stock(name, raw); }); }
  }

  function plant(me) {
    const G = 15, R = 750;
    for (const layer of ['landcover', 'park']) for (const f of tiles(layer)) for (const poly of rings(f)) {
      const ring = poly[0].map(metres), xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
      for (let i = Math.floor(Math.max(Math.min(...xs), me.x - R) / G); i * G < Math.min(Math.max(...xs), me.x + R); i++) for (let j = Math.floor(Math.max(Math.min(...ys), me.y - R) / G); j * G < Math.min(Math.max(...ys), me.y + R); j++) {
        const key = `${i},${j}`, x = (i + chance(i, j) * 0.8) * G, y = (j + chance(j, i) * 0.8) * G;
        if (!trees.has(key) && trees.size < 2000 && inside([x, y], ring) && !onRoute(x, y)) trees.set(key, { x, y, z: 0, turn: chance(i, j, 1) * 6, size: 2.6 + chance(i, j, 2) * 1.8 });
      }
    }
  }

  /** Cars on the streets around. They are drawn, not measured. */
  function traffic(me) {
    for (const f of tiles('transportation', ['match', ['get', 'class'], ['primary', 'secondary', 'tertiary', 'trunk', 'minor'], true, false])) for (const l of paths(f)) {
      const line = l.map(metres), quiet = f.properties.class === 'minor', far = measure(line), long = far[far.length - 1], a = line[0];
      if (long < 25 || !line.some((p) => Math.hypot(p[0] - me.x, p[1] - me.y) < BUSY)) continue;
      const key = `${Math.round(a[0] / 6)},${Math.round(a[1] / 6)},${Math.round(long / 9)}`, gap = quiet ? 95 : 34;
      if (cars.has(key)) continue;
      const list = [];
      for (let k = 0, d = chance(a[0], a[1]) * gap; d < long; k++, d += gap * (0.6 + chance(a[0], a[1], k) * 0.9)) {
        const p = along(line, far, d), n = chance(p.x, p.y); if (onRoute(p.x, p.y)) continue;
        list.push({ line, far, long, d, back: !f.properties.oneway && k % 2 === 1, off: quiet ? 1.6 : 2.7, speed: (quiet ? 3 : 6) + chance(p.y, p.x) * 3, kind: n < 0.25 ? 'auto' : n < 0.32 && !quiet ? 'bus' : n < 0.55 ? 'ink' : n < 0.68 ? 'tone' : 'white' });
      }
      cars.set(key, list);
    }
  }

  return {
    /** Is this spot on the lane of the trip? */
    onLane: (x, y) => lane.has(Math.floor(x / 3) * 100003 + Math.floor(y / 3)),
    drop() { dead = true; for (const t of known.values()) take(t.parts); for (const k of [...blocks.keys()]) forget(k); },
    /** Adds what has come near since the last time, and drops what is far behind. */
    grow(me, force = false) {
      const moved = last ? Math.hypot(me.x - last.x, me.y - last.y) : Infinity;
      if (!force && moved < (route ? 80 : reach * 0.25)) return;
      last = { x: me.x, y: me.y };
      build(me);
      if (!route) return;
      pave(); surround();
      for (const [k, t] of trees) if (Math.hypot(t.x - me.x, t.y - me.y) > 900) trees.delete(k);
      for (const [k, list] of cars) if (!list.length || !list[0].line.some((p) => Math.hypot(p[0] - me.x, p[1] - me.y) < BUSY * 1.4)) cars.delete(k);
      later(() => { plant(last); for (const [k, dark] of [['tree', false], ['dark tree', true]]) things.fill(k, [...trees.values()].filter((t) => t.turn > 3.6 === dark)); }); later(() => traffic(last));
    },
    /** Moves the traffic by some seconds and hands every car to `put`. */
    move(seconds, me, put) {
      for (const list of cars.values()) for (const c of list) {
        c.d = (c.d + c.speed * seconds) % c.long;
        const p = along(c.line, c.far, c.back ? c.long - c.d : c.d), turn = p.turn + (c.back ? Math.PI : 0), x = p.x - Math.sin(turn) * c.off, y = p.y + Math.cos(turn) * c.off;
        if (Math.hypot(x - me.x, y - me.y) < BUSY * 1.2 && !lane.has(Math.floor(x / 3) * 100003 + Math.floor(y / 3))) put(c.kind, x, y, turn, Math.min(1, c.d / 8, (c.long - c.d) / 8)); // cars shrink away at the ends of their street
      }
    },
    get counts() { return { buildings: [...known.values()].reduce((s, t) => s + (t.all?.length ?? 0), 0), waiting: jobs.length, trees: trees.size, streets: cars.size }; }
  };
}
