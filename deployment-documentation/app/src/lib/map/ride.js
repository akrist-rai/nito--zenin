// Where a trip is: points along a line, and metres around the middle of it.

/** Metres from the start of a line to each of its points. */
export function measure(line) {
  const far = [0];
  for (let i = 1; i < line.length; i++) far.push(far[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  return far;
}

/** The last entry of a rising list that is not above v, but never the very last one. */
function slot(list, v) {
  let a = 0, b = list.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (list[m] <= v) a = m; else b = m; }
  return a;
}

/** The point d metres along a line, and the direction there. */
export function along(line, far, d) {
  const i = slot(far, d), u = Math.max(0, Math.min(1, (d - far[i]) / (far[i + 1] - far[i] || 1))), [a, b] = [line[i], line[i + 1]];
  return { x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, turn: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

/** Metres driven after some seconds. clock: seconds since the start at every point. */
export function place(clock, far, seconds) {
  const i = slot(clock, seconds), u = Math.max(0, Math.min(1, (seconds - clock[i]) / (clock[i + 1] - clock[i] || 1)));
  return far[i] + (far[i + 1] - far[i]) * u;
}

const AROUND = 40075016.686, north = (lat) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
/** A flat drawing in metres around one place. x points east and y north. x0, y0 and unit are in the map's own square of 1 by 1. */
export function flat([lon, lat]) {
  const x0 = lon / 360 + 0.5, y0 = north(lat), unit = 1 / (AROUND * Math.cos((lat * Math.PI) / 180));
  return {
    x0, y0, unit,
    metres: ([a, b]) => [(a / 360 + 0.5 - x0) / unit, (y0 - north(b)) / unit],
    globe: (x, y) => [(x * unit + x0 - 0.5) * 360, (Math.atan(Math.exp((0.5 - (y0 - y * unit)) * 2 * Math.PI)) * 360) / Math.PI - 90]
  };
}
