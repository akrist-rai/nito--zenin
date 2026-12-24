// The street map in the inks of the posters. Two inks a page: the city in one, the slow roads in the other.
export const PAPER = '#F0EDE3', INK = '#141414', YELLOW = '#DDEB3A', WHITE = '#FDFDFB', BLUE = '#0B4FD9', RED = '#E5362B';
/** The inks of a page. paper and ink: names and lanes. air: what is far away. */
const DAY = { paper: WHITE, ink: INK, lane: WHITE, air: PAPER }, NIGHT = { paper: '#F0EDE3', ink: '#F0EDE3', air: '#10152B', night: true };
export const look = (urgent, night = false) => night
  ? urgent
    ? { ...NIGHT, name: 'red night', tone: '#FF6B57', other: '#6F9BFF', ground: '#2A0D12', block: '#45161B', mid: '#5A1D22', dark: '#1B070B', lane: '#71272C', water: '#150509', sky: '#0A0C1E' }
    : { ...NIGHT, name: 'blue night', tone: '#6F9BFF', other: '#FF6B57', ground: '#0F1838', block: '#1B2857', mid: '#23326B', dark: '#0A1028', lane: '#33447F', water: '#070C20', sky: '#070B1E' }
  : urgent
    ? { ...DAY, name: 'red', tone: RED, other: BLUE, ground: '#F4C6BC', block: '#ECA99C', mid: '#F2AFA3', dark: '#DE5A4B', water: RED, sky: RED }
    : { ...DAY, name: 'blue', tone: BLUE, other: RED, ground: '#C2D1F3', block: '#A5BBEC', mid: '#A9BFEF', dark: '#4F79DF', water: BLUE, sky: BLUE };
/** The colour of what is far away on the drive. */
export const air = (night, wet) => (night ? (wet ? '#141A2C' : '#10152B') : wet ? '#C3C9CE' : PAPER);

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
  { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': c.water } }
];

/** The city from above at a slant, for choosing a way. hide: names that already stand on the map as signs. */
function plan(c, small, hide) {
  const area = (id, classes, size, from) => ({
    id, type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: from, filter: ['all', ['match', ['get', 'class'], classes, true, false], ['!', ['in', ['downcase', ['to-string', NAME]], ['literal', hide]]]],
    layout: { 'text-field': SHORT, 'text-font': ['NL Grot'], 'text-size': size, 'text-transform': 'lowercase', 'text-letter-spacing': -0.03, 'text-padding': 9, 'text-max-width': 7, 'text-line-height': 0.95 },
    paint: { 'text-color': c.ink, 'text-halo-color': c.ground, 'text-halo-width': 2.2 }
  });
  return [...ground(c, 'plan'),
    { id: 'houses', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13, paint: { 'fill-color': c.block } },
    { ...roads('lanes', LANES, c.lane, px(0.35, 1.1, 3.4, 11)), minzoom: 11 }, roads('small', ['tertiary'], c.lane, px(1, 2.3, 6, 15)), roads('middle', ['secondary'], c.lane, px(1.6, 3.4, 8, 18)),
    roads('main edge', ['primary', 'trunk', 'motorway'], c.lane, px(2.8, 5.8, 13, 26)), roads('main', ['primary'], c.tone, px(1.1, 2.4, 7, 18)), roads('fast', ['trunk', 'motorway'], c.tone, px(1.9, 3.8, 9, 21)),
    roads('rail', ['rail', 'transit'], c.ink, px(0.8, 1.2, 2, 3)), roads('ties', ['rail', 'transit'], c.ink, px(2.8, 4.6, 7, 11), [0.25, 1.6]),
    { id: 'slow', source: 'slow', ...drawn(c.other, ['interpolate', ['linear'], ['get', 'f'], 0.35, small ? 5 : 6.5, 0.6, small ? 2.2 : 2.8]) },
    { id: 'others edge', source: 'others', ...drawn(c.night ? c.ground : WHITE, small ? 6 : 8) }, { id: 'others', source: 'others', ...drawn(c.ink, small ? 2.2 : 3, [2.2, 1.3]) },
    area('areas', ['suburb', 'town'], small ? 13 : 16, 0), area('quarters', ['quarter', 'neighbourhood'], small ? 11 : 12.5, 12.4)
  ];
}

/** The ground of the drive, in the colours of the place and not of the page. The streets are drawn by three.js between the paths and the names, see roads.js. hide: the streets of the trip, whose names are on the page. */
const LAND = { name: 'land', water: '#8FB9CE', ground: '#E7E0D1', paths: ['#BDB6A8', '#D3CCBE'] }, DARK = { name: 'dark', water: '#0B1226', ground: '#252A3E', paths: ['#1B1F31', '#2D3349'] };
const street = (hide, land) => [...ground(land, 'street'),
  ...['edge', 'road'].map((k, i) => ({ ...roads(`path ${k}`, ['service', 'track'], land.paths[i], metres(i ? 3.2 : 3.9)), minzoom: 14 })),
  { id: 'names', type: 'symbol', source: 'roads', filter: ['all', ['>', ['length', ['get', 'n']], 0], ['!', ['in', ['get', 'n'], ['literal', hide]]]], layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': ['get', 'n'], 'text-font': ['NL Grot'], 'text-size': 13, 'text-transform': 'lowercase', 'text-letter-spacing': 0.02 }, paint: { 'text-color': '#FFFFFF', 'text-halo-color': '#71747C', 'text-halo-width': 1.4 } }
];

export const lines = (list) => ({ type: 'FeatureCollection', features: list.map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })) });

export const style = ({ colours: c, driving, small, slow, others, hide, far = c.air }) => ({
  version: 8,
  sky: { 'sky-color': c.sky, 'horizon-color': c.sky, 'fog-color': far, 'sky-horizon-blend': 0, 'horizon-fog-blend': 0, 'fog-ground-blend': 1 },
  sources: { omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' }, slow: { type: 'geojson', data: slow }, others: { type: 'geojson', data: lines(others) }, ...(driving && { roads: { type: 'geojson', data: lines([]) } }) },
  layers: driving ? street(hide, c.night ? DARK : LAND) : plan(c, small, hide)
});

/** Diagonal hatching for everything green. under: the colour between the lines. */
export function hatch(colour, view, under) {
  const n = view === 'street' ? 24 : 12, c = new OffscreenCanvas(n, n).getContext('2d');
  if (under) { c.fillStyle = under; c.fillRect(0, 0, n, n); }
  c.strokeStyle = colour; c.lineWidth = view === 'street' ? 2 : 1.7;
  for (let i = -1; i < 3; i++) { c.beginPath(); c.moveTo(i * n - 2, n + 2); c.lineTo((i + 1) * n + 2, -2); c.stroke(); }
  return [c.getImageData(0, 0, n, n), { pixelRatio: view === 'street' ? 2 : 1.4 }];
}
