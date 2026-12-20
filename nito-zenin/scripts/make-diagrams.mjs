// Generates the hand-drawn style diagrams in src/diagrams/*.svg.
// Run: node scripts/make-diagrams.mjs
// Every diagram is black marker on a transparent background. A displacement filter plus a little
// coordinate jitter gives the lines a hand-drawn wobble; text uses the bundled Patrick Hand font.
import {mkdirSync, writeFileSync} from 'node:fs';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const out = resolve(dirname(fileURLToPath(import.meta.url)), '../src/diagrams');
mkdirSync(out, {recursive: true});

function rng(seed) { // small deterministic PRNG so rebuilds produce identical files
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const f = (n) => Math.round(n * 10) / 10;

function pen(seed) {
  const r = rng(seed);
  const j = (n) => (r() - 0.5) * 2 * n;
  const parts = [];
  const add = (s) => parts.push(s);
  const stroke = (d, w = 3.4, extra = '') => add(`<path d="${d}" fill="none" stroke="#111" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`);
  const api = {
    line(x1, y1, x2, y2, o = {}) {
      const mx = (x1 + x2) / 2 + j(3), my = (y1 + y2) / 2 + j(3);
      stroke(`M${f(x1 + j(1.5))} ${f(y1 + j(1.5))} Q${f(mx)} ${f(my)} ${f(x2 + j(1.5))} ${f(y2 + j(1.5))}`, o.w ?? 3.4, o.dash ? `stroke-dasharray="${o.dash}"` : '');
    },
    poly(points, o = {}) {
      let d = '';
      points.forEach(([x, y], i) => { d += (i ? 'L' : 'M') + f(x + j(1)) + ' ' + f(y + j(1)); });
      stroke(d, o.w ?? 3.4, o.dash ? `stroke-dasharray="${o.dash}"` : '');
    },
    curve(points, o = {}) { // smooth line through points
      let d = `M${f(points[0][0])} ${f(points[0][1])}`;
      for (let i = 1; i < points.length; i++) {
        const [px, py] = points[i - 1], [x, y] = points[i];
        d += ` Q${f(px + (x - px) / 2 + j(1.5))} ${f(py + j(1.5) + (y - py) / 2)} ${f(x)} ${f(y)}`;
      }
      stroke(d, o.w ?? 3.4, o.dash ? `stroke-dasharray="${o.dash}"` : '');
    },
    circle(cx, cy, r, o = {}) {
      const k = r * 0.5523, e = () => j(r * 0.05);
      const d = `M${f(cx - r)} ${f(cy + e())} C${f(cx - r)} ${f(cy - k)} ${f(cx - k)} ${f(cy - r)} ${f(cx + e())} ${f(cy - r)}`
        + ` C${f(cx + k)} ${f(cy - r)} ${f(cx + r)} ${f(cy - k)} ${f(cx + r + e())} ${f(cy)}`
        + ` C${f(cx + r)} ${f(cy + k)} ${f(cx + k)} ${f(cy + r)} ${f(cx + e())} ${f(cy + r + e())}`
        + ` C${f(cx - k)} ${f(cy + r)} ${f(cx - r)} ${f(cy + k)} ${f(cx - r + 2 + e())} ${f(cy - 2)}`;
      stroke(d, o.w ?? 3.4, o.dash ? `stroke-dasharray="${o.dash}"` : '');
    },
    rect(x, y, w, h, o = {}) {
      const ov = 4;
      api.line(x - ov, y, x + w + ov, y + j(1.5), o);
      api.line(x + w, y - ov, x + w + j(1.5), y + h + ov, o);
      api.line(x + w + ov, y + h, x - ov, y + h + j(1.5), o);
      api.line(x, y + h + ov, x + j(1.5), y - ov, o);
    },
    arrow(x1, y1, x2, y2, o = {}) {
      api.line(x1, y1, x2, y2, o);
      const a = Math.atan2(y2 - y1, x2 - x1), L = o.head ?? 16;
      for (const s of [-1, 1]) api.line(x2, y2, x2 - L * Math.cos(a + s * 0.5), y2 - L * Math.sin(a + s * 0.5), {w: o.w ?? 3.4});
    },
    text(x, y, str, o = {}) {
      const rot = o.rot ?? j(1.2);
      add(`<text x="${x}" y="${y}" font-family="'Patrick Hand','Comic Sans MS',cursive" font-size="${o.size ?? 30}" fill="#111" text-anchor="${o.anchor ?? 'start'}" transform="rotate(${f(rot)} ${x} ${y})">${str}</text>`);
    },
    hatch(x, y, w, h, gap = 9) {
      for (let xx = x + gap; xx < x + w; xx += gap) api.line(xx, y + h - 2, xx - 8, y + 4, {w: 1.8});
    },
    raw: add,
    get parts() { return parts; },
    j,
  };
  return api;
}

function svg(name, w, h, label, build, seed = 7) {
  const p = pen(seed);
  build(p);
  const id = 'rough-' + name;
  const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${label}">`
    + `<defs><filter id="${id}" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="${seed}" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.4"/></filter></defs>`
    + `<g filter="url(#${id})">${p.parts.join('')}</g></svg>\n`;
  writeFileSync(resolve(out, name + '.svg'), body);
}

// 1. One city number versus link-by-link speeds.
svg('city-vs-link', 640, 300, 'Left: one city average of 23 km/h. Right: a small graph of stops where every link has its own speed.', (p) => {
  p.text(30, 48, 'city average', {size: 38, rot: -2});
  p.circle(150, 175, 86);
  p.text(150, 180, '23', {size: 62, anchor: 'middle', rot: -2});
  p.text(150, 222, 'km/h', {size: 30, anchor: 'middle'});
  p.text(360, 48, 'link by link', {size: 38, rot: -2});
  const N = {a: [385, 135], b: [535, 105], c: [605, 200], d: [490, 215], e: [395, 262]};
  const E = [['a', 'b', '31', [0, -14]], ['b', 'c', '22', [24, -2]], ['c', 'd', '9', [6, 30]], ['d', 'e', '17', [8, 32]], ['a', 'd', '26', [-8, -12]], ['b', 'd', '12', [18, 6]], ['a', 'e', '28', [-26, 8]]];
  for (const [u, v] of E) p.line(...N[u], ...N[v], {w: 3});
  for (const [u, v, t, [dx, dy]] of E) p.text((N[u][0] + N[v][0]) / 2 + dx, (N[u][1] + N[v][1]) / 2 + dy, t, {size: 26, anchor: 'middle'});
  for (const k of Object.values(N)) { p.raw(`<circle cx="${k[0]}" cy="${k[1]}" r="15" fill="#fff"/>`); p.circle(k[0], k[1], 15); }
}, 11);

// 2. A tap snaps to the nearest covered stop within 900 m.
svg('stop-snap', 640, 310, 'A tap on the map with a dashed circle of radius 900 metres. The nearest covered stop inside it is picked.', (p) => {
  const c = [230, 160];
  p.circle(c[0], c[1], 118, {dash: '10 9', w: 2.8});
  p.line(c[0], c[1], c[0] + 118, c[1], {w: 2.2});
  p.text(c[0] + 58, c[1] - 10, '900 m', {size: 26, anchor: 'middle'});
  p.line(c[0] - 12, c[1] - 12, c[0] + 12, c[1] + 12, {w: 4}); p.line(c[0] + 12, c[1] - 12, c[0] - 12, c[1] + 12, {w: 4});
  p.text(c[0] - 14, c[1] + 40, 'your tap', {size: 28, anchor: 'end'});
  const S = {near: [300, 205], far: [180, 90], out: [440, 110], none: [70, 232]};
  p.line(c[0] + 10, c[1] + 12, S.near[0] - 12, S.near[1] - 8, {w: 2.4, dash: '3 8'});
  p.circle(...S.near, 15, {w: 4}); p.circle(...S.near, 8, {w: 2.4});
  p.circle(...S.far, 13); p.circle(...S.out, 13); p.circle(...S.none, 13, {dash: '4 6', w: 2.6});
  p.arrow(400, 262, 322, 222, {w: 2.8, head: 14});
  p.text(300, 296, 'nearest covered stop', {size: 28});
  p.text(462, 116, 'too far', {size: 26});
  p.text(20, 258, 'not covered', {size: 24, rot: 0});
}, 21);

// 3. One pair, three goals.
svg('three-goals', 640, 270, 'The same start A and destination B drawn three times. Fastest, shortest and lowest fuel can choose different paths.', (p) => {
  const base = {A: [28, 112], N1: [95, 66], N2: [92, 165], N3: [150, 108], B: [182, 205]};
  const edges = [['A', 'N1'], ['A', 'N2'], ['N1', 'N3'], ['N2', 'N3'], ['N2', 'B'], ['N3', 'B']];
  const best = [['A', 'N1', 'N3', 'B'], ['A', 'N2', 'B'], ['A', 'N2', 'N3', 'B']];
  ['fastest', 'shortest', 'lowest fuel'].forEach((title, i) => {
    const ox = i * 218 + 6, oy = 40;
    const P = (k) => [base[k][0] + ox, base[k][1] + oy];
    p.text(ox + 100, 36, title, {size: 32, anchor: 'middle'});
    for (const [u, v] of edges) p.line(...P(u), ...P(v), {w: 1.9});
    p.poly(best[i].map(P), {w: 6.2});
    for (const k of Object.keys(base)) { const [x, y] = P(k); p.raw(`<circle cx="${x}" cy="${y}" r="${k === 'A' || k === 'B' ? 14 : 9}" fill="#fff"/>`); p.circle(x, y, k === 'A' || k === 'B' ? 14 : 9, {w: 3}); }
    p.text(P('A')[0] - 2, P('A')[1] - 24, 'A', {size: 30, anchor: 'middle'});
    p.text(P('B')[0] + 24, P('B')[1] + 8, 'B', {size: 30});
  });
}, 33);

// 4. The same path, recalculated for every clock hour.
svg('hour-bars', 640, 320, 'A bar chart of trip time for the same path at six, seven, eight, nine, ten and eleven in the morning, with the nine o clock bar picked.', (p) => {
  p.line(70, 30, 70, 262, {w: 3.2}); p.line(70, 262, 610, 262, {w: 3.2});
  p.text(24, 140, 'minutes', {size: 28, anchor: 'middle', rot: -90});
  const hs = [92, 150, 214, 220, 196, 128], xs = [100, 184, 268, 352, 436, 520], lab = ['6', '7', '8', '9', '10', '11'];
  xs.forEach((x, i) => {
    p.rect(x, 262 - hs[i], 58, hs[i], {w: 3});
    p.hatch(x, 262 - hs[i], 58, hs[i]);
    p.text(x + 29, 296, lab[i], {size: 28, anchor: 'middle'});
  });
  p.text(330, 318, 'hour of day', {size: 24, anchor: 'middle'});
  p.arrow(470, 40, 396, 60, {w: 3, head: 14});
  p.text(492, 30, 'tap a bar,', {size: 28});
  p.text(492, 58, 'search again', {size: 28});
}, 44);

// 5. What "unusual" means: well below the usual speed.
svg('slowdown', 640, 320, 'Two speed curves across the day. The dashed typical curve and the solid observed curve fall apart at the evening peak, which is flagged as an unusual slowdown.', (p) => {
  p.line(70, 30, 70, 266, {w: 3.2}); p.line(70, 266, 612, 266, {w: 3.2});
  p.text(26, 150, 'km/h', {size: 28, anchor: 'middle', rot: -90});
  const typical = [[78, 100], [150, 140], [220, 186], [290, 142], [360, 108], [430, 150], [500, 190], [570, 130]];
  const now = [[78, 108], [150, 146], [220, 192], [290, 150], [360, 116], [430, 196], [500, 242], [570, 198]];
  p.curve(typical, {w: 3, dash: '11 9'});
  p.curve(now, {w: 4.6});
  p.line(500, 196, 500, 238, {w: 2.4}); p.line(492, 196, 508, 196, {w: 2.4}); p.line(492, 238, 508, 238, {w: 2.4});
  p.arrow(468, 106, 496, 190, {w: 2.8, head: 13});
  p.text(150, 46, 'unusual slowdown:', {size: 28});
  p.text(150, 76, 'down 25% and at least 3 km/h', {size: 26});
  p.text(120, 220, 'typical (dashed)', {size: 26, rot: -2}); p.text(582, 222, 'now', {size: 28, rot: 2});
  p.text(340, 304, 'time of day', {size: 24, anchor: 'middle'});
}, 52);

// 6. Many map nodes, one junction.
svg('junction', 640, 270, 'Left: four map nodes around one crossing. Right: the same crossing is a single junction.', (p) => {
  const cross = (cx, cy) => { p.line(cx - 90, cy, cx + 90, cy, {w: 8}); p.line(cx, cy - 90, cx, cy + 90, {w: 8}); };
  cross(150, 135); cross(490, 135);
  for (const [dx, dy] of [[-22, -20], [24, -26], [-26, 22], [22, 26]]) { p.raw(`<circle cx="${150 + dx}" cy="${135 + dy}" r="11" fill="#fff"/>`); p.circle(150 + dx, 135 + dy, 11, {w: 3}); }
  p.text(150, 250, '4 map nodes', {size: 32, anchor: 'middle'});
  p.arrow(262, 135, 372, 135, {w: 3.6});
  p.raw(`<circle cx="490" cy="135" r="30" fill="#fff"/>`); p.circle(490, 135, 30, {w: 3.6});
  p.text(490, 250, '1 junction', {size: 32, anchor: 'middle'});
}, 61);

// 7. A strip of recent readings becomes one forecast.
svg('forecast-strip', 640, 330, 'A strip of the last readings, 24, 22, 19 and 12 km per hour, becomes a forecast of 14 km per hour for the next hour.', (p) => {
  p.text(20, 106, 'last hour:', {size: 36});
  p.rect(190, 62, 420, 66, {w: 3.4});
  [270, 340, 410].forEach((x) => p.line(x, 64, x + p.j(2), 126, {w: 2.4}));
  ['24', '22', '19', '12'].forEach((t, i) => p.text(230 + i * 70, 108, t, {size: 38, anchor: 'middle'}));
  p.text(520, 108, '…', {size: 38, anchor: 'middle'});
  p.text(400, 46, '(typical: 21)', {size: 26, anchor: 'middle', rot: -2});
  p.poly([[330, 160], [330, 204], [292, 204], [372, 258], [452, 204], [414, 204], [414, 160], [330, 160]], {w: 3.6});
  p.text(20, 316, 'next hour:', {size: 36});
  p.text(200, 318, '[', {size: 64}); p.text(222, 316, '14 km/h', {size: 42}); p.text(366, 318, ']', {size: 64});
  p.text(410, 316, 'from the hourly profile', {size: 24});
}, 72);

// 8. Who sees what.
svg('who-sees-what', 640, 320, 'Your browser asks OpenStreetMap only for the visible map tiles. It contacts the OSRM demo server only if you confirm a driving route.', (p) => {
  p.rect(24, 112, 170, 92, {w: 3.6});
  p.text(109, 150, 'your', {size: 32, anchor: 'middle'}); p.text(109, 186, 'browser', {size: 32, anchor: 'middle'});
  p.rect(430, 22, 190, 70, {w: 3.2}); p.text(525, 66, 'OpenStreetMap', {size: 30, anchor: 'middle'});
  p.rect(430, 226, 190, 70, {w: 3.2, dash: '9 7'}); p.text(525, 270, 'OSRM demo', {size: 30, anchor: 'middle'});
  p.arrow(198, 130, 424, 66, {w: 3.2});
  p.text(268, 70, 'visible tiles only', {size: 26, rot: -9});
  p.arrow(198, 188, 424, 258, {w: 3, dash: '9 8'});
  p.text(196, 292, 'only after you say yes', {size: 25, rot: 4});
  p.text(109, 238, 'routes and', {size: 24, anchor: 'middle'}); p.text(109, 264, 'exports stay here', {size: 24, anchor: 'middle'});
}, 83);

// 9. No road, no route.
svg('no-road', 640, 240, 'Two groups of stops with no road between them. The planner refuses instead of drawing a straight line.', (p) => {
  const L = {a: [60, 120], b: [130, 70], c: [140, 170]}, R = {a: [500, 70], b: [560, 130], c: [490, 175]};
  const link = (o, a, b) => p.line(...o[a], ...o[b], {w: 3});
  link(L, 'a', 'b'); link(L, 'a', 'c'); link(L, 'b', 'c'); link(R, 'a', 'b'); link(R, 'b', 'c'); link(R, 'a', 'c');
  for (const o of [L, R]) for (const k of Object.values(o)) { p.raw(`<circle cx="${k[0]}" cy="${k[1]}" r="14" fill="#fff"/>`); p.circle(k[0], k[1], 14, {w: 3.2}); }
  p.text(60, 160, 'A', {size: 34, anchor: 'middle'}); p.text(590, 150, 'B', {size: 34});
  p.line(168, 118, 462, 122, {w: 2.6, dash: '4 12'});
  p.line(300, 98, 330, 142, {w: 5}); p.line(330, 98, 300, 142, {w: 5});
  p.text(315, 196, 'no road in the data,', {size: 28, anchor: 'middle'});
  p.text(315, 226, 'so no shortcut', {size: 28, anchor: 'middle'});
}, 94);

console.log('diagrams written to', out);
