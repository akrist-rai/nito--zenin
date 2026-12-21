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

// ---------------------------------------------------------------------------------------------
// Essay figures (all schematic or drawn from numbers quoted on the site; each caption says which).

const white = (p, x, y, w, h) => p.raw(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff"/>`);
const dot = (p, x, y, r, w = 3.4) => { p.raw(`<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`); p.circle(x, y, r, {w}); };

// 10. Everyone takes the fastest route, versus riders spread across routes.
svg('herd-vs-spread', 640, 330, 'Two panels, each with a start, an end and two roads, route B on top and route C below. Left: every car is on route B and route C is empty. Right: the cars are shared between the two roads.', (p) => {
  const panel = (x0, line1, line2, top, bottom, foot) => {
    p.text(x0 + 140, 34, line1, {size: 30, anchor: 'middle'});
    p.text(x0 + 140, 66, line2, {size: 30, anchor: 'middle'});
    const S = [x0 + 22, 190], T = [x0 + 270, 190];
    p.poly([S, [x0 + 62, 122], [x0 + 232, 122], T], {w: 4.6});
    p.poly([S, [x0 + 62, 258], [x0 + 232, 258], T], {w: 4.6});
    dot(p, ...S, 13); dot(p, ...T, 13);
    p.text(x0 + 147, 158, 'route B', {size: 26, anchor: 'middle'});
    p.text(x0 + 147, 238, 'route C', {size: 26, anchor: 'middle'});
    for (let i = 0; i < top; i++) { white(p, x0 + 66 + i * 21, 108, 17, 15); p.rect(x0 + 66 + i * 21, 108, 17, 15, {w: 2.4}); }
    for (let i = 0; i < bottom; i++) { white(p, x0 + 66 + i * 21, 244, 17, 15); p.rect(x0 + 66 + i * 21, 244, 17, 15, {w: 2.4}); }
    p.text(x0 + 140, 306, foot, {size: 28, anchor: 'middle'});
  };
  panel(10, 'everyone takes', 'the fastest route', 8, 0, 'one road jams');
  panel(330, 'riders are spread', 'across the routes', 5, 3, 'the load is shared');
}, 101);

// 11. Riders become route shares (a real draw of controllers.splitting.assign_riders).
svg('share-strip', 640, 330, 'A strip of ten riders, r1 to r10, becomes a strip of routes: B, A, B, B, B, A, B, A, B, B. That is seven riders on route B and three on route A, from planned shares of 70 and 30 percent.', (p) => {
  const riders = Array.from({length: 10}, (_, i) => 'r' + (i + 1));
  const routes = 'BABBBABABB'.split('');
  const x0 = 150, w = 470;
  p.text(20, 100, 'riders:', {size: 34});
  p.rect(x0, 62, w, 60, {w: 3.4});
  riders.forEach((r, i) => { if (i) p.line(x0 + i * 47, 64, x0 + i * 47 + p.j(2), 120, {w: 2.2}); p.text(x0 + i * 47 + 23.5, 102, r, {size: 26, anchor: 'middle'}); });
  p.arrow(385, 140, 385, 214, {w: 3.6, head: 16});
  p.text(368, 168, 'assign_riders', {size: 28, anchor: 'end'});
  p.text(368, 198, 'shares A 0.3, B 0.7 · seed 7', {size: 24, anchor: 'end'});
  p.text(20, 262, 'routes:', {size: 34});
  p.rect(x0, 224, w, 60, {w: 3.4});
  routes.forEach((r, i) => { if (i) p.line(x0 + i * 47, 226, x0 + i * 47 + p.j(2), 282, {w: 2.2}); if (r === 'A') p.hatch(x0 + i * 47 + 3, 228, 42, 52, 9); p.text(x0 + i * 47 + 23.5, 264, r, {size: 34, anchor: 'middle'}); });
  p.text(385, 318, '7 of 10 on B (planned 70%) · one real draw', {size: 26, anchor: 'middle'});
}, 111);

// 12. What a sudden drop in the share on route B looks like, and when a CUSUM alarm fires. Schematic.
svg('detector-schematic', 640, 380, 'Schematic, not data. Top: the share of riders choosing route B hovers near its usual level, then drops suddenly and stays lower. Bottom: a running score stays near zero, then climbs after the drop and crosses a threshold line, which raises the alarm a few windows after the drop.', (p) => {
  p.text(626, 24, 'schematic, not data', {size: 28, anchor: 'end', rot: 0});
  // top panel
  p.line(70, 40, 70, 176, {w: 3}); p.line(70, 176, 620, 176, {w: 3});
  p.text(30, 110, 'share on B', {size: 24, anchor: 'middle', rot: -90});
  p.line(72, 80, 618, 80, {w: 2, dash: '9 9'});
  p.text(612, 70, 'usual share', {size: 22, anchor: 'end'});
  const pts = [];
  for (let x = 80; x <= 610; x += 15) pts.push([x, (x < 330 ? 80 : 128) + p.j(11)]);
  p.poly(pts, {w: 3.4});
  p.line(330, 44, 330, 176, {w: 2.4, dash: '3 7'});
  p.text(322, 56, 'sudden drop', {size: 24, anchor: 'end'});
  // bottom panel
  p.line(70, 214, 70, 330, {w: 3}); p.line(70, 330, 620, 330, {w: 3});
  p.text(30, 270, 'running score', {size: 24, anchor: 'middle', rot: -90});
  const sc = [];
  for (let x = 80; x <= 330; x += 15) sc.push([x, 322 - Math.abs(p.j(9))]);
  for (let x = 345, k = 0; x <= 610; x += 15, k++) sc.push([x, Math.max(226, 318 - k * 7.4 + p.j(5))]);
  p.poly(sc, {w: 3.4});
  p.line(72, 244, 618, 244, {w: 2.4, dash: '9 9'});
  p.text(80, 236, 'threshold', {size: 22});
  p.line(330, 214, 330, 330, {w: 2.4, dash: '3 7'});
  const ax = 330 + 11 * 15;
  p.arrow(ax, 296, ax, 252, {w: 3.4, head: 14}); p.text(ax + 8, 306, 'alarm', {size: 28});
  p.line(330, 346, ax, 346, {w: 3}); p.line(330, 338, 330, 354, {w: 3}); p.line(ax, 338, ax, 354, {w: 3});
  p.text((330 + ax) / 2, 372, 'delay', {size: 26, anchor: 'middle'});
  p.text(612, 372, 'time (windows)', {size: 22, anchor: 'end'});
}, 121);

// 13. The proposed layered stack. Only the allocator exists.
svg('layered-stack', 640, 450, 'A stack of layers. From the top: safety and evaluation, proposed; splitter, the allocator, which is built; routes and ETA correction, proposed; combiner, proposed; at the bottom, forecasters and a risk head, both proposed. Only the allocator exists.', (p) => {
  const row = (y, name, built, tag) => {
    p.rect(30, y, 580, 54, built ? {w: 5.4} : {w: 3, dash: '11 8'});
    p.text(48, y + 37, name, {size: 29});
    p.text(594, y + 35, tag, {size: 22, anchor: 'end'});
  };
  row(20, 'Safety and evaluation', false, 'proposed, not built');
  row(98, 'Splitter: the allocator', true, 'built');
  row(176, 'Routes and ETA correction', false, 'proposed, not built');
  row(254, 'Combiner: a soft blend', false, 'proposed, not built');
  p.rect(30, 344, 280, 62, {w: 3, dash: '11 8'}); p.text(46, 382, 'Forecasters', {size: 28}); p.text(296, 396, 'proposed', {size: 20, anchor: 'end'});
  p.rect(330, 344, 280, 62, {w: 3, dash: '11 8'}); p.text(346, 382, 'Risk head', {size: 28}); p.text(596, 396, 'proposed', {size: 20, anchor: 'end'});
  for (const y of [98, 176, 254]) p.arrow(320, y - 4, 320, y - 20, {w: 2.8, head: 9});
  p.arrow(170, 338, 250, 316, {w: 2.8, head: 10}); p.arrow(470, 338, 390, 316, {w: 2.8, head: 10});
  p.text(320, 436, 'each layer uses what the one below produces', {size: 22, anchor: 'middle'});
}, 131);

// 14. The saving by assumed rider temperature, drawn to scale from the numbers in the sweep table.
const SWEEP = [['5 s', 5.22], ['10 s', 2.76], ['30 s', 0.18], ['60 s', -0.05], ['120 s', 0.06], ['300 s', 0.16]];
svg('baseline-bars', 640, 390, 'Bar chart drawn to scale. One tall bar: 9.09 percent saved against riders who all take the fastest route. Six bars for softmax riders by assumed temperature: 5.22 percent at 5 seconds, 2.76 at 10, 0.18 at 30, minus 0.05 at 60, 0.06 at 120 and 0.16 at 300 seconds. Beyond 10 seconds the savings are almost invisible.', (p) => {
  const base = 300, k = 24; // pixels per percentage point
  p.line(80, 52, 80, base + 6, {w: 3.2}); p.line(80, base, 624, base, {w: 3.2});
  p.text(34, 176, '% saved', {size: 26, anchor: 'middle', rot: -90});
  const bar = (x, w, v, label, note) => {
    const h = Math.abs(v) * k, y = v >= 0 ? base - h : base;
    if (h > 3) { white(p, x, y, w, h); p.rect(x, y, w, h, {w: 3}); p.hatch(x, y, w, h); } else p.line(x, y, x + w, y, {w: 5});
    p.text(x + w / 2, (v >= 0 ? y - 10 : base - 12), v.toFixed(2), {size: 24, anchor: 'middle'});
    p.text(x + w / 2, base + 44, label, {size: 24, anchor: 'middle'});
    if (note) p.text(x + w / 2, base + 72, note, {size: 22, anchor: 'middle'});
  };
  bar(98, 70, 9.09, 'fastest', 'vs everyone');
  p.line(190, 70, 190, base + 60, {w: 2, dash: '4 9'});
  SWEEP.forEach(([lab, v], i) => bar(214 + i * 66, 50, v, lab, ''));
  p.text(417, base + 72, 'vs softmax riders, by assumed temperature', {size: 22, anchor: 'middle'});
  p.arrow(470, 112, 376, 268, {w: 2.8, head: 13});
  p.text(626, 96, 'the 0.18% we first quoted', {size: 24, anchor: 'end'});
}, 141);

// 15. From the public feed to the models.
svg('collection-pipeline', 640, 330, 'Four boxes joined by arrows: the public bus-speed feed, which refreshes about every 10 minutes; a collector that visits every 36 minutes; saved snapshots; and usable pairs, two snapshots 60 to 80 minutes apart. Below, a wide box: 72 pairs per city are needed before the adaptive forecasting models are allowed to run.', (p) => {
  const box = (x, lines) => { p.rect(x, 28, 140, 150, {w: 3.4}); lines.forEach((t, i) => p.text(x + 70, 64 + i * 28, t, {size: i ? 22 : 28, anchor: 'middle'})); };
  box(12, ['public feed', 'bus speeds,', 'new data about', 'every 10 min']);
  box(172, ['collector', 'visits every', '36 minutes']);
  box(332, ['snapshots', 'one saved', 'reading per', 'city per visit']);
  box(492, ['usable pairs', 'two snapshots', '60–80 min', 'apart']);
  [152, 312, 472].forEach((x) => p.arrow(x + 2, 102, x + 18, 102, {w: 3, head: 10}));
  p.arrow(562, 188, 562, 232, {w: 3.4, head: 14});
  p.rect(60, 242, 520, 74, {w: 3.4, dash: '12 8'});
  p.text(320, 276, '72 pairs per city, day and night,', {size: 28, anchor: 'middle'});
  p.text(320, 306, 'before the adaptive models switch on', {size: 28, anchor: 'middle'});
}, 151);

// 16. Pairs by part of the day for one city, from the committed data-status snapshot.
const PARTS = ['00–06', '06–11', '11–16', '16–21', '21–24'], BLR = [0, 4, 3, 3, 6];
svg('day-parts', 640, 340, 'Bar chart of usable hourly pairs for Bengaluru by part of the Indian day: 0 pairs from midnight to 6 a.m., 4 from 6 to 11, 3 from 11 to 16, 3 from 16 to 21 and 6 from 21 to 24. The night bar is empty.', (p) => {
  p.text(320, 32, 'Bengaluru: usable hourly pairs by time of day', {size: 28, anchor: 'middle'});
  p.text(320, 60, '(snapshot of 21 Dec 2026, 14:40 IST)', {size: 22, anchor: 'middle'});
  const base = 262, k = 22;
  p.line(60, 86, 60, base + 4, {w: 3.2}); p.line(60, base, 620, base, {w: 3.2});
  BLR.forEach((v, i) => {
    const x = 90 + i * 106, h = v * k;
    if (v) { white(p, x, base - h, 70, h); p.rect(x, base - h, 70, h, {w: 3}); p.hatch(x, base - h, 70, h); } else p.rect(x, base - 14, 70, 14, {w: 2.6, dash: '5 7'});
    p.text(x + 35, base - h - 12, String(v), {size: 28, anchor: 'middle'});
    p.text(x + 35, base + 34, PARTS[i], {size: 24, anchor: 'middle'});
  });
  p.arrow(180, 134, 128, 236, {w: 2.8, head: 13});
  p.text(196, 122, 'night: no pairs at all', {size: 26});
  p.text(320, 326, 'India clock time of the earlier snapshot in each pair', {size: 22, anchor: 'middle'});
}, 161);


// 17. The big picture: the owner's idea as a chain, with the status of each part written in the picture.
svg('big-picture', 640, 600, 'The idea as a chain of boxes. The city, with roads and junctions, feeds riders who choose routes. Riders use apps they already have, for example ride apps and a map app; none is connected. The apps would tell a coordinator how many riders go where, not who they are. The coordinator feeds two parts: an allocator that splits riders so no road jams, simulated; and a detector that notices when riders suddenly avoid a road, simulated. Advice flows back to the riders.', (p) => {
  p.rect(20, 20, 270, 96, {w: 3.6}); p.text(155, 58, 'the city', {size: 32, anchor: 'middle'}); p.text(155, 92, 'roads, junctions, signals', {size: 22, anchor: 'middle'});
  p.rect(350, 20, 270, 96, {w: 3.6}); p.text(485, 58, 'riders', {size: 32, anchor: 'middle'}); p.text(485, 92, 'each picks a route', {size: 22, anchor: 'middle'});
  p.arrow(296, 68, 342, 68, {w: 3.2, head: 12});
  p.text(20, 160, 'apps riders already use (examples, none connected)', {size: 22});
  [['ride app', 20], ['ride app', 230], ['map app', 440]].forEach(([t, x]) => { p.rect(x, 176, 180, 62, {w: 3, dash: '10 7'}); p.text(x + 90, 216, t, {size: 26, anchor: 'middle'}); });
  p.arrow(560, 122, 560, 168, {w: 3, head: 11});
  [110, 320, 530].forEach((x) => p.arrow(x, 244, 320 + (x - 320) * 0.35, 296, {w: 3, head: 11}));
  p.rect(120, 304, 400, 84, {w: 4.6}); p.text(320, 340, 'coordinator', {size: 32, anchor: 'middle'}); p.text(320, 372, 'sees how many go where, not who', {size: 22, anchor: 'middle'});
  p.arrow(240, 394, 170, 440, {w: 3, head: 11}); p.arrow(400, 394, 470, 440, {w: 3, head: 11});
  p.rect(30, 448, 280, 110, {w: 3.6}); p.text(170, 482, 'allocator', {size: 30, anchor: 'middle'}); p.text(170, 512, 'splits riders so', {size: 22, anchor: 'middle'}); p.text(170, 536, 'no road jams · simulated', {size: 22, anchor: 'middle'});
  p.rect(330, 448, 280, 110, {w: 3.6}); p.text(470, 482, 'detector', {size: 30, anchor: 'middle'}); p.text(470, 512, 'notices a sudden dodge', {size: 22, anchor: 'middle'}); p.text(470, 536, 'of a road · simulated', {size: 22, anchor: 'middle'});
  p.curve([[30, 500], [8, 420], [8, 200], [12, 110], [16, 76]], {w: 2.8, dash: '8 7'});
  p.arrow(12, 90, 18, 72, {w: 2.8, head: 10});
  p.text(24, 300, 'advice', {size: 22, rot: -90});
  p.text(320, 590, 'dashed boxes: not connected · the allocator and detector exist only in code', {size: 20, anchor: 'middle'});
}, 171);

// 18. The butterfly effect, drawn: one small nudge upstream changes the queue for everyone behind it. Illustration.
svg('butterfly', 640, 330, 'Illustration, not data. Left: a road with ten cars heading for junction J, and one car nudged onto a side road. Middle: the queue at J is one car shorter, so it stays under capacity. Right: every car that passes J later moves faster, so one small nudge changes many trips.', (p) => {
  p.text(626, 26, 'illustration, not data', {size: 24, anchor: 'end', rot: 0});
  p.text(110, 64, '1. nudge one car', {size: 26, anchor: 'middle'});
  p.line(20, 150, 200, 150, {w: 4.4}); p.curve([[120, 150], [150, 200], [200, 230]], {w: 3.4, dash: '8 6'});
  for (let i = 0; i < 5; i++) { white(p, 26 + i * 18, 138, 14, 12); p.rect(26 + i * 18, 138, 14, 12, {w: 2.2}); }
  white(p, 168, 206, 14, 12); p.rect(168, 206, 14, 12, {w: 2.6});
  p.text(150, 262, 'side road', {size: 20, anchor: 'middle'});
  p.arrow(214, 150, 262, 150, {w: 3, head: 12});
  p.text(330, 64, '2. queue at J', {size: 26, anchor: 'middle'}); p.text(330, 92, 'stays under capacity', {size: 22, anchor: 'middle'});
  dot(p, 330, 150, 26); p.text(330, 160, 'J', {size: 28, anchor: 'middle'});
  p.line(286, 186, 374, 186, {w: 2.4, dash: '6 6'}); p.text(330, 212, 'capacity', {size: 20, anchor: 'middle'});
  p.arrow(364, 150, 420, 150, {w: 3, head: 12});
  p.text(530, 64, '3. everyone behind J', {size: 26, anchor: 'middle'}); p.text(530, 92, 'moves faster', {size: 22, anchor: 'middle'});
  for (let k = 0; k < 3; k++) { p.arrow(440, 130 + k * 30, 610, 120 + k * 36, {w: 2.4, head: 10}); }
  p.text(320, 300, 'a small change upstream spreads to many trips downstream', {size: 24, anchor: 'middle'});
}, 181);

// 19. The bottleneck problem: avoid the jammed node without moving the jam to the other node.
svg('bottleneck', 640, 440, 'Three rows, each a start, two possible junctions N1 and N2, and an end. Row 1, do nothing: every car goes through N1 and it jams. Row 2, tell everyone to avoid N1: every car goes through N2 and N2 jams instead. Row 3, split: some cars through N1 and some through N2, both under capacity.', (p) => {
  const row = (y, title, sub, n1, n2, j1, j2) => {
    p.text(18, y + 46, title, {size: 26}); p.text(18, y + 76, sub, {size: 21});
    void j1; void j2;
    const S = [300, y + 60], T = [610, y + 60];
    p.poly([S, [360, y + 22], [550, y + 22], T], {w: 3.4}); p.poly([S, [360, y + 98], [550, y + 98], T], {w: 3.4});
    dot(p, ...S, 9); dot(p, ...T, 9);
    for (let i = 0; i < n1; i++) { white(p, 366 + i * 17, y + 14, 13, 11); p.rect(366 + i * 17, y + 14, 13, 11, {w: 2}); }
    for (let i = 0; i < n2; i++) { white(p, 366 + i * 17, y + 90, 13, 11); p.rect(366 + i * 17, y + 90, 13, 11, {w: 2}); }
    dot(p, 470, y + 22, 15); p.text(470, y + 30, 'N1', {size: 18, anchor: 'middle'});
    dot(p, 470, y + 98, 15); p.text(470, y + 106, 'N2', {size: 18, anchor: 'middle'});
  };
  row(10, '1. do nothing', 'all through N1: N1 jams', 10, 0, true, false);
  row(150, '2. tell all: "avoid N1"', 'all pile onto N2: N2 jams', 0, 10, false, true);
  row(290, '3. split', 'both under capacity', 5, 5, false, false);
  p.line(10, 142, 630, 142, {w: 1.6, dash: '4 8'}); p.line(10, 282, 630, 282, {w: 1.6, dash: '4 8'});
}, 191);

console.log('diagrams written to', out);
