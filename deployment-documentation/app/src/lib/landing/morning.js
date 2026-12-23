// One hour of Los Angeles, as the trained ST-Mamba reads, weighs and forecasts it.
// The numbers in morning.json come from the model itself: see scripts/morning.py.
import { city, ease, measure, along, poster, unpack } from '#lib/streets.js';

const YELLOW = '#DDEB3A', INK = '#141414', WHITE = '#FDFDFB', RED = '#E5362B';
export const SLOW = 40, FREE = 70, SENSORS = 207, HEARD = 10;

/** The map and the hour, ready to draw. */
export async function open() {
  const [map, { default: data }] = await Promise.all([city('los-angeles'), import('./morning.json')]);
  const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const frames = (text) => {
    const all = bytes(text), rows = Array.from({ length: 12 }, (_, i) => Float32Array.from(all.subarray(i * SENSORS, (i + 1) * SENSORS), (v) => v && (v + 0.5) / 2));
    // a detector that gave nothing keeps its nearest reading in time
    for (let s = 0; s < SENSORS; s++) for (let i = 0; i < 12; i++) if (!rows[i][s]) rows[i][s] = (rows.slice(0, i).findLast((r) => r[s]) ?? rows.slice(i).find((r) => r[s]))?.[s] ?? 60;
    return rows;
  };
  const past = frames(data.past), heard = bytes(data.heard), weight = bytes(data.weight);
  const freeways = [...Map.groupBy(data.freeway.map((name, i) => ({ name, i })), (s) => s.name)].map(([name, list]) => ({ name: `${['5', '10', '110', '210', '405'].includes(name) ? 'i' : name === '101' ? 'us' : 'ca'}-${name}`, list: list.map((s) => s.i) }));
  return {
    ...data, map, hubs: [...data.listened].sort((a, b) => b - a).slice(0, 10).reduce((s, v) => s + v, 0) / SENSORS, freeways: freeways.sort((a, b) => b.list.length - a.list.length).slice(0, 6), all: freeways,
    links: measure(unpack(data.lines)).all, line: { forecast: [past[11], ...frames(data.forecast)], seen: [past[11], ...frames(data.seen)], past },
    /** Who a sensor listens to, the most first: its number, its share, how far away. */
    listens: (who) => Array.from({ length: HEARD }, (_, k) => {
      const from = heard[who * HEARD + k], [ax, ay] = data.sensors[who], [bx, by] = data.sensors[from];
      return { from, share: weight[who * HEARD + k] / 1000, km: (Math.hypot(ax - bx, ay - by) * map.metres) / 1000, on: freeways.find((f) => f.list.includes(from)).name };
    })
  };
}

/** Speed at every sensor, `minute` from -55 to 60 around the last reading. */
export function speeds({ line }, minute, truth) {
  const rows = minute <= 0 ? line.past : truth ? line.seen : line.forecast, at = minute <= 0 ? 11 + minute / 5 : minute / 5;
  const a = Math.max(0, Math.min(rows.length - 1, Math.floor(at))), b = Math.min(rows.length - 1, a + 1), u = at - a;
  return rows[a].map((v, s) => v + (rows[b][s] - v) * u);
}

export const mean = (v, list) => list.reduce((s, i) => s + v[i], 0) / list.length;

const view = { at: [0.5, 0.5], zoom: 1.02 };
const sheet = (map, box, road, over) => poster(map, box, { ...view, paint: { land: INK, water: YELLOW, road, widths: [2.6, 1.3, 0.75, 0.32] }, over });
const path = (g, l) => { g.moveTo(l[0], l[1]); for (let j = 2; j < l.length; j += 2) g.lineTo(l[j], l[j + 1]); };

