// Six bridges of Ahmedabad: trips from west to east on the real streets, alone and as one.
// The ways come from scripts/bridges.py. What a bridge carries, how long it takes and who travels are assumed.
import { Link, allocate, networkSeconds } from '#lib/allocation.js';
import { city, ease, measure, along, poster, unpack } from '#lib/streets.js';

const PAPER = '#F0EDE3', RED = '#E5362B', BLUE = '#0B4FD9', INK = '#141414', WHITE = '#FDFDFB', YELLOW = '#DDEB3A';
const SIDE = 6, GROUP = 6; // places on each bank, trips between every two of them
const ROOM = 60, BACKGROUND = 15, SECONDS = 120; // trips a bridge carries in one departure window, trips already on it, time to cross it empty
export const TRIPS = SIDE * SIDE * GROUP;

export async function open() {
  const [map, { default: data }] = await Promise.all([city('ahmedabad'), import('./bridges.json')]);
  return { ...data, map, lines: unpack(data.lines) };
}

/** Every trip alone on its fastest way, and the same trips placed by the allocator. shut: names of closed bridges. */
export function plan({ bridges, seconds }, shut = []) {
  const links = {}, batches = [], first = {};
  bridges.forEach(([name], b) => {
    links[name] = new Link(SECONDS, ROOM, BACKGROUND);
    for (let e = 0; e < SIDE * 2; e++) links[b + '|' + e] = new Link(seconds[b * SIDE * 2 + e], 1e9); // only the bridges fill up
  });
  for (let w = 0; w < SIDE; w++) for (let e = 0; e < SIDE; e++) {
    const routes = {};
    bridges.forEach(([name], b) => { if (!shut.includes(name)) routes[`${b}|${w}|${e}`] = [b + '|' + w, name, b + '|' + (SIDE + e)]; });
    batches.push({ trips: GROUP, routes });
    const time = (path) => path.reduce((s, key) => s + links[key].time(1), 0);
    first[Object.keys(routes).reduce((a, b) => (time(routes[b]) < time(routes[a]) ? b : a))] = GROUP;
  }
  const sum = (counts) => {
    const loads = Object.fromEntries(Object.keys(links).map((key) => [key, 0]));
    for (const { routes } of batches) for (const [name, path] of Object.entries(routes)) for (const key of path) loads[key] += counts[name] ?? 0;
    return { counts, full: bridges.map(([name]) => (shut.includes(name) ? 0 : (BACKGROUND + loads[name]) / ROOM)), minutes: networkSeconds(links, loads) / 60 };
  };
  return { alone: sum(first), one: sum(allocate(links, batches).counts), first, shut };
}

/** As close as the box allows with every way still in it. */
const view = ({ size: [w, h] }, box) => ({ at: [0.468, 0.535], zoom: Math.max(1, Math.min(1.62, Math.min(box.w / 1560, box.h / 1000) / Math.max(box.w / w, box.h / h))) });

