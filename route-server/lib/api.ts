// What each address answers. Every error is one plain sentence for the page to show.
import { metres, missing, shape, steps, under } from './answer.ts';
import { buildings } from './buildings.ts';
import { cities, open, type City, type Place } from './city.ts';
import { freely, mode, seconds } from './flow.ts';
import { apart, line, nearest, type Point, type Spot } from './graph.ts';
import { believed, latest, next, slackOf, slots, suggest, times, known } from './leave.ts';
import { allowed, crew, online, steady } from './online.ts';
import { streets } from './roads.ts';
import { drive, quickest, type Way } from './search.ts';
import { Ledger, WHO, crowd, enters, pick, urgent, type Who } from './share.ts';

class Wrong extends Error { constructor(readonly status: number, words: string) { super(words); } }
type Offer = { city: string; way: Way; times: number[]; who: Who; keeps: boolean; made: number };
type Memory = { ledgers: Map<string, Ledger>; offers: Map<string, Offer>; given: Map<string, number> };
const memory: Memory = ((globalThis as any).__trips ??= { ledgers: new Map(), offers: new Map(), given: new Map() });

const HOSTS = /^(127\.0\.0\.1|localhost)(:\d+)?$/, clock = () => Date.now() / 1000;
/** The speeds are private, so only pages opened on this machine are answered, or anyone when the server is built for that, see online.ts.
    keep: the answer is the same for everyone and for a long time. */
const answer = (work: (r: Request, url: URL) => Promise<unknown>, keep = false) => async (r: Request): Promise<Response> => {
  try {
    const url = new URL(r.url);
    if (!online() && !HOSTS.test(r.headers.get('host') ?? url.host)) throw new Wrong(403, 'This server only answers this computer.');
    const out = await work(r, url), headers = { 'cache-control': keep && online() ? 'public, max-age=86400, s-maxage=2592000' : 'no-store' };
    if (!(out instanceof Uint8Array)) return Response.json(out, { headers });
    return new Response(out as Uint8Array<ArrayBuffer>, { headers: { ...headers, 'content-type': 'application/octet-stream' } });
  } catch (error) {
    if (error instanceof Wrong) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: 'The route server ran into a problem.' }, { status: 500 });
  }
};
const body = async (r: Request): Promise<any> => { const b = await r.json().catch(() => null); if (!b || typeof b !== 'object') throw new Wrong(400, 'The question could not be read.'); return b; };
async function find(name: unknown): Promise<City> {
  const city = typeof name === 'string' ? await open(name) : null;
  if (!city) throw new Wrong(503, 'There is no street file for this city yet.');
  return city;
}
const point = (p: unknown): p is Point => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && Number.isFinite(v));
function place({ g }: City, p: unknown, which: 'start' | 'end'): Spot {
  if (!point(p)) throw new Wrong(400, `The ${which} is missing.`);
  const at = nearest(g, p[0], p[1]);
  if (!at) throw new Wrong(400, `The ${which} is more than 500 m from any street in this city.`);
  return at;
}
const ledger = (city: string) => { let l = memory.ledgers.get(city); if (!l) memory.ledgers.set(city, (l = new Ledger())); return l; };
const minutes = (s: number) => Math.max(1, Math.round(s / 60)), km = (m: number) => Math.round(m / 100) / 10;
const FLOOR = 3.6 / 70; // no street is faster than 70 km/h

