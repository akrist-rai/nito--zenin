// Small solid models, x forward, y to the left and z up, in metres. The vehicles are the kinds seen on an Indian road; no make is copied.
import * as THREE from 'three';
import { INK, WHITE, YELLOW } from './paint.js';
import { rgb } from './print.js';

const RED = '#E5362B', GLASS = '#33414F', TYRE = '#1B1C20', RIM = '#C4C8CC', TRIM = '#3A3C43', LAMP = '#FFF3C4', TAIL = '#C9241D', AMBER = '#FFB23E', PLATE = '#F4F1E4', STEEL = '#AEB4B8';
/** A part in the paint of each single vehicle, or a lamp that flashes: 0 or 1 says when. Read in print.js. */
const PAINT = (shade = 1) => [-shade, 0, 0], FLASH = (red, when) => [2, red ? 0 : 1, when];

const box = (l, w, h, x, y, z) => new THREE.BoxGeometry(l, w, h).translate(x, y, z + h / 2);
const pair = (make) => [make(1), make(-1)];
/** A bar from one point to another. */
function bar(p, q, t, w = t) {
  const [a, b] = [new THREE.Vector3(...p), new THREE.Vector3(...q)], d = b.clone().sub(a);
  return new THREE.BoxGeometry(d.length(), w, t).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.clone().normalize())).translate(...a.add(b).multiplyScalar(0.5).toArray());
}
const ball = (r, x, y, z, stretch = 1) => new THREE.IcosahedronGeometry(r, 1).scale(1, 1, stretch).translate(x, y, z);

