import * as art from './art.js';

function cross(canvas) {
  const { g, w, h } = art.fit(canvas), r = art.rng(21), s = Math.max(5, w / 52);
  g.fillStyle = '#1d2b2a'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) {
    const rx = Math.abs(x - w * .55) < s * 4, ry = Math.abs(y - h * .55) < s * 3;
    if (rx || ry) g.fillStyle = r() < (rx && ry ? .55 : .22) ? (r() < .75 ? '#C4362F' : '#F0EDE3') : '#3a4746';
    else g.fillStyle = r() < .5 ? '#24403a' : '#2d4a3f';
    g.fillRect(x + .5, y + .5, s - 1, s - 1);
  }
}
const painters = { riso: art.riso, rick: art.rickshaw, road: art.road, district: art.district, rings: art.rings, contour: art.contour, cross };

/** Attachment: paint a still artwork, and repaint when the canvas changes size. */
export const still = (kind) => (canvas) => {
  const draw = () => kind.startsWith('word:') ? art.word(canvas, kind.slice(5)) : painters[kind](canvas);
  let frame = 0;
  const seen = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); });
  seen.observe(canvas);
  let alive = true;
  document.fonts.ready.then(() => alive && draw());
  return () => { alive = false; seen.disconnect(); cancelAnimationFrame(frame); };
};
