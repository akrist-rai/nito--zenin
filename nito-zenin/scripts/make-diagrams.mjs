// Generates the hand-drawn style diagrams in src/diagrams/*.svg.
// Run: node scripts/make-diagrams.mjs
// Every diagram is black marker on a transparent background. A displacement filter plus a little
// coordinate jitter gives the lines a hand-drawn wobble; text uses the bundled Patrick Hand font.
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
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
      add(`<text x="${x}" y="${y}" font-family="'Patrick Hand','Comic Sans MS',cursive" font-size="${o.size ?? 30}" fill="#111" text-anchor="${o.anchor ?? 'start'}" transform="rotate(${f(rot)} ${x} ${y})">${xmlEsc(str)}</text>`);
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

// XML text and attribute escaping (a label such as history/<source_updated>.json or "city:from|to" must not break the file)
function xmlEsc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

function svg(name, w, h, label, build, seed = 7) {
  const p = pen(seed);
  build(p);
  const id = 'rough-' + name;
  const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${xmlEsc(label)}">`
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
    const ox = i * 206 + 4, oy = 40; // 206 apart so the third B label ends inside 640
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
svg('who-sees-what', 640, 320, 'Your browser sends only the city and the selected stops to our own planner service, and asks OpenStreetMap only for the visible map tiles. There is no in-page driving route; directions open on OpenStreetMap in a new tab only if you click.', (p) => {
  p.rect(24, 112, 170, 92, {w: 3.6});
  p.text(109, 150, 'your', {size: 32, anchor: 'middle'}); p.text(109, 186, 'browser', {size: 32, anchor: 'middle'});
  p.rect(420, 14, 200, 64, {w: 3.2}); p.text(520, 54, 'OpenStreetMap tiles', {size: 24, anchor: 'middle'});
  p.rect(420, 126, 200, 64, {w: 3.2}); p.text(520, 166, 'our planner service', {size: 24, anchor: 'middle'});
  p.rect(420, 238, 200, 64, {w: 3.2, dash: '9 7'}); p.text(520, 268, 'OSM directions', {size: 24, anchor: 'middle'}); p.text(520, 292, 'in a new tab', {size: 20, anchor: 'middle'});
  p.arrow(198, 128, 414, 50, {w: 3.2}); p.text(250, 70, 'visible tiles only', {size: 22, rot: -18});
  p.arrow(198, 158, 414, 158, {w: 3.2}); p.text(300, 148, 'city + selected stops', {size: 20, anchor: 'middle'});
  p.arrow(198, 190, 414, 268, {w: 3, dash: '9 8'}); p.text(268, 262, 'only if you click', {size: 22, rot: 19});
  p.text(109, 238, 'routes and', {size: 22, anchor: 'middle'}); p.text(109, 262, 'exports stay here', {size: 22, anchor: 'middle'});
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
svg('collection-pipeline', 640, 330, 'Four boxes joined by arrows: the public bus-speed feed, which refreshes about every 10 minutes; a collector whose schedule asks for a visit about every 36 minutes (it fired 3 times in its first 10 hours); saved snapshots; and usable pairs, two snapshots 60 to 80 minutes apart. Below, a wide box: 72 pairs per city are needed before the adaptive forecasting models are allowed to run.', (p) => {
  const box = (x, lines) => { p.rect(x, 28, 140, 150, {w: 3.4}); lines.forEach((t, i) => p.text(x + 70, 64 + i * 28, t, {size: i ? 22 : 28, anchor: 'middle'})); };
  box(12, ['public feed', 'bus speeds,', 'new data about', 'every 10 min']);
  box(172, ['collector', 'asked: every', '~36 min; 3', 'fired in 10 h']);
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

// ---------------------------------------------------------------------------------------------------------------
// Technical diagrams. Every box is labelled with the real file, function, field or tensor shape it stands for.
// Numbered black discs (p.marker / mark) are walkthrough markers: each is a <g data-step="n">, and the page's
// :::walkthrough list must use exactly the same numbers (the build checks it).
const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '../content/data');
const json = (rel) => JSON.parse(readFileSync(resolve(DATA, rel), 'utf8'));
const MONO = "'Roboto Mono','DejaVu Sans Mono',monospace";
const xml = xmlEsc;
const code = (p, x, y, str, o = {}) => p.raw(`<text x="${x}" y="${y}" font-family="${MONO}" font-size="${o.size ?? 17}" fill="${o.fill ?? '#111'}" text-anchor="${o.anchor ?? 'start'}"${o.bold ? ' font-weight="700"' : ''}>${xml(str)}</text>`);
const hand = (p, x, y, str, o = {}) => p.text(x, y, xml(str), {rot: 0, ...o});
const mark = (p, x, y, n) => p.raw(`<g data-step="${n}"><circle cx="${x}" cy="${y}" r="15" fill="#111"/><text x="${x}" y="${y + 7}" font-family="'Patrick Hand','Comic Sans MS',cursive" font-size="22" fill="#fff" text-anchor="middle">${n}</text></g>`);
const box = (p, x, y, w, h, o = {}) => { white(p, x, y, w, h); p.rect(x, y, w, h, {w: o.w ?? 3, dash: o.dash}); };
const arr = (p, x1, y1, x2, y2, o = {}) => p.arrow(x1, y1, x2, y2, {w: o.w ?? 2.6, head: o.head ?? 11, dash: o.dash});

// T1. Program map: every package, its real entry points and the data flowing between them.
svg('program-map', 640, 930, 'Program map. Left column, data: the public bus-speed feed is fetched by india/observe.py collect(), archived by india/pipeline.py archive() into a per-city history of JSON snapshots, by a local watcher or a cloud collector. Right column, models and coordination: model/ holds STMamba and DirectedMLP trained by train.py on METR-LA; service/app.py serves POST /v1/forecast; controllers/ holds allocate(), assign_riders(), ShareCusum and replay(); nito-zenin/web/server.py serves the planner API from the snapshot and the allocator, behind the Koa server that serves the pages; experiments/ produce the numbers this guide pins. A dashed box at the bottom lists what is not built: live app feeds, a coordinator service and rider feedback.', (p) => {
  hand(p, 160, 28, 'data', {size: 26, anchor: 'middle'}); hand(p, 480, 28, 'models and coordination', {size: 26, anchor: 'middle'});
  box(p, 20, 48, 280, 82, {dash: '9 7'}); hand(p, 34, 78, 'public bus-speed feed', {size: 24}); code(p, 34, 104, 'speeds?profile=1&min_buses=3', {size: 15}); code(p, 34, 123, 'refreshes about every 10 min', {size: 15, fill: '#444'}); mark(p, 290, 58, 1);
  arr(p, 160, 132, 160, 168);
  box(p, 20, 172, 280, 128); code(p, 34, 198, 'india/', {bold: true, size: 19}); code(p, 34, 222, 'observe.collect(city)', {size: 15}); code(p, 34, 244, 'observe.observe() validates', {size: 15}); code(p, 34, 266, 'pipeline.archive(data, base)', {size: 15}); code(p, 34, 288, 'models.temporal_pairs()', {size: 15}); mark(p, 290, 182, 2);
  arr(p, 160, 302, 160, 338);
  box(p, 20, 342, 280, 100); code(p, 34, 368, 'archive  <city>/', {bold: true, size: 18}); code(p, 34, 392, 'history/<source_time>.json', {size: 15}); code(p, 34, 414, 'snapshot.json  summary.json', {size: 15}); code(p, 34, 434, 'one folder per city, 5 cities', {size: 15, fill: '#444'}); mark(p, 290, 352, 3);
  box(p, 20, 480, 280, 110, {dash: '3 6'}); hand(p, 34, 508, 'who runs the collection', {size: 22}); code(p, 34, 534, 'kaggle_resume_watch.py', {size: 15}); code(p, 34, 556, '--mode local  (laptop)', {size: 15}); code(p, 34, 578, 'cloud: cron ~36 min; 3 ran', {size: 15}); mark(p, 290, 490, 4);
  arr(p, 160, 478, 160, 446);
  box(p, 20, 630, 280, 120); code(p, 34, 656, 'experiments/', {bold: true, size: 19}); code(p, 34, 680, 'detector_compare.py', {size: 15}); code(p, 34, 702, 'herding_providers.py', {size: 15}); code(p, 34, 724, 'logit_sensitivity.py', {size: 15}); code(p, 34, 744, 'import controllers/, model/', {size: 14, fill: '#444'}); mark(p, 290, 640, 5);
  box(p, 340, 48, 280, 128); code(p, 354, 74, 'model/', {bold: true, size: 19}); code(p, 354, 98, 'st_mamba.STMamba', {size: 15}); code(p, 354, 120, 'directed_mlp.DirectedMLP', {size: 15}); code(p, 354, 142, 'train.py  (GPU, METR-LA)', {size: 15}); code(p, 354, 164, 'out: ONNX + manifest', {size: 15, fill: '#444'}); mark(p, 610, 58, 6);
  arr(p, 480, 178, 480, 210);
  box(p, 340, 214, 280, 100); code(p, 354, 240, 'service/', {bold: true, size: 19}); code(p, 354, 264, 'app.py  POST /v1/forecast', {size: 15}); code(p, 354, 286, 'runtime.py  router.py', {size: 15}); code(p, 354, 306, '30 requests/min, 2 at once', {size: 15, fill: '#444'}); mark(p, 610, 224, 7);
  box(p, 340, 352, 280, 150); code(p, 354, 378, 'controllers/', {bold: true, size: 19}); code(p, 354, 402, 'coordination.allocate()', {size: 15}); code(p, 354, 424, 'splitting.assign_riders()', {size: 15}); code(p, 354, 446, 'patterns.ShareCusum', {size: 15}); code(p, 354, 468, 'baselines.logit_counts()', {size: 15}); code(p, 354, 490, 'replay.replay(seed)', {size: 15}); mark(p, 610, 362, 8);
  arr(p, 480, 504, 480, 538);
  box(p, 340, 542, 280, 108); code(p, 354, 568, 'nito-zenin/web/server.py', {bold: true, size: 16}); code(p, 354, 592, 'POST /api/{city}/plan', {size: 15}); code(p, 354, 614, '/api/coordination/*', {size: 15}); code(p, 354, 636, 'behind Koa (pages)', {size: 15, fill: '#444'}); mark(p, 610, 552, 9);
  p.line(302, 400, 320, 400, {w: 2.6}); p.line(320, 400, 320, 596, {w: 2.6}); arr(p, 320, 596, 338, 596);
  box(p, 340, 690, 280, 76); code(p, 354, 716, 'nito-zenin/ guide', {bold: true, size: 18}); code(p, 354, 740, 'content/*.md -> static HTML', {size: 15}); code(p, 354, 760, 'numbers pinned to sources', {size: 15, fill: '#444'}); mark(p, 610, 700, 10);
  arr(p, 302, 700, 338, 724);
  box(p, 20, 800, 600, 108, {dash: '10 8', w: 2.6}); hand(p, 36, 832, 'not built', {size: 26}); hand(p, 36, 864, 'live feeds from ride or map apps (examples only, none connected),', {size: 21}); hand(p, 36, 892, 'a coordinator service, advice sent to riders, rider feedback', {size: 21}); mark(p, 610, 810, 11);
}, 301);

// T2. Request lifecycle: the planner's plan request, as a sequence diagram. Solid: built. Dashed: proposed.
svg('request-lifecycle', 640, 860, 'Sequence diagram with five lifelines: a rider app (not built), the planner page (planner-api.ts), server.py plan(), india/corridors.py compare() and controllers/coordination.py allocate(). The planner posts origin, destination, period and stamp; plan() loads snapshot.json and answers 409 if the stamp is stale; compare() runs three Dijkstra searches for fastest, shortest and lowest fuel; corridor_split() calls allocate() for 36 hypothetical trips at capacity 24; the JSON answer returns paths and the coordination split. Dashed messages are proposed only: a rider app would send choice counts to a detector, ShareCusum, whose alarm would add caution seconds to a link in the next allocation.', (p) => {
  const L = [['rider app', 'not built', 64, true], ['planner-api', 'planner page', 186, false], ['server.py', 'plan()', 316, false], ['corridors.py', 'compare()', 446, false], ['coordination', 'allocate()', 570, false]];
  for (const [a, b, x, dashed] of L) {
    box(p, x - 58, 20, 116, 62, {dash: dashed ? '8 6' : undefined, w: 2.8});
    code(p, x, 46, a, {anchor: 'middle', size: 15, bold: true}); code(p, x, 70, b, {anchor: 'middle', size: 15});
    p.line(x, 86, x, 840, {w: 1.6, dash: '5 7'});
  }
  const msg = (y, x1, x2, n, label, o = {}) => {
    arr(p, x1, y, x2, y, {w: 2.6, dash: o.dash});
    const mx = (x1 + x2) / 2;
    code(p, o.lx ?? mx, y - 10, label, {anchor: o.anchor ?? 'middle', size: 15});
    mark(p, o.mx ?? x1 + (x2 > x1 ? -22 : 22), y, n);
  };
  msg(130, 186, 316, 1, 'POST /api/{city}/plan');
  code(p, 251, 152, '{origin, destination, stamp}', {anchor: 'middle', size: 14, fill: '#444'});
  p.rect(304, 176, 24, 74, {w: 2.4}); msg(200, 316, 376, 2, 'snapshot(city)', {lx: 336, anchor: 'start', mx: 292});
  code(p, 336, 226, '409 if stamp is stale', {size: 14, fill: '#444'}); code(p, 336, 244, '422 if no path', {size: 14, fill: '#444'});
  msg(300, 316, 446, 3, 'compare(rows, a, b)');
  code(p, 452, 326, '3 x Dijkstra:', {size: 14}); code(p, 452, 344, 'time, metres, fuel', {size: 14});
  msg(380, 446, 316, 4, '{time, shortest, fuel}', {mx: 470});
  msg(450, 316, 570, 5, 'corridor_split(paths)');
  code(p, 443, 476, '36 extra trips, capacity 24', {anchor: 'middle', size: 14, fill: '#444'});
  msg(520, 570, 316, 6, '{counts, overflow_trips}', {mx: 594});
  msg(590, 316, 186, 7, 'paths + coordination', {mx: 340});
  code(p, 251, 612, 'scope: "bus corridor scenario"', {anchor: 'middle', size: 13, fill: '#444'});
  hand(p, 320, 676, 'proposed, not built:', {size: 22, anchor: 'middle'});
  msg(720, 64, 570, 8, 'choice counts per window -> ShareCusum.observe(c, n)', {dash: '9 7'});
  msg(800, 570, 64, 9, 'alarm -> caution_s on the avoided link, next batch', {dash: '9 7', mx: 594});
}, 302);

// T3. The allocator, step by step, on the two-route toy of experiments/herding_providers.py (real numbers).
const WX = json('technical/worked-examples.json');
svg('allocator-steps', 640, 1010, `The allocator on a two-route toy, step by step, with the numbers the code produces. Step 1: two parallel links, fast (600 s, capacity 30) and slow (780 s, capacity 70), and a batch of 100 trips. Step 2: Link.time grows with the square of load over capacity. Step 3: Link.marginal prices one more trip, 600.2 s on the empty fast link and 1209.2 s once it holds 29 trips. Step 4: allocate() gives each trip to the route with the lowest overflow then marginal cost, ending at 33 fast and 67 slow. Steps 5 to 7 are the splitting helpers: shares 0.33 and 0.67, a floor of 0.02 gives 0.3368, damping halfway from 0.5 gives 0.4184, and assign_riders with seed 7 sends 4 of 10 riders fast.`, (p) => {
  const L = WX.link, A = WX.allocate, S = WX.split;
  // 1: network
  hand(p, 20, 34, 'two routes, one batch of 100 trips', {size: 24}); mark(p, 610, 26, 1);
  dot(p, 60, 120, 16); hand(p, 60, 127, 'A', {size: 22, anchor: 'middle'}); dot(p, 580, 120, 16); hand(p, 580, 127, 'B', {size: 22, anchor: 'middle'});
  p.curve([[76, 112], [200, 60], [440, 60], [564, 112]], {w: 4.5}); p.curve([[76, 128], [200, 180], [440, 180], [564, 128]], {w: 3});
  code(p, 320, 56, `fast: ${L.fast.seconds} s, capacity ${L.fast.capacity}`, {anchor: 'middle'}); code(p, 320, 206, `slow: ${L.slow.seconds} s, capacity ${L.slow.capacity}`, {anchor: 'middle'});
  // 2: time
  box(p, 20, 236, 600, 70); code(p, 36, 264, 'Link.time(added)', {bold: true}); code(p, 36, 290, 'seconds * (1 + 0.35 * (load / capacity)**2)'); mark(p, 610, 246, 2);
  code(p, 600, 264, `fast full (30): ${L.fast_time_at_30} s`, {anchor: 'end', size: 15, fill: '#444'});
  arr(p, 320, 308, 320, 336);
  // 3: marginal
  box(p, 20, 340, 600, 96); code(p, 36, 368, 'Link.marginal(added)', {bold: true}); code(p, 36, 392, '(trips+1)*time(added+1) - trips*time(added)'); mark(p, 610, 350, 3);
  code(p, 36, 420, `fast: ${L.fast_marginal_at_0} s at 0, ${L.fast_marginal_at_29} s at 29   slow: ${L.slow_marginal_at_0} s at 0`, {size: 15});
  arr(p, 320, 438, 320, 466);
  // 4: greedy
  box(p, 20, 470, 600, 120, {w: 4}); code(p, 36, 498, 'allocate(links, [batch], detour=0.20)', {bold: true}); mark(p, 610, 480, 4);
  code(p, 36, 522, 'for each trip: keep routes within 20% of best ETA,'); code(p, 36, 544, 'pick min (overflow, marginal, eta)');
  const bw = 520;
  p.rect(36, 560, bw * A.counts.fast / 100, 20, {w: 2.4}); p.hatch(36, 560, bw * A.counts.fast / 100, 20, 7); p.rect(36 + bw * A.counts.fast / 100, 560, bw * A.counts.slow / 100, 20, {w: 2.4});
  white(p, 36 + bw * A.counts.fast / 200 - 34, 563, 68, 16); code(p, 36 + bw * A.counts.fast / 200, 576, `fast ${A.counts.fast}`, {anchor: 'middle', size: 14, bold: true}); code(p, 36 + bw * (A.counts.fast + A.counts.slow / 2) / 100, 576, `slow ${A.counts.slow}`, {anchor: 'middle', size: 14, bold: true});
  arr(p, 320, 592, 320, 620);
  hand(p, 20, 646, 'splitting helpers (used in the provider experiment)', {size: 22});
  // 5,6,7
  const step = (y, n, fn, line) => { box(p, 20, y, 600, 74); code(p, 36, y + 28, fn, {bold: true}); code(p, 36, y + 54, line); mark(p, 610, y + 10, n); };
  step(664, 5, 'shares_from_counts(counts)', `fast ${S.shares.fast}  slow ${S.shares.slow}`);
  arr(p, 320, 740, 320, 762);
  step(766, 6, `floor_shares(s, eps=${S.eps}) -> damp(prev, s, lam=${S.lam})`, `floor: ${S.floored.fast} / ${S.floored.slow}   damped from 0.5: ${S.damped.fast} / ${S.damped.slow}`);
  arr(p, 320, 842, 320, 864);
  box(p, 20, 868, 600, 120); code(p, 36, 896, `assign_riders(shares, riders, seed=${S.seed})`, {bold: true}); mark(p, 610, 878, 7);
  Object.entries(S.riders).forEach(([r, route], i) => {
    const x = 40 + i * 58;
    p.rect(x, 912, 48, 34, {w: 2.2}); if (route === 'fast') p.hatch(x, 912, 48, 34, 7);
    code(p, x + 24, 934, r, {anchor: 'middle', size: 13}); code(p, x + 24, 966, route, {anchor: 'middle', size: 13});
  });
  code(p, 600, 984, `${S.fast_riders} of 10 fast (hatched)`, {anchor: 'end', size: 14, fill: '#444'});
}, 303);

// T4. The CUSUM detector on a real simulated trace (content/data/technical/cusum-trace.json).
const TR = json('technical/cusum-trace.json');
svg('detector-cusum', 640, 700, `The binomial CUSUM detector on one simulated trial. Top: the share of 20 riders choosing route B in each 30-second window, near 0.40 for 40 windows and near 0.24 after. The first 20 windows only learn the reference share p0 = ${TR.rows[19].reference}. Bottom: the score S_t, which adds each window's log-likelihood ratio and is floored at zero, stays near zero, then climbs after window 40 and crosses the threshold of 8 at window ${TR.first_alarm}; the alarm latches until the score falls back to zero.`, (p) => {
  const rows = TR.rows.filter((r) => r.t <= 50);
  const X = (t) => 60 + (t - 1) * 11.4, Ys = (v) => 260 - v * 300, Yc = (v) => 620 - Math.min(v, 20) * 13;
  hand(p, 20, 34, 'share of riders on route B, 20 per window', {size: 22});
  p.line(56, 262, 620, 262, {w: 2.4}); p.line(56, 262, 56, 50, {w: 2.4});
  for (const v of [0, 0.2, 0.4, 0.6]) code(p, 48, Ys(v) + 5, String(v), {anchor: 'end', size: 14});
  rows.forEach((r) => { p.raw(`<circle cx="${f(X(r.t))}" cy="${f(Ys(r.share))}" r="4" fill="#111"/>`); });
  p.line(X(1), Ys(0.4), X(40), Ys(0.4), {w: 2, dash: '8 6'}); p.line(X(41), Ys(0.24), X(50), Ys(0.24), {w: 2, dash: '8 6'});
  code(p, X(2), 252, 'dashed: true share 0.40, then 0.24', {size: 14, fill: '#444'});
  p.rect(X(1) - 6, 48, X(20) - X(1) + 12, 18, {w: 1.6, dash: '4 5'}); code(p, X(10.5), 62, `warm-up: p0 = ${TR.rows[19].reference}`, {anchor: 'middle', size: 14}); mark(p, X(22) + 4, 58, 1);
  p.line(X(40.5), 70, X(40.5), 640, {w: 1.8, dash: '3 6'}); code(p, X(40.5) - 6, 296, 'drop', {anchor: 'end', size: 14});
  mark(p, X(44), 150, 2);
  // bottom panel
  hand(p, 20, 330, 'score', {size: 22}); code(p, 84, 330, 'S[t] = max(0, S[t-1] + evidence[t])', {size: 16}); mark(p, 610, 322, 3);
  p.line(56, 622, 620, 622, {w: 2.4}); p.line(56, 622, 56, 350, {w: 2.4});
  for (const v of [0, 8, 16]) code(p, 48, Yc(v) + 5, String(v), {anchor: 'end', size: 14});
  p.line(56, Yc(8), 620, Yc(8), {w: 2.2, dash: '10 6'}); code(p, 64, Yc(8) - 8, 'threshold h = 8 nats', {size: 15}); mark(p, 300, Yc(8) - 14, 4);
  p.poly(rows.map((r) => [X(r.t), Yc(r.score)]), {w: 3.6});
  const a = rows.find((r) => r.t === TR.first_alarm);
  dot(p, X(a.t), Yc(a.score), 8); code(p, X(40) - 10, Yc(8) - 50, `alarm at t = ${a.t}`, {size: 15, bold: true, anchor: 'end'}); mark(p, X(a.t) - 28, Yc(a.score) - 4, 5);
  code(p, 70, 372, 'axis clipped at 20; the score keeps rising', {size: 14, fill: '#444'});
  for (const t of [1, 10, 20, 30, 40, 50]) code(p, X(t), 644, String(t), {anchor: 'middle', size: 14});
  code(p, 340, 680, 'window t (30 s each)', {anchor: 'middle', size: 15});
}, 304);

// T5. ST-Mamba internals with the real tensor shapes (content/data/technical/model-facts.json).
const MF = json('technical/model-facts.json');
svg('st-mamba', 640, 1012, `ST-Mamba internals with tensor shapes from the code at train.py defaults. Input x is batch by 12 time steps by 207 sensors by 5 features (z-speed, observed mask, sine and cosine of time of day, day of week). A linear layer lifts 5 features to 32 and adds a learned node embedding. A graph prior mixes the road adjacency 0.7 with a state-conditioned adaptive graph 0.3. Two blocks each run graph attention over the 207 nodes with 4 heads, then a Mamba selective state-space scan over the 12 time steps for each node. The last step is normalised and a linear head outputs a mean and a log-scale for 12 horizons of 5 minutes, added to the last observed speed; the risk variant adds a 12-horizon slow-speed head. ${MF.stmamba_params.toLocaleString('en')} parameters.`, (p) => {
  const c = MF.config;
  const layer = (y, h, title, lines, n, o = {}) => { box(p, 60, y, 520, h, {w: o.w ?? 3, dash: o.dash}); code(p, 76, y + 28, title, {bold: true, size: 18}); lines.forEach((l, i) => code(p, 76, y + 52 + i * 21, l, {size: 15})); mark(p, 570, y + 10, n); };
  const shape = (y, t) => { arr(p, 320, y, 320, y + 34); code(p, 334, y + 23, t, {size: 15, fill: '#444'}); };
  layer(20, 92, `x  [B, ${c.history}, ${c.nodes}, ${c.features}]`, ['features: z-speed, observed mask,', 'sin(tod), cos(tod), day-of-week/6'], 1);
  shape(114, `[B, 12, 207, 5]`);
  layer(152, 92, `inp = Linear(${c.features} -> ${c.d_model})  + node_emb`, [`node_emb: [${c.nodes}, ${c.d_model}] (${MF.node_emb.toLocaleString('en')} params)`, 'h: [B, 12, 207, 32]'], 2);
  shape(246, '[B, 12, 207, 32]');
  layer(284, 92, 'graph_bias(h)  -> [B, 207, 207]', ['A = 0.7 * A_static + 0.3 * softmax(q . node_emb^T)', 'bias = graph_scale * log(A + 1e-4)'], 3);
  shape(378, '[B, 12, 207, 32] + bias');
  box(p, 40, 416, 560, 300, {w: 2.4, dash: '6 6'}); code(p, 56, 440, `x ${c.layers}  STBlock`, {bold: true, size: 17});
  layer(452, 104, `GraphAttention(d=${c.d_model}, heads=${c.heads})`, ['over the 207 nodes, at every time step', 'softmax(q k^T / sqrt(8) + bias) v', 'residual: x + drop(gat(norm(x)))'], 4);
  arr(p, 320, 558, 320, 584);
  layer(588, 116, `MambaBlock(d_state=${c.d_state}, d_conv=${c.d_conv})`, ['over the 12 steps, for each node: [B*207, 12, 32]', 'h_t = exp(dt*A) h_t-1 + dt * B_t x_t', 'y_t = C_t . h_t + D x_t   (causal scan)'], 5);
  shape(718, 'last step h[:, -1]: [B, 207, 32]');
  layer(756, 92, `norm -> head = Linear(${c.d_model} -> 2 x ${c.horizons})`, ['mean = out[:12] + last observed z-speed', 'log-scale = out[12:].clamp(-4, 3)'], 6);
  shape(850, `mean, log-scale: [B, ${c.horizons}, ${c.nodes}]`);
  layer(888, 104, 'outputs: 12 horizons x 5 min', ['+15 min = step 3, +30 = step 6, +60 = step 12', `stmamba_risk: risk_head Linear(32->12), P(speed<35)`, `${MF.stmamba_params.toLocaleString('en')} params (risk variant ${MF.stmamba_risk_params.toLocaleString('en')})`], 7, {w: 4});
}, 305);

// T6. Data pipeline: feed -> collector -> snapshot -> 60-80 minute pairs -> gate tiers -> 72 pairs -> training.
const DS = json('data-status.json');
const pairs = DS.cities.map((x) => x.usable_pairs), tiers = DS.cities.map((x) => x.tier);
svg('data-pipeline', 640, 1030, `The data pipeline. 1: the public feed's speeds for up to 5,000 links per city. 2: a collector, the laptop watcher or the cloud job, calls collect(). 3: observe() rejects stale, duplicate and low-support rows (fewer than 3 buses, speed outside 0 to 130). 4: archive() keeps a snapshot only if its source time is newer than the last one, as history/<source_updated>.json. 5: temporal_pairs() pairs each snapshot with the first one 60 to 80 minutes later. 6: gate.tier() grades coverage from tier 0 to 3 by windows, day-parts, days and weekday plus weekend. 7: 72 pairs per city unlock the adaptive models, trained in a private CPU notebook. Today: ${Math.min(...pairs)} to ${Math.max(...pairs)} pairs per city, tiers ${Math.min(...tiers)} to ${Math.max(...tiers)}, no night pairs.`, (p) => {
  const st = (y, h, n, title, lines, o = {}) => { box(p, 30, y, 580, h, {dash: o.dash, w: o.w}); code(p, 46, y + 28, title, {bold: true, size: 18}); lines.forEach((l, i) => code(p, 46, y + 52 + i * 21, l, {size: 15})); mark(p, 600, y + 10, n); };
  const down = (y) => arr(p, 320, y, 320, y + 26);
  st(14, 92, 1, 'public feed  /traffic/v1/<city>/speeds', ['profile=1  min_buses=3  limit=5000', 'window 60 min, 7-day typical profile'], {dash: '9 7'});
  down(108);
  st(138, 92, 2, 'collector: collect(city, layer)', ['laptop: kaggle_resume_watch.py --mode local', 'cloud: cron asks every ~36 min; fired 3x in 10 h']);
  down(232);
  st(262, 114, 3, 'observe(): one snapshot, schema 1', ['reject: stale (> 1800 s), duplicate key,', 'fewer than 3 buses, speed not in (0, 130]', 'keep: rows[] + raw_sha256 + rejected counts']);
  down(378);
  st(408, 92, 4, 'archive(): history/<source_updated>.json', ['stored only if newer than the last snapshot', 'never overwritten; snapshot.json = latest']);
  down(502);
  st(532, 114, 5, 'temporal_pairs(history)', ['pair = (old, first new with 3600 <= dt <= 4800 s)', 'new must also start 60 min after old was collected', 'never across a gap: next pair starts after target']);
  down(648);
  box(p, 30, 678, 580, 196); code(p, 46, 706, 'gate.tier(pairs): coverage grade', {bold: true, size: 18}); mark(p, 600, 688, 6);
  const tier = (y, t, text) => { p.rect(46, y, 66, 34, {w: 2.4}); code(p, 79, y + 23, t, {anchor: 'middle', bold: true, size: 16}); code(p, 126, y + 23, text, {size: 15}); };
  tier(720, 'T1', '>= 10 windows, 4 day-parts, weekday + weekend');
  tier(764, 'T2', 'T1 and >= 24 windows over >= 3 days');
  tier(808, 'T3', 'T2 and >= 48 windows in all 5 day-parts');
  code(p, 46, 864, `now: pairs ${pairs.join('/')}, tiers ${tiers.join('/')}, no night pairs`, {size: 14, bold: true});
  down(876);
  st(906, 104, 7, `${DS.required_pairs} pairs per city -> adaptive models`, ['india/models.py future(): ridge, trees, MLP, spatial Mamba', 'trained per city in a private CPU notebook', 'until then: typical-hour profile only'], {w: 4});
}, 306);

// T7. How a request becomes a route split: the decision tree inside plan() and allocate().
svg('assignment-tree', 640, 820, 'Decision tree for one plan request. Is the stamp stale? Answer 409. Is there a connected path in this period? If not, 422. Otherwise compare() returns fastest, shortest and lowest-fuel paths; identical link lists are merged. For each of 36 hypothetical trips, allocate() keeps the routes whose ETA is within 20 percent of the best, prefers a route with no overflow, then the lowest marginal cost, ties broken by route name. The counts and overflow are returned. Per-rider sampling with a floor and damping is proposed for live use, not wired into plan().', (p) => {
  const q = (x, y, w, t1, t2) => { white(p, x - w / 2, y - 34, w, 68); p.poly([[x, y - 36], [x + w / 2, y], [x, y + 36], [x - w / 2, y], [x, y - 36]], {w: 2.8}); code(p, x, y - 4, t1, {anchor: 'middle', size: 15, bold: true}); code(p, x, y + 16, t2, {anchor: 'middle', size: 14}); };
  const leaf = (x, y, w, t, o = {}) => { box(p, x, y, w, 44, {dash: o.dash, w: 2.6}); code(p, x + w / 2, y + 28, t, {anchor: 'middle', size: 15}); };
  box(p, 190, 14, 260, 50); code(p, 320, 45, 'POST /api/{city}/plan', {anchor: 'middle', bold: true});
  arr(p, 320, 66, 320, 92);
  q(320, 132, 320, 'stamp stale?', 'new snapshot since load'); arr(p, 482, 132, 500, 132); leaf(502, 110, 120, '409 reload'); hand(p, 488, 122, 'yes', {size: 16});
  arr(p, 320, 170, 320, 204); hand(p, 330, 194, 'no', {size: 18});
  q(320, 244, 320, 'path a -> b?', 'in this period');
  arr(p, 158, 244, 136, 244); leaf(10, 222, 122, '422 no path', {}); hand(p, 146, 234, 'no', {size: 18});
  arr(p, 320, 282, 320, 316); hand(p, 330, 306, 'yes', {size: 18});
  box(p, 130, 320, 380, 74); code(p, 320, 348, 'compare(): 3 x Dijkstra', {anchor: 'middle', bold: true}); code(p, 320, 374, 'time, metres, fuel (Petrol scenario)', {anchor: 'middle', size: 15});
  arr(p, 320, 396, 320, 422);
  box(p, 130, 426, 380, 60); code(p, 320, 462, 'drop paths with identical links', {anchor: 'middle', size: 16});
  arr(p, 320, 488, 320, 514);
  box(p, 60, 518, 520, 172, {w: 4}); code(p, 320, 544, 'allocate(): for each of 36 trips', {anchor: 'middle', bold: true});
  code(p, 80, 572, '1. keep routes with eta <= 1.2 x best eta', {size: 15});
  code(p, 80, 598, '2. prefer no overflow (spare capacity >= 1)', {size: 15});
  code(p, 80, 624, '3. then lowest marginal(added) + caution_s', {size: 15});
  code(p, 80, 650, '4. ties: route name order', {size: 15});
  code(p, 80, 676, 'update loads; count overflow trips', {size: 15, fill: '#444'});
  arr(p, 320, 692, 320, 718);
  leaf(150, 722, 340, '{counts, overflow_trips, minutes}');
  leaf(150, 774, 340, 'proposed: per-rider draw + floor', {dash: '8 6'});
}, 307);

// T8. The model-selection experiment: the ladder rungs and the protocol every rung must pass.
svg('ladder-design', 640, 760, 'The model-selection ladder and its protocol. Rungs from the bottom: L0 persistence and weekly average, L1 ridge and HistGB on lags, L2 the directed MLP with a risk head, L3 ST-Mamba, L4 an equal average of experts, L5 a learned stack, and at the top the oracle bound that no real selector can beat. A rung is adopted only if its 95 percent day-block interval against the rung below excludes zero. Protocol: a chronological 70/10/20 split, the 3,404 validation windows over 13 days, 2,000 day-block bootstrap resamples, cross-fitting in 4 day blocks, and the test block sealed.', (p) => {
  const rung = (y, name, what, o = {}) => { box(p, 40, y, 360, 62, {dash: o.dash, w: o.w ?? 3}); code(p, 56, y + 26, name, {bold: true, size: 17}); code(p, 56, y + 50, what, {size: 14}); };
  p.line(24, 40, 24, 584, {w: 3.4}); p.line(416, 40, 416, 584, {w: 3.4});
  rung(30, 'oracle bound', 'best model per window, hindsight', {dash: '9 7'});
  rung(110, 'L5 stack (V5)', '2.805 mph; = fixed 80/20 blend');
  rung(190, 'L4 equal average (V4)', '2.827 mph; not better than L3');
  rung(270, 'L3 ST-Mamba', '2.816 mph, all 12 horizons', {w: 4.5});
  rung(350, 'L2 directed MLP + risk head', '2.952 mph; best alarm calibration');
  rung(430, 'L1 ridge, HistGB-L1 on lags', 'cheap; HistGB near MLP at 60 min');
  rung(510, 'L0 persistence, weekly average', '3.84 / 4.37 mph');
  mark(p, 390, 290, 1); mark(p, 390, 210, 2); mark(p, 390, 50, 3);
  hand(p, 440, 60, 'protocol', {size: 26}); mark(p, 610, 52, 4);
  const pr = ['70/10/20 by time', '3,404 val windows', '13 days', 'day-block bootstrap', '2,000 resamples', '4 day folds + purge', 'test block sealed'];
  pr.forEach((t, i) => code(p, 440, 100 + i * 30, t, {size: 15}));
  box(p, 430, 330, 196, 160, {w: 2.6}); hand(p, 528, 366, 'adopt a rung only if', {size: 18, anchor: 'middle'}); hand(p, 528, 394, 'its 95% interval vs', {size: 18, anchor: 'middle'}); hand(p, 528, 422, 'the rung below', {size: 18, anchor: 'middle'}); hand(p, 528, 450, 'excludes zero', {size: 18, anchor: 'middle'}); mark(p, 600, 330, 5);
  hand(p, 40, 610, 'METR-LA, 207 sensors; MAE over all 12 horizons', {size: 21});
  hand(p, 40, 644, 'numbers: research notes 14 and 23', {size: 21});
  hand(p, 40, 700, 'up the ladder = more complex; keep only what pays', {size: 21});
}, 308);

// T9. Two collectors, one archive rule, and the failures each one actually hit.
svg('collectors', 640, 560, 'Two collectors feed the same archive rule. Left, the laptop: scripts/kaggle_resume_watch.py in local mode under systemd-inhibit, 168 cycles of 4,200 seconds; it stops when the lid closes or the laptop suspends, and a DNS outage stopped it from about 09:55 to 14:35 IST; it was restarted at 00:18 IST on 22 December. Right, the cloud job: its cron asks for a run about every 36 minutes, all five cities per run, idempotent through a latest.txt per city; GitHub fired only 3 scheduled runs in the first 10 hours (16:41, 17:20, 18:56 IST on 21 December; gaps of 39 and 96 minutes), and its 22 frames were merged into the local archive at 19:20 IST; the raw cloud data stay private. Both store a snapshot only when its source time is newer.', (p) => {
  box(p, 20, 20, 290, 290); hand(p, 34, 52, 'laptop collector', {size: 26});
  code(p, 34, 84, 'kaggle_resume_watch.py', {size: 15, bold: true}); code(p, 34, 106, '--mode local', {size: 15}); code(p, 34, 128, 'systemd-inhibit sleep:idle', {size: 15}); code(p, 34, 150, '168 cycles x 4,200 s', {size: 15}); mark(p, 300, 30, 1);
  hand(p, 34, 196, 'failures we hit:', {size: 22}); hand(p, 34, 222, '- lid closed: suspends', {size: 20}); hand(p, 34, 246, '- nights: laptop off', {size: 20}); hand(p, 34, 270, '- DNS outage 09:55-14:35', {size: 20}); hand(p, 34, 294, '- restarted 22 Dec 00:18', {size: 20}); mark(p, 300, 200, 2);
  box(p, 330, 20, 290, 290, {dash: '9 7'}); hand(p, 344, 52, 'cloud collector', {size: 26});
  code(p, 344, 84, 'cron asks every ~36 min', {size: 15, bold: true}); code(p, 344, 106, '5 cities per run, ~35-50 s', {size: 15}); code(p, 344, 128, 'latest.txt per city', {size: 15}); code(p, 344, 150, 'retry x3 per city', {size: 15}); mark(p, 610, 30, 3);
  hand(p, 344, 196, 'failures we hit:', {size: 22}); hand(p, 344, 226, '- fired 3 runs in first 10 h', {size: 20}); hand(p, 344, 254, '  (cron asks ~40 a day)', {size: 20}); hand(p, 344, 282, '- raw data kept private', {size: 18}); mark(p, 610, 200, 4);
  arr(p, 165, 314, 260, 372); arr(p, 475, 314, 380, 372, {dash: '8 6'});
  box(p, 120, 376, 400, 96, {w: 4}); code(p, 320, 406, 'archive(data, base)', {anchor: 'middle', bold: true}); code(p, 320, 432, 'store only if source_updated is newer', {anchor: 'middle', size: 15}); code(p, 320, 456, 'so two collectors never duplicate', {anchor: 'middle', size: 15}); mark(p, 530, 386, 5);
  hand(p, 320, 520, 'both collectors in one archive since the 19:20 merge', {size: 21, anchor: 'middle'});
}, 309);

// T10. The snapshot record: the fields observe() writes and the compact frame the history keeps.
svg('snapshot-schema', 640, 722, 'The snapshot record. A snapshot has schema 1, city, source_updated (the feed time), ist, collected, url, window_minutes 60, raw_sha256, rejected counts, possibly_capped, map and police layer hashes, and rows. Each row has id "city:from|to", origin, destination, length_m, speed, buses, free, typical, a 24-hour profile, the line geometry, signal and bump matches, and derived seconds, delay_s, tti, congestion, loss_vs_typical and pattern; after analysis also next_hour_kmh, event_probability and expert. The history keeps a compact frame per snapshot: city, source_updated, collected, rows as id to six numbers, and the issued forecasts.', (p) => {
  const card = (x, y, w, title, fields, n, o = {}) => {
    const h = 46 + fields.length * 22;
    box(p, x, y, w, h, {w: o.w ?? 3}); code(p, x + 14, y + 28, title, {bold: true, size: 17});
    fields.forEach(([k, v], i) => { code(p, x + 14, y + 52 + i * 22, k, {size: 14.5, bold: true}); code(p, x + 14 + (o.kw ?? 150), y + 52 + i * 22, v, {size: 14, fill: '#444'}); });
    mark(p, x + w - 10, y + 10, n);
    return y + h;
  };
  const b1 = card(20, 14, 600, 'snapshot.json  (observe(), schema 1)', [['schema', '1'], ['city', '"bengaluru" ...'], ['source_updated', 'feed time, unix s'], ['ist / collected', 'IST string / unix s'], ['window_minutes', '60'], ['raw_sha256', 'hash of the raw feed'], ['rejected', '{"invalid or low support": n}'], ['possibly_capped', 'count >= 5000'], ['map_sha256', 'OSM layer hash or null'], ['rows', '[row, ...]']], 1, {kw: 170});
  arr(p, 320, b1 + 4, 320, b1 + 30);
  const b2 = card(20, b1 + 34, 600, 'row  (measure() + metrics())', [['id', '"<city>:<from>|<to>"'], ['length_m / speed / buses', 'metres / km/h / >= 3'], ['free / typical / profile', 'km/h / km/h / [24]'], ['line / signal / bump', 'geometry / matched nodes'], ['seconds / delay_s / tti', 'derived from speed'], ['congestion / pattern', '0-100 / "unusually slow" ...'], ['next_hour_kmh', 'forecast, added by analyze()'], ['event_probability / expert', 'P(slow) / model used']], 2, {kw: 270});
  arr(p, 320, b2 + 4, 320, b2 + 30);
  card(20, b2 + 34, 600, 'history/<source_updated>.json  (compact())', [['rows', '{id: [speed, length_m, free,'], ['', '      typical, buses, next-hour typical]}'], ['issued', '{id: [kmh, probability]}'], ['policy / realised', 'model chosen / scored later']], 3, {kw: 170});
}, 310);

// T11. Serving: what runs where, and what reaches the network.
svg('serving', 640, 650, 'Serving. Koa on Bun, from nito-zenin/server, serves the guide, the planner and the Route lab as static pages built by SvelteKit, adds the security headers, and proxies /api to the Python planner server, nito-zenin/web/server.py, on the same machine. That server answers the same-origin API: cities, network, plan, collect (local and opt-in only), base map image, and the coordination allocate and replay endpoints. The browser fetches map tiles from OpenStreetMap. The forecast service, service/app.py, is a separate FastAPI app with POST /v1/forecast. No rider identifier is stored anywhere. GitHub Pages serves only the static guide: the planner and the lab need a Python host, so on Pages the lab falls back to an in-browser replay.', (p) => {
  box(p, 20, 20, 250, 110); hand(p, 36, 54, 'browser', {size: 26}); code(p, 36, 84, 'guide, planner, lab:', {size: 15}); code(p, 36, 106, 'Svelte pages', {size: 15}); mark(p, 260, 30, 1);
  box(p, 360, 20, 260, 110, {dash: '9 7'}); hand(p, 376, 54, 'map services', {size: 24}); code(p, 376, 84, 'OpenStreetMap tiles', {size: 15}); code(p, 376, 106, 'directions: new tab', {size: 15}); arr(p, 272, 75, 356, 75);
  arr(p, 145, 132, 145, 170);
  box(p, 20, 174, 600, 80, {w: 4}); code(p, 36, 204, 'Koa on Bun  nito-zenin/server', {bold: true, size: 17}); code(p, 36, 230, 'static pages, security headers, proxy /api', {size: 15}); mark(p, 610, 184, 2);
  arr(p, 145, 256, 145, 290);
  box(p, 20, 294, 600, 196, {w: 4}); code(p, 36, 322, 'nito-zenin/web/server.py  create_app()', {bold: true, size: 17}); mark(p, 610, 304, 3);
  const eps = ['GET  /api/cities', 'GET  /api/{city}/network', 'POST /api/{city}/plan', 'POST /api/{city}/collect  (local, header)', 'GET  /api/{city}/base', 'POST /api/coordination/allocate', 'GET  /api/coordination/replay'];
  eps.forEach((e, i) => code(p, 36 + (i > 3 ? 300 : 0), 350 + (i > 3 ? (i - 4) : i) * 26, e, {size: 14}));
  code(p, 36, 474, 'GZip; no rider ids; no trip storage', {size: 14, fill: '#444'});
  box(p, 20, 520, 290, 120); code(p, 36, 548, 'service/app.py', {bold: true, size: 17}); code(p, 36, 572, 'POST /v1/forecast', {size: 15}); code(p, 36, 594, 'GET /v1/models, /healthz', {size: 15}); code(p, 36, 616, 'ONNX runtime, 30/min', {size: 15}); mark(p, 300, 530, 4);
  box(p, 330, 520, 290, 120, {dash: '9 7'}); code(p, 346, 548, 'GitHub Pages', {bold: true, size: 17}); code(p, 346, 572, 'the static guide only', {size: 15}); code(p, 346, 594, 'no Python, no /api: the lab', {size: 15}); code(p, 346, 616, 'runs its in-browser replay', {size: 15}); mark(p, 610, 530, 5);
}, 311);


console.log('diagrams written to', out);
