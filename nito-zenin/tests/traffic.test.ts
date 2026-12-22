// The guide's page list, and the legacy traffic simulator that the old guide shipped with.
// The simulator sources are kept in reference/legacy (see its README); only the lib/ part is code, and only these tests run it.
import {expect, test} from 'bun:test';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {site} from './helpers';
const legacy = (p: string) => resolve(site, p);

const sim = await import(legacy('reference/legacy/lib/simulation.ts'));
const roads = await import(legacy('reference/legacy/lib/roads.ts'));
const {simulate, defaults, clock, last, scenarios, levels, level, exportData, readRun, runPath} = sim;
const {networkFor, cities} = roads;
const morning = simulate(defaults);

test('All 60 illustrative sections have positions in the LA region', () => {
  const {sections, routes} = networkFor('los-angeles');
  expect(sections.length).toBe(60);
  expect(routes.length).toBe(11);
  for (const section of sections) {
    const [lon, lat] = section.geo;
    expect(lon > -118.7 && lon < -117.9 && lat > 33.8 && lat < 34.25).toBe(true);
    expect(section.miles > 0 && !section.path.includes('NaN')).toBe(true);
  }
});
test('Scenario playback is repeatable and the clock covers exactly six hours', () => {
  expect(simulate(defaults)).toEqual(morning);
  expect(morning.length).toBe(73);
  expect(clock(0, 0)).toBe('6:00 AM');
  expect(clock(0, last)).toBe('12:00 PM');
  expect(clock(2, 30)).toBe('5:30 PM');
  expect(clock(2, last)).toBe('9:00 PM');
});
test('More demand cannot increase modeled speeds, even with a closure', () => {
  for (const city of cities) for (const [scenario] of scenarios.entries()) {
    const light = simulate({city, scenario, demand: 50, incident: 2});
    const heavy = simulate({city, scenario, demand: 150, incident: 2});
    heavy.forEach(({speeds, avg, congested}: {speeds: number[]; avg: number; congested: number}, t: number) => {
      expect(speeds.every((v, i) => v >= 3 && v <= light[t].speeds[i] && v <= 66)).toBe(true);
      expect(avg).toBe(speeds.reduce((a, b) => a + b, 0) / 60);
      expect(congested).toBe(speeds.filter((v) => v < (city === 'los-angeles' ? 35 : 30)).length);
    });
  }
});
test('The published worked examples match the model and the queue clears', () => {
  const incident = simulate({...defaults, incident: 1});
  const increased = simulate({...defaults, demand: 120});
  expect(morning[24].avg.toFixed(1)).toBe('33.2');
  expect(morning[24].congested).toBe(21);
  expect(increased[24].avg.toFixed(1)).toBe('21.9');
  expect(increased[24].congested).toBe(47);
  expect(incident.slice(0, 16)).toEqual(morning.slice(0, 16));
  expect([24, 28, 36, 43].map((t) => incident[t].speeds[1].toFixed(1))).toEqual(['4.0', '21.4', '43.2', '48.8']);
  expect(incident[24].speeds[0]).toBeLessThan(morning[24].speeds[0]);
  expect(incident[24].speeds[10]).toBe(morning[24].speeds[10]);
  expect(incident[last]).toEqual(morning[last]);
});
test('The legend and CSV are consistent for every exported row', () => {
  expect([10, 20, 35, 50].map((v) => level(v, 'los-angeles'))).toEqual([3, 2, 1, 0]);
  expect([10, 15, 30, 45].map((v) => level(v, 'bengaluru'))).toEqual([3, 2, 1, 0]);
  for (const city of cities) {
    const settings = {...defaults, city, incident: 1};
    const series = simulate(settings);
    const [header, ...rows] = exportData(settings, series).trim().split('\r\n');
    expect(header.includes(city === 'los-angeles' ? 'speed_mph' : 'speed_kmh')).toBe(true);
    expect(rows.length).toBe(4380);
    expect(rows.filter((r: string) => r.includes(',true,')).length).toBe(12);
    rows.forEach((r: string, i: number) => {
      const cols = r.split(','), v = series[Math.floor(i / 60)].speeds[i % 60];
      expect(cols.length).toBe(header.split(',').length);
      expect(cols[0]).toBe(networkFor(city).name);
      expect(cols[9]).toBe(networkFor(city).sections[i % 60].name);
      expect(cols[12]).toBe(v.toFixed(3));
      expect(cols[13]).toBe(levels[level(v, city)]);
    });
  }
});
test('The saved forecast is ordered and the published example is reproducible', () => {
  const data = JSON.parse(readFileSync(legacy('reference/legacy/lib/demo-snapshot.json'), 'utf8'));
  expect(new Set(data.sensor_ids).size).toBe(60);
  for (const key of ['lower', 'history', 'point', 'upper']) {
    expect(data[key].length).toBe(12);
    expect(data[key].every((row: number[]) => row.length === 60 && row.every(Number.isFinite))).toBe(true);
  }
  data.point.forEach((row: number[], t: number) => row.forEach((v, i) => expect(data.lower[t][i] <= v && v <= data.upper[t][i]).toBe(true)));
  expect(data.point[5][22]).toBe(37.87);
  expect(data.point[0][0]).toBe(43.97);
});
test('Only the listed guides, their generated inputs and public assets ship', () => {
  const guides = ['index', 'big-picture', 'scoreboard', 'program-map', 'request-lifecycle', 'allocator', 'detector', 'model-ladder', 'herding', 'how-we-collect-city-data', 'data-schema', 'api-reference', 'route-lab', 'inference-cost', 'evidence', 'reproduce', 'why-we-built-it', 'roadmap', 'decision-log', 'math', 'glossary', 'privacy'].map((s) => s + '.md');
  const at = (p: string) => resolve(site, p);
  // data/ and generated/ hold the inputs of the generated pages (see src/lib/generated.ts).
  expect(readdirSync(at('content')).sort()).toEqual([...guides, 'data', 'generated'].sort());
  expect(readdirSync(at('content/generated'))).toEqual(['decision.md']);
  expect(readdirSync(at('content/data')).sort()).toEqual(['charts', 'collection-log.json', 'data-status.json', 'decision-kinds.json', 'decision-themes.json', 'numbers.json', 'technical']);
  expect(readdirSync(at('content/data/charts')).every((f) => f.endsWith('.json'))).toBe(true);
  expect(existsSync(at('static/learning'))).toBe(false);
  // The guide documents the training-data path and the planner API (D59), but never an account name, a private
  // repository or a machine path, and links only to its own pages.
  // The header and footer live in src/lib/site.ts and the Svelte components; the home page is content/index.md.
  for (const file of [...guides.map((name) => at('content/' + name)), at('src/lib/site.ts'), at('src/lib/components/Nav.svelte'), at('src/lib/components/Footer.svelte')]) {
    const src = readFileSync(file, 'utf8');
    expect(src, file).not.toMatch(/learning\/|akrist|nito-zenin-collector|\/run\/media|\/home\/|@gmail/i);
    for (const [, slug] of src.matchAll(/\/docs\/([\w-]+)/g)) expect(guides.includes(slug + '.md'), slug).toBe(true);
  }
});

