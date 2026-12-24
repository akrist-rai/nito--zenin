// What is in the air: whether it is dark over a city, and the lights, the stars and the rain of the drive.
import * as THREE from 'three';
import { heap, rgb } from './print.js';

const RAD = Math.PI / 180;
/** How many degrees the sun stands above the horizon. at: milliseconds. Good to about half a degree. */
export function sun(at, [lon, lat]) {
  const d = at / 86_400_000 - 10957.5, g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d, l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, tilt = 23.439 * RAD;
  const up = Math.asin(Math.sin(tilt) * Math.sin(l)), across = Math.atan2(Math.cos(tilt) * Math.sin(l), Math.cos(l)), turn = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * RAD - across;
  return Math.asin(Math.sin(lat * RAD) * Math.sin(up) + Math.cos(lat * RAD) * Math.cos(up) * Math.cos(turn)) / RAD;
}
/** Street lamps go on a little after sunset. */
export const dark = (at, where) => sun(at, where) < -2;

const LAMP = rgb('#FFB765'), HEAD = rgb('#FFF0CF'), RED = rgb('#FF3B2B'), BLUE = rgb('#3F7BFF'), MOST = 900;

/** Light that lies on the road and hangs around lamps. Only made at night. floor: the scene under everything, scene: the one with the city. */
export function lights(kit, floor, scene) {
  const g = new THREE.InstancedBufferGeometry(), at = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4), hue = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setAttribute('at', at); g.setAttribute('hue', hue);
  const pools = new THREE.Mesh(g, kit.pool), h = new THREE.BufferGeometry(), spot = new THREE.BufferAttribute(new Float32Array(MOST * 3), 3), tint = new THREE.BufferAttribute(new Float32Array(MOST * 4), 4);
  h.setAttribute('position', spot); h.setAttribute('hue', tint);
  const halos = new THREE.Points(h, kit.halo); pools.frustumCulled = halos.frustumCulled = false; pools.renderOrder = 6; halos.renderOrder = 20; floor.add(pools); scene.add(halos);
  let n = 0, m = 0;
  const pool = (x, y, turn, long, c, strong) => { if (n < MOST) { at.setXYZW(n, x, y, turn, long); hue.setXYZW(n++, c.r, c.g, c.b, strong); } };
  const halo = (x, y, z, c, size) => { if (m < MOST) { spot.setXYZ(m, x, y, z); tint.setXYZW(m++, c.r, c.g, c.b, size); } };
  return {
    /** lamps: where street lamps hang. cars: the vehicles, with how long each is. eye: the camera. own: the vehicle of the trip, urgent if its lamps flash. */
    show({ lamps, cars, eye, wet, own, urgent, blink }) {
      n = m = 0;
      // when there is no room for more, those that matter most are there already
      if (urgent) for (const [c, on] of [[RED, blink], [BLUE, !blink]]) if (on) { pool(own.x, own.y, 0, -19, c, 0.7); halo(own.x, own.y, 2.9, c, 3.4); }
      for (const l of lamps) { pool(l.x, l.y, 0, -13, LAMP, 0.62); halo(l.x, l.y, 7.7, LAMP, 2.6); if (wet) pool(l.x, l.y, Math.atan2(eye.y - l.y, eye.x - l.x), 22, LAMP, 0.4); }
      for (const c of [own, ...cars]) {
        const [a, b] = [Math.cos(c.turn), Math.sin(c.turn)], f = c.long / 2;
        pool(c.x + a * f, c.y + b * f, c.turn, c === own ? 34 : 17, HEAD, c === own ? 0.75 : 0.5);
        pool(c.x - a * f, c.y - b * f, c.turn + Math.PI, 5, RED, 0.4);
      }
      g.instanceCount = n; h.setDrawRange(0, m); for (const a of [at, hue, spot, tint]) a.needsUpdate = true;
    }
  };
}

/** Stars that turn with nobody, and a moon. */
export function stars(kit, scene, chance) {
  const h = heap({ position: 3, size: 1 });
  for (let i = 0; i < 520; i++) { const turn = chance(i, 1) * 2 * Math.PI, up = 0.03 + chance(i, 2) ** 1.6 * 1.3; h.push('position', Math.cos(turn) * Math.cos(up), Math.sin(turn) * Math.cos(up), Math.sin(up)); h.push('size', 1 + chance(i, 3) ** 3 * 2.4); }
  h.push('position', -0.62, 0.72, 0.3); h.push('size', 46);
  const all = new THREE.Points(h.done(), kit.star); all.frustumCulled = false; all.renderOrder = -1; scene.add(all);
}

/** Streaks around the camera, which come back at the top when they have reached the bottom. */
export function rain(kit, scene, chance) {
  const h = heap({ position: 3, tip: 1 });
  for (let i = 0; i < 2600; i++) for (const tip of [0, 1]) { h.push('position', chance(i, 4), chance(i, 5), chance(i, 6)); h.push('tip', tip); }
  const all = new THREE.LineSegments(h.done(), kit.drop); all.frustumCulled = false; all.renderOrder = 21; scene.add(all);
  return all;
}