export const route = answer(async (r) => {
  if (online() && !allowed(r.headers.get('x-real-ip') ?? '', clock())) throw new Wrong(429, 'That is a lot of questions. Try again in a minute.');
  const q = await body(r), city = await find(q.city), { g, flow } = city, now = clock();
  if (!WHO.includes(q.who)) throw new Wrong(400, 'Say who is driving.');
  const who = q.who as Who, start = place(city, q.from, 'start'), end = place(city, q.to, 'end');
  if (apart([start.lon, start.lat], [end.lon, end.lat]) < 20) throw new Wrong(400, 'The start and the end are the same place.');
  const cost = seconds(g, flow, now), trips = ledger(q.city);
  trips.forget(now);
  const found = pick(g, cost, trips, { start, end, at: now, who, trip: typeof q.trip === 'string' ? q.trip : undefined, floor: FLOOR });
  if (!found) throw new Wrong(404, 'No way was found between these two places.');
  const { way, best, others, cleared } = found, short = quickest(g, (e) => g.metres[e], start, end, 0, 1)!, times = enters(g, cost, way, now);
  for (const [id, o] of memory.offers) if (o.made < now - 1800) memory.offers.delete(id);
  const offer = crypto.randomUUID(), keeps = urgent(who) && (!online() || crew(q.crew));
  // Online the server runs in several copies that share no memory: a trip can be asked for and started in one question, so that no other copy has to know of it.
  let trip: string | undefined;
  if (q.go === true) { if (typeof q.trip === 'string') trips.stop(q.trip); trip = trips.start(g, way, times, who, keeps); }
  else memory.offers.set(offer, { city: q.city, way, times, who, keeps, made: now });
  const { first, line, clock: exact } = shape(g, way, times), sum = (w: Way, s = w.cost) => ({ minutes: minutes(s), km: km(metres(g, w)) });
  const beside = others.slice(0, 3), shown = [way, ...beside];
  // a hundred drivers who leave now: nobody is sent along a road that is being kept clear, unless every way has one
  const shut = shown.map((w) => { const t = w === way ? times : enters(g, cost, w, now); return !urgent(who) && w.edges.some((e, i) => trips.kept(e, t[i], t[i + 1])); }), free = shown.filter((_, n) => !shut[n]), go = free.length ? free : [way];
  const part = urgent(who) ? [] : crowd(g, go.map((w) => ({ edges: w.edges, minutes: minutes(w.cost) }))), hundred = (w: Way) => (urgent(who) ? {} : { cars: part[go.indexOf(w)] ?? 0 });
  return {
    offer, ...(trip && { trip }), who, keeps, steady: online(), ...sum(way), line, clock: online() ? steady(line, minutes(way.cost) * 60) : exact, steps: steps(g, way).map((s) => ({ ...s, metres: Math.round(s.metres), at: Math.round(s.at) })), road: under(g, way, first),
    quickest: sum(best), shortest: sum(short, drive(g, cost, short, now)), cleared, avoided: way === best ? [] : missing(g, best, way),
    ...hundred(way), others: beside.map((w, n) => ({ ...sum(w), ...hundred(w), ...(shut[n + 1] && { kept: true }), line: shape(g, w, enters(g, cost, w, now)).line })),
    readings: { at: flow?.readings ?? null, mode: mode(flow, now) }
  };
});

/** The same trip at other times: how long it takes, and when to leave. With after, a time like 18:00, the times from then on. With by, the latest time to leave.
    Online the steps are wider and it counts as four questions, because it says more about the speeds than one route does. */
export const when = answer(async (r) => {
  const from = r.headers.get('x-real-ip') ?? '', now = clock();
  if (online()) for (let n = 0; n < 4; n++) if (!allowed(from, now)) throw new Wrong(429, 'That is a lot of questions. Try again in a minute.');
  const q = await body(r), city = await find(q.city), { g, flow } = city, start = place(city, q.from, 'start'), end = place(city, q.to, 'end');
  if (!flow) throw new Wrong(404, 'There are no readings for this city yet.');
  if (apart([start.lon, start.lat], [end.lon, end.lat]) < 3000) throw new Wrong(400, 'This trip is too short for the time to matter.');
  const cost = seconds(g, flow, now);
  if (q.by !== undefined) {
    const by = next(q.by, now); if (!by) throw new Wrong(400, 'Say the time like 09:30.');
    const s = latest(g, cost, start, end, by, slackOf(q.city), FLOOR); if (!s) throw new Wrong(404, 'No way was found between these two places.');
    const late = s.at < now, go = late ? slots(g, cost, start, end, [now], FLOOR)[0] : s;
    return { by, at: go.at, minutes: minutes(go.cost), late, there: go.at + go.cost, thin: !known(go.at) };
  }
  const free = q.after === undefined ? now : next(q.after, now); if (!free) throw new Wrong(400, 'Say the time like 18:00.');
  const all = slots(g, cost, start, end, times(free, online() ? 1800 : 900), FLOOR), [first] = all;
  if (!first) throw new Wrong(404, 'No way was found between these two places.');
  for (const k of memory.given.keys()) if (Number(k.split('|')[1]) < now) memory.given.delete(k);
  const key = (at: number) => `${q.city}|${at}`, best = suggest(all, (at) => memory.given.get(key(at)) ?? 0);
  if (best) memory.given.set(key(best.at), (memory.given.get(key(best.at)) ?? 0) + 1);
  const shown = all.map((s) => ({ at: s.at, minutes: minutes(believed(first, s)) })), mine = best && shown[all.indexOf(best)];
  return { slots: shown, now: free === now, best: mine && { ...mine, saves: shown[0].minutes - mine.minutes } };
});

