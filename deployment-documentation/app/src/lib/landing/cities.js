// The five Indian cities of the provisional comparison. Counts are from the run of 23 December 2026.
import { poster, traffic } from '#lib/streets.js';

export const NEEDED = 72;
export const cities = [
  { name: 'mumbai', pairs: 37, at: [0.42, 0.56] },
  { name: 'delhi', pairs: 36, at: [0.52, 0.5] },
  { name: 'bengaluru', pairs: 34, at: [0.5, 0.5] },
  { name: 'chennai', pairs: 36, at: [0.62, 0.5] },
  { name: 'hyderabad', pairs: 41, at: [0.5, 0.5] }
];

const BLUE = '#0B4FD9', PAPER = '#F0EDE3', RED = '#E5362B', INK = '#141414';

/** The sea has the colour of the page, so a coast has no edge. */
export const sheet = (map, at, box) => poster(map, box, { at, paint: { land: PAPER, water: BLUE, road: BLUE, widths: [3, 1.8, 0.9, 0.36] } });

export const drive = (map, view, box) => traffic(map.main, view, box, { count: Math.round(Math.min(1100, box.w * 1.2)), speed: 30, side: 1.5, colour: (i) => (i % 6 ? RED : INK) });

const angle = (v, plus, minus) => `${Math.floor(Math.abs(v))}°${String(Math.round((Math.abs(v) % 1) * 60)).padStart(2, '0')}′${v < 0 ? minus : plus}`;
export const place = ([lat, lon]) => `${angle(lat, 'N', 'S')} ${angle(lon, 'E', 'W')}`;