/** The scene, for dots.js. */
export function morning(stage, boxOf, wait) {
  let day, night;
  return {
    key: () => `${!!stage.la}${stage.look}`,
    forget: () => (day = night = null),
    make() {
      const { la } = stage, box = boxOf('morning');
      if (!la) return wait(box, INK);
      const first = !day;
      day ??= sheet(la.map, box, YELLOW, (g, { x, y, k }) => { // the measured freeways, wide enough to drive on
        g.translate(x, y); g.scale(k, k); g.lineJoin = g.lineCap = 'round';
        const wide = Math.max(5, Math.min(11, box.w / 90));
        for (const [c, w] of [[YELLOW, wide], [INK, wide * 0.77]]) { g.beginPath(); for (const r of la.links) path(g, r.l); g.strokeStyle = c; g.lineWidth = w / k; g.stroke(); }
      });
      return stage.look ? look(la, box) : drive(la, box, first);
    }
  };

  function drive(la, box, first) {
    const { x, y, k } = day.view, slots = [];
    la.links.forEach((r, n) => { const count = Math.max(1, Math.round((r.long * k) / 5)); for (let j = 0; j < count; j++) slots.push({ r, n, from: (j / count) * r.long, rank: (slots.length * 0.6180339887) % 1 }); });
    const gone = new Float32Array(la.links.length);
    let clock = -1, v;
    return {
      count: slots.length, size: 0.42, rail: 'la',
      at(p, i, t) {
        if (t !== clock) { // move every link on by what its traffic covers in one frame
          const dt = clock < 0 ? 0 : Math.min(0.1, t - clock);
          clock = t; v = speeds(la, stage.minute, stage.truth);
          la.ends.forEach(([a, b], n) => (gone[n] += (dt * 0.75 * (v[a] + v[b])) / 2 / k));
        }
        const { r, n, from, rank } = slots[i], [a, b] = la.ends[n], d = (from + gone[n]) % r.long, mph = v[a] + ((v[b] - v[a]) * d) / r.long;
        along(r, d, p, -2.1 / k);
        p.x = x + p.x * k; p.y = y + p.y * k; p.c = mph < SLOW ? RED : WHITE;
        // the same flow of cars stands closer together when it is slow
        p.hide = rank > 22 / mph || p.x < box.x || p.x > box.x + box.w || p.y < box.y || p.y > box.y + box.h;
      },
      under(g, age) { day.show(g, first ? ease(age / 0.9) : 1); }
    };
  }

  function look(la, box) {
    const { x, y, k } = day.view, spot = la.sensors.map(([a, b]) => [x + a * k, y + b * k]);
    night ??= sheet(la.map, box, '#4A4E1E', (g) => {
      for (let who = 0; who < SENSORS; who++) for (const { from, share } of la.listens(who).slice(0, 6)) {
        g.beginPath(); g.moveTo(...spot[who]); g.lineTo(...spot[from]);
        g.strokeStyle = `rgba(221, 235, 58, ${Math.min(0.75, share * 4)})`; g.lineWidth = 0.8; g.stroke();
      }
      g.fillStyle = YELLOW; // a sensor is as large as the attention it gets
      const big = Math.min(1, 0.35 + box.w / 1400);
      spot.forEach(([a, b], i) => { const s = (3 + Math.sqrt(la.listened[i]) * 5.5) * big; g.fillRect(a - s / 2, b - s / 2, s, s); });
    });
    stage.nearest = (a, b) => spot.reduce((best, [c, d], i) => { const far = Math.hypot(a - c, b - d); return far < best[0] ? [far, i] : best; }, [60, -1])[1];
    let who = -1, ends = [];
    const point = () => { if (stage.who !== who) { who = stage.who; let s = 0; const l = la.listens(who), all = l.reduce((t, h) => t + h.share, 0); ends = l.map((h) => [(s += h.share / all), h]); } };
    return {
      count: 420, size: 0.5,
      at(p, i, t) { // what the others say, on its way to the one that listens
        point();
        const [, h] = ends.find(([to]) => (i * 0.7548776662) % 1 <= to) ?? ends[HEARD - 1], u = ((i * 0.6180339887) % 1 + t * 0.32) % 1, [ax, ay] = spot[h.from], [bx, by] = spot[who];
        p.x = ax + (bx - ax) * u; p.y = ay + (by - ay) * u; p.c = i % 3 ? RED : WHITE; p.jump = u < 0.02;
        p.hide = p.x < box.x || p.x > box.x + box.w || p.y < box.y || p.y > box.y + box.h;
      },
      under(g, age) {
        day.show(g); g.globalAlpha = Math.min(1, age / 0.5); night.show(g); g.globalAlpha = 1;
        point();
        g.beginPath(); g.rect(box.x, box.y, box.w, box.h); g.clip();
        g.strokeStyle = WHITE; g.lineCap = 'round';
        for (const [, h] of ends) { g.beginPath(); g.moveTo(...spot[h.from]); g.lineTo(...spot[who]); g.lineWidth = Math.max(1, h.share * 45); g.stroke(); }
        const [a, b] = spot[who], s = box.w > 600 ? 10 : 7;
        g.fillStyle = INK; g.fillRect(a - s - 3, b - s - 3, s * 2 + 6, s * 2 + 6); g.fillStyle = RED; g.fillRect(a - s, b - s, s * 2, s * 2);
      }
    };
  }
}

export const clock = (hour, minute) => { const m = +hour.slice(11, 13) * 60 + +hour.slice(14, 16) + Math.round(minute / 5) * 5; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
