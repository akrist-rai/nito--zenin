// Mean absolute error in mph at 5, 10 ... 60 minutes ahead, on METR-LA validation data (207 sensors, seed 1).
// Sources: research/2026-12-17/stmamba-val-metrics.json and research/2026-12-17/val-references.json
export const model = [2.119, 2.36, 2.534, 2.67, 2.772, 2.857, 2.931, 2.995, 3.053, 3.108, 3.167, 3.228];
export const unchanged = [2.628, 2.971, 3.222, 3.442, 3.642, 3.825, 4.005, 4.178, 4.34, 4.498, 4.648, 4.803];
export const overall = { model: 2.816, unchanged: 3.85 };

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

const RED = '#E5362B', INK = '#141414';

/** The scene, for dots.js. */
export function forecast(stage, boxOf, gap) {
  return { key: () => stage.phase, make: () => {
    const split = stage.phase > 0;
    return { points: columns(boxOf('forecast'), gap() * 0.8, 12, 5.3, (c) => [unchanged[c], split ? model[c] : unchanged[c]], INK, RED, split ? 1.5 : 0), size: 0.8 };
  } };
}