/** A body drawn over cross sections, from the back to the front. Each: x, then the heights of its foot, shoulder and top, then half its width at each. */
function hull(list) {
  const out = [], ring = ([x, z0, z1, z2, w0, w1, w2]) => [[x, -w0, z0], [x, -w1, z1], [x, -w2, z2], [x, w2, z2], [x, w1, z1], [x, w0, z0]], rings = list.map(ring);
  const middle = (r) => [r[0][0], 0, (r[0][2] + r[2][2]) / 2];
  const face = (a, b, c, from) => {
    const u = b.map((v, i) => v - a[i]), v = c.map((k, i) => k - a[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.hypot(...n) < 1e-9) return;
    out.push(...(n.reduce((s, k, i) => s + k * ((a[i] + b[i] + c[i]) / 3 - from[i]), 0) >= 0 ? [...a, ...b, ...c] : [...a, ...c, ...b]));
  };
  for (let i = 1; i < rings.length; i++) { const [p, q] = [rings[i - 1], rings[i]], c = middle(p).map((v, k) => (v + middle(q)[k]) / 2); for (let k = 0; k < 5; k++) { face(p[k], p[k + 1], q[k + 1], c); face(p[k], q[k + 1], q[k], c); } }
  for (const [r, back] of [[rings[0], 1], [rings.at(-1), -1]]) { const c = middle(r); c[0] += back * 0.5; for (let k = 1; k < 5; k++) face(r[0], r[k], r[k + 1], c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); return g;
}

const wheel = (x, y, r, wide = 0.22) => [[new THREE.CylinderGeometry(r, r, wide, 14).translate(x, y, r), TYRE], [new THREE.CylinderGeometry(r * 0.6, r * 0.6, wide + 0.03, 8).translate(x, y, r), RIM]];
/** Wheels on both sides under dark arches. w: half the width of the body. */
const axles = (r, xs, w) => xs.flatMap((x) => [1, -1].flatMap((s) => [...wheel(x, s * (w - 0.1), r), [new THREE.CylinderGeometry(r + 0.09, r + 0.09, 0.06, 14, 1, false).translate(x, s * (w - 0.025), r + 0.02), TYRE]]));

/** Parts of [geometry, colour] become one geometry with flat faces and a colour at every corner. */
function model(parts) {
  const position = [], normal = [], color = [];
  for (const [g, colour] of parts) {
    const p = g.index ? g.toNonIndexed() : g, c = Array.isArray(colour) ? colour : rgb(colour).toArray();
    p.computeVertexNormals();
    position.push(...p.attributes.position.array); normal.push(...p.attributes.normal.array);
    for (let i = 0; i < p.attributes.position.count; i++) color.push(...c);
  }
  const out = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries({ position, normal, color })) out.setAttribute(k, new THREE.Float32BufferAttribute(v, 3));
  return out;
}

/** h: half its length, w: half its width, belt: where the windows begin, hood and roof: heights, and four places along it: the foot of the rear window, the two ends of the roof, the foot of the windscreen. */
function car(paint, { h, w, belt, hood, roof, rear, back, front, screen }) {
  const t = w - 0.24, up = (belt + roof) / 2;
  return [
    [hull([[-h, 0.42, 0.62, belt - 0.16, w - 0.16, w - 0.07, w - 0.2], [-h + 0.12, 0.27, 0.66, belt - 0.02, w - 0.07, w, w - 0.12], [rear, 0.24, 0.7, belt, w - 0.05, w, w - 0.1], [screen, 0.24, 0.7, belt - 0.01, w - 0.05, w, w - 0.1], [h - 0.35, 0.26, 0.62, hood - 0.04, w - 0.08, w - 0.03, w - 0.18], [h, 0.36, 0.52, hood - 0.22, w - 0.22, w - 0.13, w - 0.28]]), paint],
    [hull([[rear, belt - 0.03, belt - 0.02, belt, w - 0.12, w - 0.12, w - 0.13], [back, belt - 0.03, up, roof - 0.04, w - 0.11, w - 0.16, t], [front, belt - 0.03, up, roof - 0.04, w - 0.11, w - 0.16, t], [screen, belt - 0.03, belt - 0.02, belt, w - 0.12, w - 0.12, w - 0.13]]), GLASS],
    [hull([[back - 0.06, roof - 0.07, roof - 0.03, roof, t + 0.02, t + 0.01, t - 0.1], [front + 0.05, roof - 0.07, roof - 0.03, roof, t + 0.02, t + 0.01, t - 0.1]]), paint],
    ...pair((s) => [bar([screen, s * (w - 0.13), belt - 0.02], [front, s * t, roof - 0.04], 0.07), paint]), ...pair((s) => [bar([rear, s * (w - 0.13), belt - 0.02], [back, s * t, roof - 0.04], 0.1), paint]),
    ...pair((s) => [bar([(back + front) / 2, s * (w - 0.1), belt - 0.02], [(back + front) / 2 - 0.05, s * (t + 0.01), roof - 0.05], 0.1, 0.05), paint]), ...pair((s) => [box(0.13, 0.17, 0.12, screen - 0.2, s * (w + 0.05), belt), paint]),
    ...pair((s) => [box(0.16, 0.34, 0.13, h - 0.05, s * (w - 0.36), 0.54), LAMP]), ...pair((s) => [box(0.1, 0.26, 0.16, -h + 0.04, s * (w - 0.24), belt - 0.34), TAIL]),
    [box(0.1, w * 0.9, 0.14, h - 0.02, 0, 0.38), TRIM], [box(0.08, 0.5, 0.12, h + 0.03, 0, 0.4), PLATE], [box(0.06, 0.5, 0.12, -h + 0.02, 0, 0.5), PLATE], ...axles(0.31, [-h + 0.72, h - 0.76], w)];
}
const HATCH = { h: 1.85, w: 0.83, belt: 0.97, hood: 0.94, roof: 1.5, rear: -1.76, back: -1.35, front: 0.2, screen: 0.95 }, SEDAN = { h: 2.15, w: 0.86, belt: 0.97, hood: 0.9, roof: 1.46, rear: -1.6, back: -0.95, front: 0.3, screen: 1.1 }, SUV = { h: 2.15, w: 0.9, belt: 1.08, hood: 1.08, roof: 1.72, rear: -2.06, back: -1.88, front: 0.3, screen: 0.98 };
const suv = (paint) => [...car(paint, SUV), ...pair((s) => [bar([-1.7, s * 0.6, 1.76], [0.2, s * 0.6, 1.76], 0.06), TRIM]), [new THREE.CylinderGeometry(0.3, 0.3, 0.16, 12).rotateZ(Math.PI / 2).translate(-2.2, 0, 0.92), TYRE]];
const cab = [...car(YELLOW, SEDAN), ...pair((s) => [box(3.2, 0.03, 0.17, -0.1, s * 0.87, 0.6), INK]), [box(0.24, 0.72, 0.2, -0.3, 0, 1.47), WHITE], [box(0.25, 0.5, 0.08, -0.3, 0, 1.53), INK]];

/** Someone sitting: at the seat, leaning forward to the hands. */
const rider = (x, seat, hands, cloth, helmet) => [
  [bar([x, 0, seat], [x + 0.14, 0, seat + 0.55], 0.24, 0.36), cloth], [ball(0.15, x + 0.2, 0, seat + 0.74, 1.1), helmet],
  ...pair((s) => [bar([x + 0.12, s * 0.2, seat + 0.48], [hands[0], s * hands[1], hands[2]], 0.09), cloth]), ...pair((s) => [bar([x + 0.02, s * 0.13, seat + 0.02], [x + 0.42, s * 0.18, seat - 0.06], 0.13), '#3C4658']), ...pair((s) => [bar([x + 0.42, s * 0.18, seat - 0.04], [x + 0.3, s * 0.17, 0.26], 0.11), '#3C4658'])];
const bike = [
  ...wheel(-0.62, 0, 0.31, 0.11), ...wheel(0.68, 0, 0.31, 0.1), [bar([0.68, 0, 0.32], [0.42, 0, 0.98], 0.07, 0.14), STEEL], [hull([[-0.1, 0.62, 0.74, 0.8, 0.08, 0.13, 0.08], [0.4, 0.66, 0.84, 0.95, 0.08, 0.15, 0.08]]), '#A3262A'], [box(0.8, 0.24, 0.1, -0.42, 0, 0.72), INK],
  [box(0.42, 0.26, 0.3, 0.06, 0, 0.3), TRIM], [bar([0.42, -0.34, 1], [0.42, 0.34, 1], 0.05), TRIM], [box(0.1, 0.18, 0.16, 0.6, 0, 0.82), LAMP], [box(0.06, 0.14, 0.08, -0.86, 0, 0.72), TAIL], [bar([-0.1, -0.16, 0.3], [-0.8, -0.17, 0.36], 0.09), STEEL], ...rider(-0.28, 0.84, [0.4, 0.3, 1.02], PAINT(), INK)];
const scooter = [
  ...wheel(-0.52, 0, 0.23, 0.12), ...wheel(0.6, 0, 0.23, 0.11), [hull([[-0.86, 0.38, 0.56, 0.7, 0.1, 0.17, 0.1], [-0.5, 0.3, 0.52, 0.74, 0.16, 0.22, 0.14], [-0.06, 0.28, 0.5, 0.72, 0.14, 0.18, 0.12]]), PAINT()], [box(0.5, 0.3, 0.07, 0.16, 0, 0.27), PAINT(0.8)], [hull([[0.36, 0.28, 0.6, 1, 0.16, 0.19, 0.12], [0.5, 0.34, 0.6, 0.98, 0.1, 0.14, 0.08]]), PAINT()],
  [box(0.72, 0.26, 0.08, -0.42, 0, 0.73), INK], [bar([0.38, -0.32, 1.04], [0.38, 0.32, 1.04], 0.06), TRIM], [box(0.06, 0.18, 0.12, 0.52, 0, 0.88), LAMP], [box(0.06, 0.2, 0.08, -0.88, 0, 0.58), TAIL], ...rider(-0.22, 0.82, [0.34, 0.28, 1.06], '#E8DCC2', '#D9D9D6'), ...rider(-0.62, 0.84, [-0.3, 0.16, 1.2], '#C46A8A', '#4A3A36')];

const auto = (body, hood) => [
  [hull([[-1.32, 0.34, 0.6, 0.92, 0.58, 0.66, 0.64], [0.42, 0.3, 0.6, 0.92, 0.6, 0.66, 0.64], [0.95, 0.34, 0.66, 0.96, 0.42, 0.5, 0.46], [1.32, 0.42, 0.62, 0.84, 0.18, 0.24, 0.2]]), body], [box(0.9, 1.34, 0.5, 0.02, 0, 0.5), '#2A2B30'], // the open door
  [hull([[-1.34, 0.9, 1.3, 1.62, 0.64, 0.64, 0.52], [-0.62, 0.9, 1.3, 1.68, 0.65, 0.65, 0.54]]), hood], [hull([[-0.7, 1.54, 1.6, 1.7, 0.65, 0.65, 0.54], [0.5, 1.54, 1.6, 1.68, 0.62, 0.62, 0.5], [0.72, 1.5, 1.54, 1.6, 0.56, 0.56, 0.46]]), hood],
  [hull([[0.68, 1.5, 1.52, 1.54, 0.5, 0.5, 0.48], [0.98, 0.94, 0.95, 0.96, 0.46, 0.46, 0.44]]), GLASS], ...pair((s) => [bar([0.7, s * 0.54, 1.54], [1, s * 0.47, 0.94], 0.06), body]), [box(0.05, 0.6, 0.3, -1.35, 0, 1.12), GLASS],
  [box(0.4, 1.1, 0.12, -0.62, 0, 0.86), '#7A3B2E'], [bar([0.12, 0.1, 0.72], [0.2, 0.1, 1.2], 0.24, 0.36), '#B9A06A'], [ball(0.14, 0.26, 0.1, 1.36, 1.1), '#5B4034'], [ball(0.12, 1.3, 0, 0.72), LAMP], ...pair((s) => [box(0.05, 0.14, 0.1, -1.34, s * 0.5, 0.6), TAIL]), [box(0.04, 0.4, 0.12, -1.35, 0, 0.44), YELLOW],
  ...axles(0.24, [-0.86], 0.64), ...wheel(1.02, 0, 0.24, 0.14)];

const bus = (body, band) => {
  const w = 1.25, panes = [-4.55, -3.15, -1.75, -0.35, 1.05, 2.45];
  return [
    [hull([[-5.3, 0.45, 1, 2.9, 1.14, 1.2, 1.02], [-5.15, 0.36, 1, 3.08, 1.22, w, 1.1], [5.05, 0.36, 1, 3.08, 1.22, w, 1.1], [5.3, 0.45, 1, 2.8, 1.1, 1.18, 1]]), body], ...pair((s) => [box(10.2, 0.03, 0.42, 0, s * 1.24, 0.72), band]),
    ...panes.flatMap((x) => pair((s) => [bar([x, s * 1.205, 2], [x + 1.24, s * 1.205, 2], 0.86, 0.06), GLASS])), [bar([3.95, -1.2, 2], [4.95, -1.2, 2], 0.86, 0.06), GLASS], [box(0.86, 0.05, 1.95, 4.4, 1.215, 0.5), '#46596A'], [box(0.86, 0.05, 1.95, -1.7, 1.225, 0.5), '#46596A'],
    [bar([5.29, 0, 1.12], [5.31, 0, 2.38], 0.06, 2), GLASS], [box(0.08, 1.6, 0.34, 5.27, 0, 2.48), INK], [box(0.1, 1.2, 0.15, 5.27, 0, 2.57), AMBER], [box(0.06, 1.7, 0.7, -5.3, 0, 1.9), GLASS],
    ...pair((s) => [box(0.1, 0.36, 0.2, 5.27, s * 0.86, 0.66), LAMP]), ...pair((s) => [box(0.08, 0.2, 0.42, -5.29, s * 0.98, 0.9), TAIL]), [box(0.06, 0.6, 0.14, 5.31, 0, 0.6), PLATE], [box(2.6, 1.5, 0.22, -1.4, 0, 3.06), '#D9DAD6'], [box(1.2, 1.2, 0.14, 2.6, 0, 3.06), '#D9DAD6'],
    ...pair((s) => [bar([5.2, s * 1.1, 2.3], [5.55, s * 1.42, 2.2], 0.05), TRIM]), ...pair((s) => [box(0.08, 0.2, 0.4, 5.56, s * 1.44, 1.86), TRIM]), ...axles(0.48, [-3.1, 3.35], w)];
};

const truck = [
  [hull([[1.7, 0.6, 1.3, 2.5, 1, 1.08, 0.98], [2.9, 0.6, 1.3, 2.5, 1, 1.08, 0.98], [3.35, 0.65, 1.25, 1.7, 0.94, 1.02, 0.94]]), PAINT()], [bar([3.36, 0, 1.68], [2.94, 0, 2.42], 0.06, 1.7), GLASS], ...pair((s) => [box(0.8, 0.04, 0.6, 2.35, s * 1.06, 1.6), GLASS]), [box(1.5, 1.9, 0.34, 2.3, 0, 2.5), '#F2C230'], [box(0.06, 1.5, 0.16, 3.04, 0, 2.6), '#2F6DB5'],
  [box(0.1, 1.5, 0.45, 3.36, 0, 0.92), '#F2C230'], ...pair((s) => [box(0.1, 0.24, 0.24, 3.38, s * 0.74, 0.98), LAMP]), [box(0.12, 2.1, 0.26, 3.36, 0, 0.5), INK], [box(6.4, 0.9, 0.24, -0.4, 0, 0.62), TRIM],
  [box(4.9, 2.2, 0.16, -0.95, 0, 0.98), '#7D4F33'], ...pair((s) => [box(4.9, 0.09, 1.05, -0.95, s * 1.08, 1.1), '#B5673A']), ...[-3.38, 1.48].map((x) => [box(0.09, 2.2, 1.05, x, 0, 1.1), '#B5673A']), ...[-2.9, -1.95, -1, 0, 0.95].flatMap((x) => pair((s) => [box(0.12, 0.04, 1.05, x, s * 1.13, 1.1), '#F2C230'])),
  [hull([[-3.2, 1.9, 2.1, 2.4, 0.98, 0.9, 0.4], [-1, 1.9, 2.3, 2.75, 1, 0.94, 0.45], [1.3, 1.9, 2.1, 2.4, 0.98, 0.9, 0.4]]), '#5D7C6E'], ...pair((s) => [box(0.08, 0.26, 0.2, -3.44, s * 0.9, 0.72), TAIL]), ...axles(0.48, [-2.5, -1.4, 2.45], 1.1)];
const van = [
  [hull([[0.7, 0.4, 0.9, 1.78, 0.7, 0.76, 0.64], [1.35, 0.4, 0.9, 1.78, 0.7, 0.76, 0.64], [1.9, 0.42, 0.86, 1.08, 0.64, 0.72, 0.64]]), PAINT()], [bar([1.9, 0, 1.08], [1.4, 0, 1.72], 0.06, 1.16), GLASS], ...pair((s) => [box(0.62, 0.04, 0.46, 1.02, s * 0.73, 1.12), GLASS]),
  [box(2.7, 1.5, 0.12, -0.72, 0, 0.66), TRIM], ...pair((s) => [box(2.6, 0.06, 0.42, -0.72, s * 0.74, 0.76), PAINT(0.92)]), [box(0.06, 1.48, 0.42, -2.04, 0, 0.76), PAINT(0.92)], [box(1.1, 1.2, 0.6, -0.2, 0, 0.78), '#C39A62'], [box(0.9, 1.1, 0.42, -1.4, 0.05, 0.78), '#9C7B52'],
  ...pair((s) => [box(0.08, 0.22, 0.16, 1.88, s * 0.5, 0.72), LAMP]), ...pair((s) => [box(0.06, 0.2, 0.14, -2.08, s * 0.6, 0.6), TAIL]), ...axles(0.28, [-1.25, 1.2], 0.76)];

/** Two rows of lamps that take turns. */
const beacon = (x, z, wide = 0.56) => [[box(0.36, wide * 2 + 0.2, 0.08, x, 0, z), INK], [box(0.3, wide, 0.24, x, wide / 2 + 0.03, z + 0.08), FLASH(true, 0)], [box(0.3, wide, 0.24, x, -wide / 2 - 0.03, z + 0.08), FLASH(false, 1)]];
const cross = (y, z, s) => [[box(0.75, 0.12, 0.24, -1.5, y, z - 0.12), RED], [box(0.24, 0.13, 0.75, -1.5, y, z - 0.375), RED]].map(([g, c]) => [g.translate(0, s * 0.01, 0), c]);
const ambulance = [
  [hull([[-2.95, 0.42, 1.1, 2.46, 0.96, 1.02, 0.84], [-2.85, 0.34, 1.1, 2.6, 0.98, 1.04, 0.88], [0.9, 0.34, 1.1, 2.6, 0.98, 1.04, 0.88], [1.4, 0.34, 1.1, 2.36, 0.98, 1.04, 0.86], [2.12, 0.34, 1, 1.5, 0.96, 1.02, 0.9], [2.85, 0.4, 0.82, 1.24, 0.82, 0.92, 0.76], [2.98, 0.46, 0.7, 0.98, 0.74, 0.84, 0.7]]), WHITE],
  [bar([2.13, 0, 1.5], [1.47, 0, 2.32], 0.07, 1.56), GLASS], ...pair((s) => [hull([[1.02, 1.42, 1.5, 2.16, 0.02, 0.02, 0.02], [1.42, 1.42, 1.5, 2.1, 0.02, 0.02, 0.02], [1.96, 1.42, 1.44, 1.5, 0.02, 0.02, 0.02]]).translate(0, s * 0.985, 0), GLASS]), ...pair((s) => [box(0.9, 0.05, 0.5, 0.2, s * 0.96, 1.6), GLASS]),
  ...pair((s) => [box(5.3, 0.05, 0.3, -0.2, s * 1.03, 0.98), RED]), ...pair((s) => [box(5.1, 0.05, 0.08, -0.3, s * 1.035, 0.82), '#1F4E9E']), ...cross(0.93, 1.86, 1), ...cross(-0.93, 1.86, -1),
  [box(1.3, 0.4, 0.05, -1.5, 0, 2.6), RED], [box(0.4, 1.3, 0.05, -1.5, 0, 2.6), RED], ...pair((s) => [box(0.05, 0.7, 0.6, -2.95, s * 0.42, 1.66), GLASS]), [box(0.05, 1.86, 0.26, -2.97, 0, 1.02), RED], [box(0.06, 0.03, 1.8, -2.96, 0, 0.5), TRIM], ...pair((s) => [box(0.07, 0.18, 0.46, -2.93, s * 0.9, 0.6), TAIL]), ...pair((s) => [box(0.2, 0.2, 0.14, -2.7, s * 0.7, 2.56), FLASH(s > 0, s > 0 ? 1 : 0)]),
  ...pair((s) => [box(0.14, 0.32, 0.2, 2.94, s * 0.58, 0.74), LAMP]), [box(0.06, 0.9, 0.14, 2.97, 0, 0.78), RED], [box(0.14, 1.7, 0.2, 2.94, 0, 0.4), TRIM], ...pair((s) => [box(0.1, 0.26, 0.34, 1.95, s * 1.18, 1.42), TRIM]), ...beacon(0.95, 2.6), ...axles(0.38, [-1.85, 1.95], 1.02)];
const engine = [
  [hull([[1.35, 0.5, 1.2, 2.66, 1.1, 1.16, 1.02], [3.3, 0.5, 1.2, 2.66, 1.1, 1.16, 1.02], [3.72, 0.5, 1.2, 1.85, 1.08, 1.14, 1.04], [3.85, 0.55, 1, 1.5, 1.02, 1.1, 1]]), RED], [bar([3.75, 0, 1.8], [3.36, 0, 2.56], 0.07, 1.94), GLASS], ...[1.5, 2.45].flatMap((x) => pair((s) => [box(0.8, 0.05, 0.62, x + 0.4, s * 1.1, 1.7), GLASS])),
  [box(5.1, 2.3, 2, -1.3, 0, 0.55), RED], ...[-3.55, -2.35, -1.15, 0.05].flatMap((x) => pair((s) => [box(1.05, 0.05, 1.15, x + 0.4, s * 1.15, 1.12), STEEL])), ...[0, 1, 2, 3].flatMap((k) => pair((s) => [box(4.7, 0.06, 0.035, -1.38, s * 1.155, 1.34 + k * 0.24), '#878D92'])), ...pair((s) => [box(7.4, 0.05, 0.2, -0.1, s * 1.165, 0.84), WHITE]),
  ...pair((s) => [bar([-3.9, s * 0.36, 2.78], [2.2, s * 0.36, 2.98], 0.12), STEEL]), ...Array.from({ length: 11 }, (_, i) => [box(0.08, 0.72, 0.08, -3.7 + i * 0.57, 0, 2.75 + i * 0.019), STEEL]), [box(1.6, 0.5, 0.26, -2.6, 0.82, 2.55), '#D9D4C4'], [new THREE.CylinderGeometry(0.3, 0.3, 0.5, 12).translate(-0.4, -0.76, 2.82), '#F2C230'],
  [box(0.05, 1.5, 1.3, -3.87, 0, 1), STEEL], ...pair((s) => [box(0.07, 0.22, 0.46, -3.87, s * 0.98, 0.76), TAIL]), ...pair((s) => [box(0.12, 0.36, 0.24, 3.82, s * 0.76, 0.8), LAMP]), [box(0.2, 2.24, 0.3, 3.84, 0, 0.42), WHITE], ...pair((s) => [box(0.1, 0.24, 0.4, 3.62, s * 1.36, 1.72), TRIM]), ...beacon(2.7, 2.66, 0.7), ...axles(0.5, [-2.5, 2.6], 1.15)];

const tree = (leaf, dark) => [[new THREE.IcosahedronGeometry(1, 1).scale(1, 1, 1.05).translate(0, 0, 1.75), leaf], [new THREE.IcosahedronGeometry(0.62, 1).translate(0.55, 0.35, 1.45), dark], [box(0.16, 0.16, 0.95, 0, 0, 0), '#6B4A35']];
const lamp = (sides) => [[bar([0, 0, 0], [0, 0, 7.4], 0.16), '#6F767C'], [box(0.4, 0.4, 0.5, 0, 0, 0), '#8B8F92'], ...sides.flatMap((s) => [[bar([0, 0, 7.3], [0, s * 1.9, 7.75], 0.1), '#6F767C'], [box(0.3, 0.8, 0.12, 0, s * 2.1, 7.7), LAMP]])];
const signal = (go) => [[bar([0, 0, 0], [0, 0, 5.2], 0.16), '#F2C230'], [bar([0, 0, 5.1], [0, -3.2, 5.3], 0.12), '#F2C230'], ...[[0, 3.2], [-3.2, 4.4]].flatMap(([y, z]) => [[box(0.3, 0.46, 1.25, 0, y, z), INK], ...[['#FF4B3A', '#4A1D19'], ['#FFC23A', '#4D3A14'], ['#38D66B', '#14432A']].map(([on, off], i) => [box(0.08, 0.3, 0.3, -0.17, y, z + 0.86 - i * 0.39), (go ? i === 2 : i === 0) ? on : off])])];

/** What autos and town buses look like in each city: body and hood, body and band. From general knowledge, not from data. */
const LOCAL = { bengaluru: [['#2E8B57', '#F2C230'], ['#2F6DB5', '#F4F1E8']], delhi: [['#2E8B57', '#F2C230'], ['#C8372D', '#F4F1E8']], mumbai: [['#23242A', '#F2C230'], ['#C8372D', '#F4F1E8']], chennai: [['#F2C230', '#F2C230'], ['#C8372D', '#F2C230']], hyderabad: [['#F2C230', '#2A2B30'], ['#3E8E6A', '#F4F1E8']] };
/** Metres from end to end. */
export const LENGTH = { hatch: 3.7, sedan: 4.3, suv: 4.5, auto: 2.7, bus: 10.8, truck: 7, van: 4, bike: 1.9, scooter: 1.8 };

/** Only the largest parts: for vehicles so far away that nobody sees the rest. */
function rough(parts, most) {
  const room = ([g]) => { g.computeBoundingBox(); const s = g.boundingBox.getSize(new THREE.Vector3()); return (s.x + 0.1) * (s.y + 0.1) * (s.z + 0.1); };
  return parts.filter(([g]) => g.type !== 'CylinderGeometry').map((p) => [p, room(p)]).sort((a, b) => b[1] - a[1]).slice(0, most).map(([p]) => p);
}

/** Every model of a city. The vehicles of the traffic also come in a plain form, `far` and their name. */
export function models(city) {
  const [three, large] = LOCAL[city] ?? LOCAL.bengaluru, all = {
    hatch: car(PAINT(), HATCH), sedan: car(PAINT(), SEDAN), suv: suv(PAINT()), auto: auto(...three), bus: bus(...large), truck, van, bike, scooter, cab, everyone: car(YELLOW, HATCH), ambulance, fire: engine,
    tree: tree('#7FA968', '#6A9759'), 'dark tree': tree('#5F8F5B', '#4F7E50'), bush: [[new THREE.IcosahedronGeometry(0.62, 0).scale(1, 1, 0.85).translate(0, 0, 0.42), '#6A9759'], [new THREE.IcosahedronGeometry(0.48, 0).scale(1, 1, 0.85).rotateZ(1).translate(0.55, 0.12, 0.32), '#7FA968']], lamp: lamp([1]), lamps: lamp([1, -1]), go: signal(true), halt: signal(false)
  };
  for (const k of Object.keys(LENGTH)) all[`far ${k}`] = rough(all[k], { bus: 12, truck: 9, van: 6 }[k] ?? 5);
  return Object.fromEntries(Object.entries(all).map(([k, parts]) => [k, model(parts)]));
}
