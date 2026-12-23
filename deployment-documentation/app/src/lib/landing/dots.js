// One set of dots for the whole landing page. Every scene is a list of places for them to go,
// so scrolling makes the same trips spell a word, stack into a chart, drive a junction and draw a city.
import { model, unchanged } from './forecast.js';
import { ease } from '#lib/streets.js';

const RED = '#E5362B', BLUE = '#0B4FD9', YELLOW = '#DDEB3A', INK = '#141414', WHITE = '#FDFDFB', SKY = '#8FB4FF', GREY = '#A8A392';

/** Points of a word, sampled on a grid and shuffled the same way every time, so trips cross on the way. */
function word(text, W, H, gap) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const k = c.getContext('2d', { willReadFrequently: true });
  k.font = "700 100px 'NL Grot', sans-serif";
  const size = Math.min((W * 0.92 * 100) / k.measureText(text).width, H * 0.62);
  k.font = `700 ${size}px 'NL Grot', sans-serif`;
  k.textAlign = 'center'; k.textBaseline = 'middle';
  k.fillText(text, W / 2, H / 2);
  const data = k.getImageData(0, 0, W, H).data, points = [];
  for (let y = gap / 2; y < H; y += gap)
    for (let x = gap / 2; x < W; x += gap)
      if (data[(Math.floor(y) * W + Math.floor(x)) * 4 + 3] > 128) points.push({ x, y });
  return shuffle(points);
}

