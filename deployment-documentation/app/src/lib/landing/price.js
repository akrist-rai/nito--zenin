// The delay curve: what one more trip feels, and what it costs everyone.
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

const RED = '#E5362B', WHITE = '#FDFDFB';

/** The scene, for dots.js. */
export function price(stage, boxOf, gap) {
  return { key: () => Math.round(stage.load * 140), make: () => {
    const box = boxOf('price'), q = gap() * 0.8, n = Math.floor(box.w / q);
    const load = Math.round(stage.load * n) / n;
    return { points: columns(box, q, n, 2.12, (c) => {
      const x = c / (n - 1);
      return x <= load ? [1 + 1.05 * x * x, 1 + 0.35 * x * x] : [1, 1];
    }, WHITE, RED, 0), size: 0.8 };
  } };
}