test('Seven Indian cities have unique street networks, artwork, units and traffic', () => {
  const citiesInIndia = cities.filter((c: string) => c !== 'los-angeles');
  expect(citiesInIndia.length).toBe(7);
  const speeds = new Set<number>(), paths = new Set<string>();
  const guide = readFileSync(legacy('reference/articles/cities.md'), 'utf8');
  for (const city of citiesInIndia) {
    const {sections, routes, unit} = networkFor(city);
    expect(unit).toBe('km/h');
    expect(sections.length).toBe(60);
    expect(routes.length).toBe(10);
    expect(guide.includes(routes[0].name)).toBe(true);
    // The planner's overview image (served by web/server.py at /api/<city>/base) is the day one; the night artwork was dropped as unread.
    expect(existsSync(resolve(site, 'static/maps/' + city + '-day.webp'))).toBe(true);
    for (const section of sections) {
      const [lon, lat] = section.geo;
      expect(lon > 72 && lon < 89 && lat > 12 && lat < 29).toBe(true);
      expect(section.miles > 0 && !section.path.includes('NaN')).toBe(true);
    }
    speeds.add(simulate({...defaults, city})[24].avg);
    paths.add(sections[0].path);
  }
  expect(paths.size).toBe(7);
  expect(speeds.size).toBe(7);
});

test('Reopen a simulation at the same clock time, with its closure and focused sensor', () => {
  for (const city of cities) for (const [scenario] of scenarios.entries()) {
    const settings = {city, scenario, demand: 115, incident: 59};
    const saved = new URL(runPath(settings, 0, 1), 'http://localhost');
    expect(readRun(saved.search)).toEqual({settings, t: 0, selected: 1});
  }
  expect(readRun('').settings.city).toBe('bengaluru');
  expect(readRun('?closure=2&step=28')).toEqual({settings: {...defaults, city: 'los-angeles', incident: 1}, t: 28, selected: 1});
  expect(readRun('?city=bad&scenario=4&step=999&closure=-1&demand=53&section=abc')).toEqual({settings: defaults, t: 24, selected: -1});
});
