// Two districts, one junction and a bypass.
const YELLOW = '#DDEB3A', INK = '#141414', WHITE = '#FDFDFB', SKY = '#8FB4FF';

const smooth = (u) => u * u * (3 - 2 * u);

/** The scene, for dots.js. */
export function split(stage, boxOf, gap) {
  return { key: () => `${stage.flow.trips}${stage.flow.alone}`, make: () => {
    const { counts, alone, load } = stage.flow, box = boxOf('split');
    const unit = Math.min(4.2, box.h / 150), each = gap() > 7 ? 30 : 16;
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
        if (v === 'gate' && crowd > 1 && u < 0.5) { p.x += Math.sin(t * 17 + i) * gap() * 0.25; p.y += Math.cos(t * 13 + i * 2) * gap() * 0.25; }
        p.jump = u < 0.012;
        p.c = k.c;
      },
      over(age, g) { // the junction: a gap 35 trips wide
        const x = box.x + 0.5 * box.w, y = box.y + box.h * gate.y, half = 17.5 * unit, reach = Math.max(18, 8 * unit);
        g.fillStyle = alone ? INK : WHITE;
        g.fillRect(x - 3, y - half - reach, 6, reach); g.fillRect(x - 3, y + half, 6, reach);
      }
    };
  } };
}