export const start = answer(async (r) => {
  const q = await body(r), o = memory.offers.get(q.offer);
  if (!o) throw new Wrong(404, 'This route is too old. Ask again.');
  const { g } = await find(o.city), trips = ledger(o.city);
  if (typeof q.trip === 'string') trips.stop(q.trip);
  memory.offers.delete(q.offer);
  const late = clock() - o.made; // the trip starts now, not when it was asked for
  return { trip: trips.start(g, o.way, o.times.map((t) => t + late), o.who, o.keeps) };
});

export const stop = answer(async (r) => { const { trip } = await body(r); return { stopped: [...memory.ledgers.values()].some((l) => l.stop(trip)) }; });

const KINDS = ['landmark', 'area', 'neighbourhood', 'station', 'bus station', 'hospital', 'mall', 'college', 'fire station', 'street'];
export const search = answer(async (_, url) => {
  const { g, places } = await find(url.searchParams.get('city')), read = (k: string) => { const p = url.searchParams.get(k)?.split(',').map(Number); return point(p) ? p : null; };
  const at = read('at');
  if (at) { const s = nearest(g, ...at); return s ? [[g.header.names[g.name[s.edge]].split(';')[0] || 'a street without a name', 'street', ...at, '']] : []; }
  const words = (url.searchParams.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean), first = url.searchParams.get('who') === 'ambulance', near = read('near');
  if (!words.length && !(first && near)) return [];
  const whole = words.join(' '), found: { p: Place; rank: number; far: number }[] = [];
  for (const p of places) {
    const name = p[0].toLowerCase();
    if (words.length ? !words.every((w) => name.includes(w)) : p[1] !== 'hospital') continue;
    const fit = !words.length || name === whole ? 0 : name.startsWith(whole) ? 1 : words.every((w) => (' ' + name).includes(' ' + w)) ? 2 : 3;
    found.push({ p, rank: (first && p[1] === 'hospital' ? 0 : 1000) + fit * 100 + (words.length ? KINDS.indexOf(p[1]) : 0), far: near ? apart(near, [p[2], p[3]]) : name.length });
  }
  const seen = new Set<string>();
  return found.sort((a, b) => a.rank - b.rank || a.far - b.far).map((f) => f.p).filter((p) => { const k = `${p[0]}|${p[4]}`; return !seen.has(k) && seen.add(k); }).slice(0, 8);
});

export const status = answer(async () => {
  const out: Record<string, { at: number | null; mode: string }> = {};
  for (const name of await cities()) { const { flow } = (await open(name))!; out[name] = { at: flow?.readings ?? null, mode: mode(flow, clock()) }; }
  return out;
});

/** The buildings of one map tile, as a file for the page to read. */
export const houses = answer(async (_, url) => {
  const file = await buildings(url.searchParams.get('city'), url.searchParams.get('tile'));
  if (!file) throw new Wrong(404, 'There are no buildings here.');
  return file;
}, true);

/** The streets of one map tile, to draw them as they are. */
export const roads = answer(async (_, url) => {
  const { g } = await find(url.searchParams.get('city')), name = url.searchParams.get('tile') ?? '';
  if (!/^\d{1,6}-\d{1,6}$/.test(name)) throw new Wrong(400, 'Say which tile.');
  return streets(g, name);
}, true);

/** Streets with a bus reading that flow at under 60% of their free speed, as lines for the map. They are measured, so strangers get none. */
export const slow = answer(async (_, url) => {
  const { g, flow } = await find(url.searchParams.get('city')), now = clock(), features: unknown[] = [];
  if (flow && !online()) for (let e = 0; e < g.header.edges; e++) {
    if (flow.row[e] < flow.measured) continue;
    const f = freely(flow, e, now, mode(flow, now) === 'forecast');
    if (f < 0.6) features.push({ type: 'Feature', properties: { f: Math.round(f * 100) / 100 }, geometry: { type: 'LineString', coordinates: line(g, e).map((p) => p.map((v) => Math.round(v * 1e5) / 1e5)) } });
  }
  return { type: 'FeatureCollection', features };
});
