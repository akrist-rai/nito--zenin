import { W, H, clockOf } from './city.js';
import { drawRoads, drawTrips } from './citydraw.js';

/** One moment, printed: a number, the city, and the hour. */
export async function poster({ side, closed, step, events }) {
  await document.fonts.ready;
  const c = document.createElement('canvas');
  c.width = 1400; c.height = 2000;
  const g = c.getContext('2d');
  g.fillStyle = '#0B4FD9'; g.fillRect(0, 0, 1400, 2000);
  g.fillStyle = '#FDFDFB';
  g.font = "700 620px 'NL Grot', sans-serif";
  g.letterSpacing = '-36px';
  g.fillText(side.trips ? side.average.toFixed(1) : '–', 60, 560);
  g.letterSpacing = '0px';
  g.font = "700 56px 'NL Grot', sans-serif";
  g.fillText('minutes a trip, routed as one', 90, 660);
  g.save();
  g.translate(60, 760);
  const scale = 1280 / W;
  g.scale(scale, scale);
  drawRoads(g, side, closed, '#FDFDFB');
  drawTrips(g, side, 40, '#DDEB3A', 5);
  g.restore();
  g.fillStyle = '#FDFDFB';
  g.font = "700 56px 'NL Grot', sans-serif";
  g.fillText(`${clockOf(step)}, ${events || 'an ordinary evening'}`, 90, 1800);
  g.font = "400 30px 'NL Type', monospace";
  g.fillText('nito zenin. a simulation of an invented city.', 90, 1910);
  g.textAlign = 'left';
  void H;
  return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
}