function shuffle(list) {
  let s = 7;
  for (let i = list.length - 1; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Stacked columns of dots. value(column) gives [height, height of the lower part], in units of `top`. */
function columns(box, gap, groups, top, value, low, high, lift) {
  const wide = box.w / groups, across = Math.max(1, Math.floor((wide * (groups > 20 ? 1 : 0.72)) / gap)), rows = Math.floor(box.h / gap);
  const out = [];
  for (let c = 0; c < groups; c++) {
    const [all, part] = value(c), left = box.x + c * wide + (groups > 20 ? wide / 2 : gap / 2);
    const full = Math.round((all / top) * rows), lower = Math.round((part / top) * rows);
    for (let r = 0; r < full; r++)
      for (let a = 0; a < across; a++)
        out.push({ x: left + a * gap, y: box.y + box.h - (r + 0.5) * gap - (r >= lower ? lift * gap : 0), c: r >= lower ? high : low });
  }
  return out;
}

const smooth = (u) => u * u * (3 - 2 * u);

export function dots(node, stage) {
  const g = node.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, gap = 8, words = {}, all = [], frame = 0, mx = -999, my = -999;
  let shape = null, key = '', scene = '', top = 0, seen = true, calm = 0;

  let before = {}; // the last map each scene painted

  const boxOf = (name) => {
    const el = stage.plots[name];
    return el ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : { x: 0, y: 0, w: W, h: H };
  };

  // Each scene has a key that says when it changed, and make(), called only then.
  // make() returns { points } for dots that settle, or { count, at } for dots that keep moving.
  // under(g, age) paints below the dots, age in seconds. With a rail, a dot that has reached its road stays on it.
  const scenes = {
    hold: { key: () => stage.one, make: () => ({
      points: stage.one ? words.one : words.jam, loose: stage.one,
      move: stage.one
        ? (p, i, t) => { p.y += Math.sin(p.x / 90 - t * 2.4) * gap * 0.55; } // everyone moving together
        : (p, i, t) => { p.x += Math.sin(t * 17 + i * 2.39) * gap * 0.3; p.y += Math.cos(t * 13 + i * 4.78) * gap * 0.3; },
      colour: (i, speed) => stage.one ? (speed > 2 ? YELLOW : WHITE) : i % 9 === 0 ? INK : WHITE
    }) },
    forecast: { key: () => stage.phase, make: () => {
      const split = stage.phase > 0;
      return { points: columns(boxOf('forecast'), gap * 0.8, 12, 5.3, (c) => [unchanged[c], split ? model[c] : unchanged[c]], INK, RED, split ? 1.5 : 0), size: 0.8 };
    } },

    price: { key: () => Math.round(stage.load * 140), make: () => {
      const box = boxOf('price'), q = gap * 0.8, n = Math.floor(box.w / q);
      const load = Math.round(stage.load * n) / n;
      return { points: columns(box, q, n, 2.12, (c) => {
        const x = c / (n - 1);
        return x <= load ? [1 + 1.05 * x * x, 1 + 0.35 * x * x] : [1, 1];
      }, WHITE, RED, 0), size: 0.8 };
    } },
    split: { key: () => `${stage.flow.trips}${stage.flow.alone}`, make: () => {
      const { counts, alone, load } = stage.flow, box = boxOf('split');
      const unit = Math.min(4.2, box.h / 150), each = gap > 7 ? 30 : 16;
      const gate = { x: 0.52, y: 0.4 }, way = { x: 0.52, y: 0.86 };
      const kinds = [
        { n: counts.A, from: 0.17, via: gate, c: WHITE }, { n: 20, from: 0.4, via: gate, c: alone ? INK : SKY }, { n: counts.D, from: 0.82, via: gate, c: WHITE },
        { n: counts.B, from: 0.17, via: way, c: YELLOW }, { n: counts.E, from: 0.82, via: way, c: YELLOW }
      ];
      // stack the streams side by side, first where they start, then where they meet
      const total = kinds.reduce((s, k) => s + k.n, 0), used = {};
      let end = 0;
      for (const k of kinds) {
        k.start = (used[k.from] ?? 0) + k.n / 2; used[k.from] = (used[k.from] ?? 0) + k.n;
        const v = k.via === gate ? 'gate' : 'way';
        k.mid = (used[v] ?? 0) + k.n / 2; used[v] = (used[v] ?? 0) + k.n;
        k.end = end + k.n / 2; end += k.n;
      }
      const list = [];
      kinds.forEach((k) => { for (let i = 0; i < k.n * each; i++) list.push(k); });
      const crowd = load / 35, wait = crowd > 1 ? Math.min(0.82, 0.5 * crowd ** 1.4) : 0.5;
      return {
        count: list.length, size: 0.6,
        at(p, i, t) {
          const k = list[i], v = k.via === gate ? 'gate' : 'way', r = Math.abs((Math.sin(i * 127.1) * 43758.5) % 1), lane = (Math.abs((Math.sin(i * 311.7) * 24634.6) % 1) - 0.5) * k.n;
          let u = (r + t * 0.085) % 1;
          // a full junction holds everyone who has to cross it
          const slow = v === 'gate' ? wait : 0.5;
          u = u < slow ? (u / slow) * 0.5 : 0.5 + ((u - slow) / (1 - slow)) * 0.5;
          const a = box.h * k.from + (k.start - used[k.from] / 2) * unit, b = box.h * k.via.y + (k.mid - used[v] / 2) * unit, c = box.h * 0.5 + (k.end - total / 2) * unit;
          p.x = box.x + u * box.w;
          p.y = box.y + (u < 0.5 ? a + (b - a) * smooth(u * 2) : b + (c - b) * smooth(u * 2 - 1)) + lane * unit;
          if (v === 'gate' && crowd > 1 && u < 0.5) { p.x += Math.sin(t * 17 + i) * gap * 0.25; p.y += Math.cos(t * 13 + i * 2) * gap * 0.25; }
          p.jump = u < 0.012;
          p.c = k.c;
        },
        over() { // the junction: a gap 35 trips wide
          const x = box.x + 0.5 * box.w, y = box.y + box.h * gate.y, half = 17.5 * unit, reach = Math.max(18, 8 * unit);
          g.fillStyle = alone ? INK : WHITE;
          g.fillRect(x - 3, y - half - reach, 6, reach); g.fillRect(x - 3, y + half, 6, reach);
        }
      };
    } },

    proof: { key: () => stage.pass, make: () => {
      const { net, volumes } = stage;
      if (!net) return { points: lanes(boxOf('proof'), gap * 1.6, GREY), size: 0.5 };
      return { points: roads(net, volumes, boxOf('proof')), size: 0.5 };
    } },

    end: { key: () => 0, make: () => {
      const box = boxOf('end'), rows = Math.max(2, Math.floor(box.h / (gap * 2.2))), per = Math.floor(900 / rows);
      return {
        count: rows * per, size: 0.9,
        at(p, i, t) { // everyone at one speed
          const row = i % rows, u = (Math.floor(i / rows) / per + t * 0.035 + row * 0.37) % 1;
          p.x = -20 + u * (W + 40); p.y = box.y + ((row + 0.5) * box.h) / rows; p.c = row % 3 === 1 ? YELLOW : WHITE; p.jump = u < 0.01;
        }
      };
    } }
  };

  function lanes(box, q, c) {
    const out = [];
    for (let y = q / 2; y < box.h; y += q * 2) for (let x = q / 2; x < box.w; x += q) out.push({ x: box.x + x, y: box.y + y, c });
    return out;
  }

  // Three lanes of dots along each road. They spread apart as the road's traffic moves away from equilibrium.
  function roads(net, volumes, box) {
    const pts = net.nodes.filter(Boolean), k = Math.cos((pts[0][1] * Math.PI) / 180);
    const xs = pts.map((p) => p[0] * k), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    // a wide screen gets the map stretched a little rather than a small map in the middle
    const sx = box.w / (x1 - x0), sy = box.h / (y1 - y0), one = Math.min(sx, sy), kx = Math.min(sx, one * 1.7), ky = Math.min(sy, one * 1.7);
    const ox = box.x + (box.w - (x1 - x0) * kx) / 2, oy = box.y + (box.h + (y1 - y0) * ky) / 2;
    const at = (n) => [ox + (net.nodes[n][0] * k - x0) * kx, oy - (net.nodes[n][1] - y0) * ky];
    const ends = net.links.map((l) => [at(l.a), at(l.b)]), long = ends.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]));
    const step = Math.max(gap * 0.5, (long.reduce((a, b) => a + b, 0) * 3) / 6600), out = [];
    net.links.forEach((l, i) => {
      const [[ax, ay], [bx, by]] = ends[i], len = long[i] || 1, n = Math.max(1, Math.round(len / step));
      const diff = (volumes[i] - l.published) / l.cap, moved = Math.abs(diff) > 0.04, wide = moved ? Math.min(gap * 0.62, 1 + Math.abs(diff) * gap * 3) : 0;
      const nx = -(by - ay) / len, ny = (bx - ax) / len, c = !moved ? GREY : diff > 0 ? BLUE : RED;
      for (let j = 0; j < n; j++) for (let lane = -1; lane < 2; lane++) {
        const u = (j + 0.5 + lane / 3) / n, off = gap * 0.2 + lane * wide;
        out.push({ x: ax + (bx - ax) * u + nx * off, y: ay + (by - ay) * u + ny * off, c, order: moved ? 1 : 0 });
      }
    });
    return out;
  }

  function build() {
    const d = Math.min(2, devicePixelRatio || 1);
    W = node.clientWidth; H = node.clientHeight;
    if (!W || !H) return;
    node.width = W * d; node.height = H * d;
    g.setTransform(d, 0, 0, d, 0, 0);
    gap = Math.max(6, Math.round(Math.min(W, H * 1.6) / 120));
    before = {};
    words = { jam: word('JAM', W, H, gap), one: word('ONE', W, H, gap) };
    key = '';
  }

  const spare = { x: 0, y: 0, c: '', jump: false, hide: false };
  let made = 0;
  function loop(now) {
    frame = requestAnimationFrame(loop);
    if (!W || !seen) return;
    const t = still ? 0 : now / 1000;
    if (stage.scene !== scene || stage.top !== top) {
      // keep every dot where it is on the screen while the page moves under it, then carry it with its scene
      const shift = stage.scene === scene ? stage.top - top : 0;
      if (shift) for (const p of all) p.y += shift;
      if (stage.scene !== scene) { key = ''; before = {}; }
      scene = stage.scene; top = stage.top; calm = 0;
    }
    const id = scene + '|' + scenes[scene].key();
    if (id !== key) {
      key = id; shape = scenes[scene].make(); calm = 0; made = now;
      const n = shape.points ? shape.points.length : shape.count;
      while (all.length < n) {
        const from = all.length ? all[(all.length * 7919) % all.length] : null;
        all.push({ x: from ? from.x : Math.random() * W, y: from ? from.y : Math.random() * H, vx: 0, vy: 0 });
      }
    }
    if (calm > 20) return; // a settled chart costs nothing
    const n = shape.points ? shape.points.length : shape.count, r = gap * 0.36 * (shape.size ?? 1);
    // dots a scene has no place for sit under another dot; draw each place once when everything is still
    g.clearRect(0, 0, W, H);
    const age = still ? 9 : (now - made) / 1000;
    if (shape.under) { g.save(); g.translate(0, top); shape.under(g, age); g.restore(); }
    const paint = new Map();
    let busy = 0;
    for (let i = 0; i < all.length; i++) {
      const p = all[i], j = i % n;
      let c;
      if (shape.points) { const q = shape.points[j]; spare.x = q.x; spare.y = q.y; spare.jump = false; c = q.c; shape.move?.(spare, i, t); }
      else { spare.jump = spare.hide = false; shape.at(spare, j, t); c = spare.c; }
      spare.y += top;
      if (still || (shape.rail && p.rail === shape.rail) || (spare.jump && Math.abs(spare.x - p.x) > W * 0.3)) { p.x = spare.x; p.y = spare.y; p.vx = p.vy = 0; }
      else {
        const k = shape.loose ? 0.012 + (i % 7) * 0.002 : shape.at ? 0.06 : 0.03 + (i % 5) * 0.004;
        p.vx = (p.vx + (spare.x - p.x) * k) * 0.83;
        p.vy = (p.vy + (spare.y - p.y) * k) * 0.83;
        const dx = p.x - mx, dy = p.y - my, near = dx * dx + dy * dy;
        if (near < 9000 && near > 1 && scene === 'hold') { const d = Math.sqrt(near), f = (1 - near / 9000) * 4; p.vx += (dx / d) * f; p.vy += (dy / d) * f; }
        p.x += p.vx; p.y += p.vy;
        p.rail = shape.rail && Math.abs(spare.x - p.x) + Math.abs(spare.y - p.y) < 5 ? shape.rail : '';
      }
      const ax = Math.abs(p.vx), ay = Math.abs(p.vy), speed = ax + ay;
      if (speed > busy) busy = speed;
      if (i >= n && speed < 0.05) continue;
      if (p.y < -20 || p.y > H + 20 || (shape.at && spare.hide && speed < 1)) continue;
      c = shape.colour ? shape.colour(i, speed) : c;
      const long = Math.min(4, speed * 0.6), flat = ax > ay;
      if (!paint.has(c)) paint.set(c, []);
      paint.get(c).push(p.x - r - (flat ? long : 0), p.y - r - (flat ? 0 : long), r * 2 + (flat ? long * 2 : 0), r * 2 + (flat ? 0 : long * 2));
    }
    for (const c of [GREY, ...[...paint.keys()].filter((c) => c !== GREY)]) {
      const q = paint.get(c);
      if (!q) continue;
      g.fillStyle = c;
      for (let i = 0; i < q.length; i += 4) g.fillRect(q[i], q[i + 1], q[i + 2], q[i + 3]);
    }
    if (shape.over) { g.save(); g.translate(0, top); shape.over(age); g.restore(); }
    const moving = !still && (shape.move || shape.at || ((shape.under || shape.over) && age < 2));
    calm = !moving && busy < 0.03 ? calm + 1 : 0;
  }

  const move = (e) => { const b = node.getBoundingClientRect(); mx = e.clientX - b.left; my = e.clientY - b.top; };
  const leave = () => (mx = my = -999);
  addEventListener('pointermove', move);
  addEventListener('pointerup', leave);
  const sized = new ResizeObserver(build);
  sized.observe(node);
  for (const el of Object.values(stage.plots)) if (el) sized.observe(el);
  const shown = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
  shown.observe(node);
  document.fonts.ready.then(build);
  build();
  frame = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(frame); sized.disconnect(); shown.disconnect(); removeEventListener('pointermove', move); removeEventListener('pointerup', leave); };
}
