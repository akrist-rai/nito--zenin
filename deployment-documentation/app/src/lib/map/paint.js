// The street map in the inks of the posters. Two inks a page: the city in one, the slow roads in the other.
export const PAPER = '#F0EDE3', INK = '#141414', YELLOW = '#DDEB3A', WHITE = '#FDFDFB', BLUE = '#0B4FD9', RED = '#E5362B';
export const look = (urgent) => urgent
  ? { name: 'red', tone: RED, other: BLUE, ground: '#F4C6BC', block: '#ECA99C', mid: '#F2AFA3', dark: '#DE5A4B' }
  : { name: 'blue', tone: BLUE, other: RED, ground: '#C2D1F3', block: '#A5BBEC', mid: '#A9BFEF', dark: '#4F79DF' };

/** Widths in pixels at zoom 11, 13, 15 and 17. */
const px = (a, b, c, d) => ['interpolate', ['exponential', 1.5], ['zoom'], 11, a, 13, b, 15, c, 17, d];
/** A width in metres on the ground, for the latitudes of India's cities. */
const metres = (m) => ['interpolate', ['exponential', 2], ['zoom'], 12, (m * 2 ** 12) / 76266, 22, (m * 2 ** 22) / 76266];
const drawn = (colour, width, dash) => ({
  type: 'line', layout: { 'line-cap': dash ? 'butt' : 'round', 'line-join': 'round' },
  paint: { 'line-color': colour, 'line-width': width, ...(dash && { 'line-dasharray': dash }) }
});
const roads = (id, classes, colour, width, dash) => ({ id, source: 'omt', 'source-layer': 'transportation', filter: ['match', ['get', 'class'], classes, true, false], ...drawn(colour, width, dash) });
const NAME = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']];
const SHORT = ['let', 'n', NAME, ['case', ['in', ',', ['var', 'n']], ['slice', ['var', 'n'], 0, ['index-of', ',', ['var', 'n']]], ['var', 'n']]];
const LANES = ['minor', 'service', 'track'];

const ground = (c, view) => [
  { id: 'land', type: 'background', paint: { 'background-color': c.ground } },
  { id: 'grass', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['match', ['get', 'class'], ['grass', 'wood', 'farmland'], true, false], paint: { 'fill-pattern': `${c.name} ${view}` } },
  { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-pattern': `${c.name} ${view}` } },
  { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': c.tone } }
];

/** The city from above at a slant, for choosing a way. hide: names that already stand on the map as signs. */
function plan(c, small, hide) {
  const area = (id, classes, size, from) => ({
    id, type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: from, filter: ['all', ['match', ['get', 'class'], classes, true, false], ['!', ['in', ['downcase', ['to-string', NAME]], ['literal', hide]]]],
    layout: { 'text-field': SHORT, 'text-font': ['NL Grot'], 'text-size': size, 'text-transform': 'lowercase', 'text-letter-spacing': -0.03, 'text-padding': 9, 'text-max-width': 7, 'text-line-height': 0.95 },
    paint: { 'text-color': INK, 'text-halo-color': c.ground, 'text-halo-width': 2.2 }
  });
  return [...ground(c, 'plan'),
    { id: 'houses', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13, paint: { 'fill-color': c.block } },
    { ...roads('lanes', LANES, WHITE, px(0.35, 1.1, 3.4, 11)), minzoom: 11 }, roads('small', ['tertiary'], WHITE, px(1, 2.3, 6, 15)), roads('middle', ['secondary'], WHITE, px(1.6, 3.4, 8, 18)),
    roads('main edge', ['primary', 'trunk', 'motorway'], WHITE, px(2.8, 5.8, 13, 26)), roads('main', ['primary'], c.tone, px(1.1, 2.4, 7, 18)), roads('fast', ['trunk', 'motorway'], c.tone, px(1.9, 3.8, 9, 21)),
    roads('rail', ['rail', 'transit'], INK, px(0.8, 1.2, 2, 3)), roads('ties', ['rail', 'transit'], INK, px(2.8, 4.6, 7, 11), [0.25, 1.6]),
    { id: 'slow', source: 'slow', ...drawn(c.other, ['interpolate', ['linear'], ['get', 'f'], 0.35, small ? 5 : 6.5, 0.6, small ? 2.2 : 2.8]) },
    { id: 'others edge', source: 'others', ...drawn(WHITE, small ? 6 : 8) }, { id: 'others', source: 'others', ...drawn(INK, small ? 2.2 : 3, [2.2, 1.3]) },
    area('areas', ['suburb', 'town'], small ? 13 : 16, 0), area('quarters', ['quarter', 'neighbourhood'], small ? 11 : 12.5, 12.4)
  ];
}

const REAL = [[LANES, 6], [['tertiary'], 10], [['secondary'], 12], [['primary'], 14], [['trunk', 'motorway'], 15]];
/** The streets at their real width, for driving. hide: the streets of the trip, whose names are on the page. */
const street = (c, hide) => [...ground(c, 'street'),
  ...REAL.map(([k, w], i) => roads(`edge ${i}`, k, c.tone, metres(w + 1.3))), ...REAL.map(([k, w], i) => roads(`road ${i}`, k, WHITE, metres(w))),
  ...REAL.slice(1).map(([k], i) => roads(`dash ${i}`, k, c.mid, metres(0.45), [9, 13])),
  { id: 'names', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', filter: ['!', ['in', ['to-string', NAME], ['literal', hide]]], layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': NAME, 'text-font': ['NL Type'], 'text-size': 14, 'text-transform': 'lowercase' }, paint: { 'text-color': INK, 'text-halo-color': WHITE, 'text-halo-width': 2 } }
];

export const lines = (list) => ({ type: 'FeatureCollection', features: list.map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })) });

export const style = ({ colours: c, driving, small, slow, others, hide }) => ({
  version: 8,
  sky: { 'sky-color': c.tone, 'horizon-color': c.tone, 'fog-color': PAPER, 'sky-horizon-blend': 0, 'horizon-fog-blend': 0, 'fog-ground-blend': 1 },
  sources: { omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' }, slow: { type: 'geojson', data: slow }, others: { type: 'geojson', data: lines(others) } },
  layers: driving ? street(c, hide) : plan(c, small, hide)
});

/** Diagonal hatching for everything green. */
export function hatch(colour, view) {
  const n = view === 'street' ? 24 : 12, c = new OffscreenCanvas(n, n).getContext('2d');
  c.strokeStyle = colour; c.lineWidth = view === 'street' ? 2 : 1.7;
  for (let i = -1; i < 3; i++) { c.beginPath(); c.moveTo(i * n - 2, n + 2); c.lineTo((i + 1) * n + 2, -2); c.stroke(); }
  return [c.getImageData(0, 0, n, n), { pixelRatio: view === 'street' ? 2 : 1.4 }];
}
