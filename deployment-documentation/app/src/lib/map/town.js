// The city around the driver, from the tiles the map has already loaded: buildings, trees where the map has green, and traffic.
import * as THREE from 'three';
import { heap } from './print.js';
import { along, measure } from './ride.js';

const BUSY = 480, TILE = 360 / 2 ** 14;
/** The same number for the same place every time, from 0 to 1. */
const chance = (a, b, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
const rings = (f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []);
const paths = (f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : []);

function inside(p, ring) {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > p[1] !== ring[j][1] > p[1] && p[0] < ((ring[j][0] - ring[i][0]) * (p[1] - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) on = !on;
  return on;
}
/** An edge that is only there because the map cuts buildings at the border of a tile. */
function seam(a, b) {
  if (Math.abs(a[0] - b[0]) < 1e-7) { const u = (a[0] + 180) / TILE; return Math.abs(u - Math.round(u)) < 0.04; }
  if (Math.abs(a[1] - b[1]) < 1e-7) { const v = ((1 - Math.asinh(Math.tan((a[1] * Math.PI) / 180)) / Math.PI) / 2) * 2 ** 14; return Math.abs(v - Math.round(v)) < 0.04; }
  return false;
}

/** kit: the shaders. metres: longitude and latitude to metres. route: the trip in metres, or null for the plan, which has no trees and no traffic.
    reach: how far buildings are drawn. stretch: how much taller than real. buildings: a list to use instead of the tiles of the map. */
export function town({ map, scene, kit, things, metres, route = null, reach = 1150, stretch = 1, buildings = null }) {
  const chunks = [], known = new Set(), trees = new Map(), tanks = new Map(), cars = new Map();
  let last = null;
  const tiles = (layer, filter) => map.querySourceFeatures('omt', { sourceLayer: layer, filter });
  /** Is this spot within some metres of the trip? */
  const onRoute = (x, y, near = 13) => route.some((q, i) => { if (!i) return false; const p = route[i - 1], dx = q[0] - p[0], dy = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] + dx * t - x, p[1] + dy * t - y) < near; });

  function build(me) {
    const wall = heap({ position: 3, normal: 3, size: 3, middle: 3 }), edge = heap({ position: 3, middle: 3 }), mine = [];
    for (const f of buildings ?? tiles('building')) for (const poly of rings(f)) {
      const real = Math.max(4, Number(f.properties.render_height) || 6), rough = metres(poly[0][0]);
      if (Math.hypot(rough[0] - me.x, rough[1] - me.y) > reach) continue;
      const loops = poly.map((r) => r.slice(0, -1).map(metres)), outer = loops[0];
      if (outer.length < 3) continue;
      const cx = outer.reduce((s, p) => s + p[0], 0) / outer.length, cy = outer.reduce((s, p) => s + p[1], 0) / outer.length, key = `${Math.round(cx / 2)},${Math.round(cy / 2)}`;
      if (known.has(key)) continue;
      known.add(key); mine.push(key);
      const h = real * stretch, m = [cx, cy, Math.max(...outer.map((p) => Math.hypot(p[0] - cx, p[1] - cy))) + 9];
      const shape = loops.map((r) => r.map((p) => new THREE.Vector2(p[0], p[1]))), all = shape.flat(), size = Math.abs(THREE.ShapeUtils.area(shape[0]));
      for (const t of THREE.ShapeUtils.triangulateShape(shape[0], shape.slice(1))) for (const i of t) { wall.push('position', all[i].x, all[i].y, h); wall.push('normal', 0, 0, 1); wall.push('size', 0, h, 0); wall.push('middle', ...m); }
      loops.forEach((ring, r) => {
        const way = THREE.ShapeUtils.area(shape[r]) > 0 === (r === 0) ? 1 : -1;
        ring.forEach((a, i) => {
          const j = (i + 1) % ring.length, b = ring[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (l < 0.05) return;
          const n = [((b[1] - a[1]) / l) * way, (-(b[0] - a[0]) / l) * way, 0], panes = Math.max(1, Math.round(l / 3.4)); // whole windows on every wall
          for (const [p, u, z] of [[a, 0, 0], [b, panes, 0], [b, panes, h], [a, 0, 0], [b, panes, h], [a, 0, h]]) { wall.push('position', p[0], p[1], z); wall.push('normal', ...n); wall.push('size', u, h, l); wall.push('middle', ...m); }
          if (!seam(poly[r][i], poly[r][j])) { edge.push('position', a[0], a[1], h, b[0], b[1], h, a[0], a[1], 0, a[0], a[1], h); for (let q = 0; q < 4; q++) edge.push('middle', ...m); }
        });
      });
      if (route && size > 60 && size < 900 && chance(cx, cy) < 0.2 && !onRoute(cx, cy, m[2] + 20)) /* not where a building may be cut down */ { const p = outer[0]; tanks.set(key, { x: p[0] + (cx - p[0]) * 0.45, y: p[1] + (cy - p[1]) * 0.45, z: h, turn: 0, size: 1 }); }
    }
    if (wall.empty) return;
    const g = wall.done(), parts = [new THREE.Mesh(g, kit.wall), new THREE.LineSegments(edge.done(), kit.edge), new THREE.Mesh(g, kit.wallShade)];
    parts.forEach((o, i) => { o.frustumCulled = false; o.renderOrder = [5, 6, 8][i]; scene.add(o); });
    chunks.push({ x: me.x, y: me.y, parts, mine });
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
    drop() { for (const c of chunks) c.parts.forEach((o) => { scene.remove(o); o.geometry.dispose(); }); },
    /** Adds what has come near since the last time, and drops what is far behind. */
    grow(me, force = false) {
      if (!force && last && Math.hypot(me.x - last.x, me.y - last.y) < (route ? 160 : reach * 0.25)) return;
      last = { x: me.x, y: me.y };
      for (const c of chunks.filter((k) => Math.hypot(k.x - me.x, k.y - me.y) > reach * 1.8)) { c.parts.forEach((o) => { scene.remove(o); o.geometry.dispose(); }); c.mine.forEach((k) => { known.delete(k); tanks.delete(k); }); chunks.splice(chunks.indexOf(c), 1); }
      for (const [k, t] of trees) if (Math.hypot(t.x - me.x, t.y - me.y) > 900) trees.delete(k);
      for (const [k, list] of cars) if (!list.length || !list[0].line.some((p) => Math.hypot(p[0] - me.x, p[1] - me.y) < BUSY * 1.4)) cars.delete(k);
      build(me);
      if (!route) return;
      plant(me); traffic(me);
      things.fill('tree', [...trees.values()]); things.fill('tank', [...tanks.values()].filter((t) => Math.hypot(t.x - me.x, t.y - me.y) < 420));
    },
    /** Moves the traffic by some seconds and hands every car to `put`. */
    move(seconds, me, put) {
      for (const list of cars.values()) for (const c of list) {
        c.d = (c.d + c.speed * seconds) % c.long;
        const p = along(c.line, c.far, c.back ? c.long - c.d : c.d), turn = p.turn + (c.back ? Math.PI : 0), x = p.x - Math.sin(turn) * c.off, y = p.y + Math.cos(turn) * c.off;
        if (Math.hypot(x - me.x, y - me.y) < BUSY * 1.2) put(c.kind, x, y, turn, Math.min(1, c.d / 8, (c.long - c.d) / 8)); // cars shrink away at the ends of their street
      }
    },
    get counts() { return { buildings: known.size, trees: trees.size, streets: cars.size }; }
  };
}
