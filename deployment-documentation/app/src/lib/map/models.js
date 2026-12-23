// Small solid models, x forward and z up, in metres.
import * as THREE from 'three';
import { BLUE, INK, WHITE, YELLOW } from './paint.js';
import { rgb } from './print.js';

const box = (l, w, h, x, y, z) => new THREE.BoxGeometry(l, w, h).translate(x, y, z + h / 2);
const wheel = (r, x, y) => new THREE.CylinderGeometry(r, r, 0.34, 12).translate(x, y, r);
const wheels = (r, xs, w) => xs.flatMap((x) => [-1, 1].map((s) => [wheel(r, x, s * (w / 2 - 0.1)), INK]));
/** The outline from the side, as thick as the vehicle is wide. */
const side = (points, w) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z))), { depth: w, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, w / 2, 0);

/** Parts of [geometry, colour] become one geometry with flat faces and a colour at every corner. */
function model(parts) {
  const position = [], normal = [], color = [];
  for (const [g, colour] of parts) {
    const p = g.index ? g.toNonIndexed() : g, c = rgb(colour);
    p.computeVertexNormals();
    position.push(...p.attributes.position.array); normal.push(...p.attributes.normal.array);
    for (let i = 0; i < p.attributes.position.count; i++) color.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries({ position, normal, color })) out.setAttribute(k, new THREE.Float32BufferAttribute(v, 3));
  return out;
}

const car = (c, glass = INK) => [
  [side([[-2, 0.35], [-2.05, 0.85], [-1.8, 0.98], [1, 0.95], [1.95, 0.78], [2.05, 0.35]], 1.72), c], [side([[-1.6, 0.96], [-1.1, 1.42], [0.35, 1.42], [1.05, 0.94]], 1.5), glass],
  [box(1.35, 1.44, 0.07, -0.38, 0, 1.42), c], ...wheels(0.33, [-1.25, 1.25], 1.72)];
const auto = [
  [side([[-1.3, 0.3], [-1.3, 0.95], [0.5, 0.95], [1.15, 0.75], [1.25, 0.3]], 1.3), INK], [side([[-1.32, 0.95], [-1.25, 1.6], [0.45, 1.6], [0.95, 0.95], [0.82, 0.95], [0.4, 1.45], [-0.35, 1.45], [-0.35, 0.95]], 1.3), YELLOW],
  [box(1.75, 1.34, 0.12, -0.4, 0, 1.58), YELLOW], ...wheels(0.27, [-0.8], 1.3), [wheel(0.27, 0.95, 0), INK]];
const bus = (c) => [
  [side([[-5.2, 0.45], [-5.2, 3], [5, 3], [5.25, 1.6], [5.25, 0.45]], 2.5), c], [box(9.6, 2.56, 0.95, 0, 0, 1.55), INK], [box(0.1, 2.1, 1.1, 5.2, 0, 1.45), INK],
  ...[-3.9, -2.4, -0.9, 0.6, 2.1, 3.6].map((x) => [box(0.16, 2.6, 0.97, x, 0, 1.54), c]), ...wheels(0.5, [-3.2, 3.3], 2.5)];
const cab = [...car(YELLOW), [box(0.32, 0.8, 0.26, -0.4, 0, 1.49), WHITE], [box(1.2, 1.76, 0.16, -0.4, 0, 0.62), INK]];
const lamps = (x, z) => [[box(0.34, 0.86, 0.3, x, 0.5, z), '#E5362B'], [box(0.34, 0.86, 0.3, x, -0.5, z), BLUE]];
const ambulance = (tone) => [
  [side([[-2.9, 0.4], [-2.9, 2.55], [0.95, 2.55], [1.35, 2.3], [2, 1.5], [2.85, 1.25], [2.95, 0.4]], 2.1), WHITE], [side([[1.18, 1.5], [1.42, 2.22], [2, 1.53]], 2.16), INK],
  [box(5.72, 2.14, 0.34, -0.06, 0, 0.98), tone], [box(0.05, 1.7, 0.62, -2.92, 0, 1.65), INK], [box(1.5, 0.46, 0.05, -1.35, 0, 2.55), tone], [box(0.46, 1.5, 0.05, -1.35, 0, 2.55), tone], ...lamps(0.72, 2.55), ...wheels(0.42, [-1.8, 1.85], 2.1)];
const engine = (tone) => [
  [side([[-3.9, 0.5], [-3.9, 2.5], [1.5, 2.5], [1.5, 2.75], [3.5, 2.75], [3.8, 1.7], [3.85, 0.5]], 2.3), tone], [box(1.5, 2.36, 0.8, 2.5, 0, 1.75), INK], [box(0.08, 2, 0.85, 3.72, 0, 1.75), INK], [box(5.2, 2.34, 0.28, -1.25, 0, 1.15), WHITE],
  [box(5.6, 0.14, 0.16, -0.9, 0.42, 2.72), WHITE], [box(5.6, 0.14, 0.16, -0.9, -0.42, 2.72), WHITE], ...Array.from({ length: 9 }, (_, i) => [box(0.12, 0.84, 0.12, -3.5 + i * 0.65, 0, 2.74), WHITE]), ...lamps(2.6, 2.75), ...wheels(0.52, [-2.5, 2.6], 2.3)];
const tree = (tone) => { const leaf = '#' + rgb(tone).lerp(rgb(WHITE), 0.3).getHexString(THREE.LinearSRGBColorSpace); return [[new THREE.IcosahedronGeometry(1, 1).scale(1, 1, 1.1).translate(0, 0, 1.75), leaf], [box(0.16, 0.16, 0.95, 0, 0, 0), INK]]; };
const tank = [[new THREE.CylinderGeometry(0.8, 0.9, 1.6, 12).rotateX(Math.PI / 2).translate(0, 0, 0.8), INK]];

/** Every model in the colours of the page. */
export const models = (c) => Object.fromEntries(Object.entries({
  white: car(WHITE), ink: car(INK, c.mid), tone: car(c.tone), auto, bus: bus(WHITE), 'bus tone': bus(c.tone), cab, everyone: car(YELLOW), ambulance: ambulance(c.tone), fire: engine(c.tone), tree: tree(c.tone), tank
}).map(([k, parts]) => [k, model(parts)]));
