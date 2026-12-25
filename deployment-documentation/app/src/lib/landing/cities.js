// The five Indian cities of the provisional comparison. Counts are from the run of 23 December 2026.
import { poster, traffic } from '#lib/streets.js';

export const NEEDED = 72;
export const cities = [
  { name: 'mumbai', pairs: 45, at: [0.42, 0.56] },
  { name: 'delhi', pairs: 45, at: [0.52, 0.5] },
  { name: 'bengaluru', pairs: 43, at: [0.5, 0.5] },
  { name: 'chennai', pairs: 44, at: [0.62, 0.5] },
  { name: 'hyderabad', pairs: 52, at: [0.5, 0.5] }
];

const RED = '#E5362B', WHITE = '#FDFDFB';

/** Streets in ink straight on the page. */
export const sheet = (map, at, box) => poster(map, box, { at, paint: { water: '#00000038', road: '#141414b0', widths: [3, 1.8, 0.9, 0.36] } });

export const drive = (map, view, box) => traffic(map.main, view, box, { count: Math.round(Math.min(1100, box.w * 1.2)), speed: 30, side: 1.5, colour: (i) => (i % 6 ? WHITE : RED) });

const angle = (v, plus, minus) => `${Math.floor(Math.abs(v))}°${String(Math.round((Math.abs(v) % 1) * 60)).padStart(2, '0')}′${v < 0 ? minus : plus}`;
export const place = ([lat, lon]) => `${angle(lat, 'N', 'S')} ${angle(lon, 'E', 'W')}`;