/** The scene, for dots.js. */
export function river(stage, boxOf, wait) {
  let before;
  return {
    key: () => `${!!stage.town}${stage.alone}${stage.ways?.shut}`,
    forget: () => (before = null),
    make() {
      const { town, ways, alone } = stage, box = boxOf('river');
      if (!town || !ways) return wait(box, WHITE);
      const { counts, full } = alone ? ways.alone : ways.one, tone = alone ? RED : BLUE, old = before;
      const trips = Object.entries(counts).filter(([, n]) => n).map(([name, n]) => ({ n, name, way: name.split('|').map(Number) }));
      const busy = new Float32Array(town.lines.length);
      for (const { n, way: [b, w, e] } of trips) for (const half of [w, SIDE + e]) for (const i of town.ways[b * SIDE * 2 + half]) busy[i] += n;
      const map = (before = poster(town.map, box, {
        ...view(town.map, box), paint: { land: PAPER, water: tone, road: tone, widths: [2.6, 1.9, 0.95, 0.36] },
        over(g, { x, y, k }) { // a street is as wide as the trips on it
          const thin = Math.min(1, 0.4 + box.w / 1500);
          g.save(); g.translate(x, y); g.scale(k, k); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = INK;
          town.lines.forEach((l, i) => { if (busy[i]) { g.lineWidth = ((3.5 + busy[i] * 0.15) * thin) / k; g.beginPath(); g.moveTo(l[0], l[1]); for (let j = 2; j < l.length; j += 2) g.lineTo(l[j], l[j + 1]); g.stroke(); } });
          g.restore();
          const small = box.w < 600, tag = small ? 15 : 22;
          g.font = `700 ${tag * 0.68}px 'NL Grot', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
          town.bridges.forEach(([name, a, b], i) => {
            const cx = x + a * k + (small ? (i % 2 ? 9 : -9) : 0), cy = y + b * k;
            if (ways.shut.includes(name)) { g.fillStyle = tone; g.fillRect(x + a * k - tag * 0.7, cy - tag * 0.4, tag * 1.4, tag * 0.8); }
            g.fillStyle = ways.shut.includes(name) ? tone : WHITE; g.fillRect(cx - tag / 2, cy - tag * 1.5, tag, tag);
            g.fillStyle = ways.shut.includes(name) ? WHITE : INK; g.fillText(town.bridges.length - i, cx, cy - tag * 0.95);
          });
        }
      }));
      const { x, y, k } = map.view;
      stage.bridge = (a, b) => town.bridges.map(([name, c, d]) => [Math.hypot(a - x - c * k, b - y - d * k), name]).sort((p, q) => p[0] - q[0]).find(([far]) => far < 42)?.[1];
      const roads = trips.map(({ n, name, way: [b, w, e] }) => {
        const half = (i) => town.ways[b * SIDE * 2 + i].flatMap((j, at) => [...town.lines[j]].slice(at ? 2 : 0));
        const west = half(w), road = measure([Float32Array.from([...west, ...half(SIDE + e).slice(2)])]).all[0];
        // cars wait before a bridge that is too full: `slow` times longer over the last stretch
        const to = road.far[west.length / 2 - 1], from = Math.max(0, to - 150 / k), slow = full[b] > 1 ? 1 + (full[b] - 1) * 6 : 1;
        return { road, n, from, to, slow, time: road.long + (to - from) * (slow - 1), c: name in ways.first ? WHITE : YELLOW };
      });
      const all = roads.reduce((s, r) => s + r.n * r.time, 0), most = Math.min(1500, box.w * 1.5), dots = [];
      for (const r of roads) for (let i = 0, n = Math.round((most * r.n * r.time) / all); i < n; i++) dots.push({ r, at: (i + ((dots.length * 0.618) % 1)) / n, side: (((dots.length * 0.7548776662) % 1) - 0.5) * 0.12 });
      return {
        count: dots.length, size: 0.4, rail: 'river' + alone + ways.shut,
        at(p, i, t) {
          const { r, at, side } = dots[i], u = (at * r.time + (t * 34) / k) % r.time;
          const d = u < r.from ? u : u < r.from + (r.to - r.from) * r.slow ? r.from + (u - r.from) / r.slow : u - (r.to - r.from) * (r.slow - 1);
          along(r.road, Math.min(d, r.road.long), p, (side * Math.min(70, r.n * 8) * Math.min(1, box.w / 900)) / k);
          p.x = x + p.x * k; p.y = y + p.y * k; p.c = r.c;
          p.hide = p.x < box.x || p.x > box.x + box.w || p.y < box.y || p.y > box.y + box.h;
        },
        under(g, age) {
          if (!old) return map.show(g, ease(age / 0.9));
          old.show(g); g.globalAlpha = Math.min(1, age / 0.35); map.show(g); g.globalAlpha = 1;
        }
      };
    }
  };
}
