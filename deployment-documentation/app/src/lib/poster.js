import { clockOf } from './evening.js';
import { fit } from './streets.js';
import { ground, busy, trips, labels, rain as pour, BLUE, RED, PAPER, INK, WHITE } from './kolkata.js';

/** One moment of the evening as a printed street map. */
export async function poster({ town, side, alone, shut, match, rain, step, events }) {
  await document.fonts.ready;
  const c = document.createElement('canvas'), W = 1800, H = 2400, edge = 70, foot = 520;
  c.width = W; c.height = H;
  const g = c.getContext('2d'), tone = alone ? RED : BLUE, box = { x: edge, y: edge, w: W - 2 * edge, h: H - edge - foot };
  g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
  const view = fit(town.map.size, box, [0.475, 0.5], 1);
  g.save(); g.beginPath(); g.rect(box.x, box.y, box.w, box.h); g.clip();
  ground(g, town, view, box, tone); busy(g, town, side, view, box); trips(town, side, view, box, 1300)(g, 3, 5.5);
  if (rain) pour(g, box, 1);
  labels(g, town, view, box, { shut, match, clock: 0.7, tone });
  g.restore();
  const y = H - foot;
  g.fillStyle = tone; g.fillRect(0, y, W, foot);
  g.fillStyle = alone ? INK : WHITE; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.font = "700 360px 'NL Grot', sans-serif"; g.letterSpacing = '-20px'; g.fillText('kolkata', 52, y + 292);
  g.font = "700 62px 'NL Grot', sans-serif"; g.letterSpacing = '-1px';
  g.fillText(`${clockOf(step)}, ${events || 'an ordinary evening'}`, edge, y + 390);
  g.font = "400 30px 'NL Type', monospace"; g.letterSpacing = '0px';
  g.fillText(`${side.trips ? side.average.toFixed(1) : '–'} minutes home, ${alone ? 'each on their own' : 'routed as one'}. simulated by nito zenin. streets © OpenStreetMap contributors, © OpenMapTiles.`, edge, y + 455, W - 2 * edge);
  return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
}
