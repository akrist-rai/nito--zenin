// Who gets which way: ambulances the quickest, everyone else the one that crowds the roads least.
import { allocate, Link } from '../../deployment-documentation/app/src/lib/allocation.js';
import { NONE, type Graph, type Spot } from './graph.ts';
import { drive, quickest, several, share, type Cost, type Way } from './search.ts';

export const WHO = ['ambulance', 'fire', 'cab', 'everyone'] as const;
export type Who = (typeof WHO)[number];
export const urgent = (who: Who) => who === 'ambulance' || who === 'fire';

/** Extra trips a road takes in five minutes before it is full. Assumed, not measured. */
export const ROOM: Record<string, number> = { motorway: 60, trunk: 40, primary: 30, secondary: 20, tertiary: 12, unclassified: 6, residential: 6, living_street: 6 };
const WINDOW = 300, KEEP = 180, DETOUR = 0.2, MANY = 2 ** 24;

type Trip = { who: Who; edges: number[]; times: number[] };

/** The trips under way. It lives in memory: a restarted server knows of none. */
export class Ledger {
  #trips = new Map<string, Trip>();
  #counts = new Map<number, number>();
  #kept = new Map<number, { trip: string; from: number; to: number }[]>();

  get size() { return this.#trips.size; }
  get keeping() { return this.#kept.size > 0; }
  #key(edge: number, at: number) { return Math.floor(at / WINDOW) * MANY + edge; }
  #add(trip: Trip, by: number) {
    trip.edges.forEach((e, i) => { const k = this.#key(e, trip.times[i]), n = (this.#counts.get(k) ?? 0) + by; if (n > 0) this.#counts.set(k, n); else this.#counts.delete(k); });
  }

  /** times: when each road is entered, and the end of the trip. keeps: its roads are kept clear. */
  start(g: Graph, way: Way, times: number[], who: Who, keeps = urgent(who)): string {
    const id = crypto.randomUUID(), trip = { who, edges: way.edges, times };
    this.#trips.set(id, trip); this.#add(trip, 1);
    if (keeps) way.edges.forEach((edge, i) => {
      for (const e of [edge, g.twin[edge]]) if (e !== NONE) this.#kept.set(e, [...(this.#kept.get(e) ?? []), { trip: id, from: times[i] - KEEP, to: times[i + 1] + KEEP }]);
    });
    return id;
  }

  stop(id: string): boolean {
    const trip = this.#trips.get(id);
    if (!trip) return false;
    this.#trips.delete(id); this.#add(trip, -1);
    if (urgent(trip.who)) for (const [e, list] of this.#kept) { const left = list.filter((k) => k.trip !== id); if (left.length) this.#kept.set(e, left); else this.#kept.delete(e); }
    return true;
  }

  /** Trips that ended ten minutes ago are dropped. */
  forget(now: number) { for (const [id, t] of this.#trips) if (t.times[t.times.length - 1] < now - 600) this.stop(id); }

  /** Trips that enter a road in the same five minutes, without the asker's own. */
  count(edge: number, at: number, own?: string): number {
    const n = this.#counts.get(this.#key(edge, at)) ?? 0, mine = own ? this.#trips.get(own) : undefined;
    return n - (mine ? mine.edges.filter((e, i) => e === edge && this.#key(e, mine.times[i]) === this.#key(edge, at)).length : 0);
  }

  /** Is an ambulance about to use this road while we are on it? */
  kept(edge: number, from: number, to: number): boolean { return this.#kept.get(edge)?.some((k) => from < k.to && to > k.from) ?? false; }
}

/** When each road of a way is entered, and when the way ends. */
export function enters(g: Graph, cost: Cost, way: Way, at: number): number[] {
  const out = [at];
  way.edges.forEach((e, i) => out.push(out[i] + cost(e, out[i]) * share(g, way, i)));
  return out;
}

type Ask = { start: Spot; end: Spot; at: number; who: Who; trip?: string; floor: number };
/** way: the one to take. best: the quickest. others: different ways to show beside it. cleared: the quickest is being kept for an ambulance. */
export type Pick = { way: Way; best: Way; others: Way[]; cleared: boolean };

export function pick(g: Graph, cost: Cost, ledger: Ledger, { start, end, at, who, trip, floor }: Ask): Pick | null {
  if (urgent(who)) {
    const [way, ...others] = several(g, cost, start, end, at, 4, floor);
    return way ? { way, best: way, others, cleared: false } : null;
  }
  const isKept = (e: number, t: number, seconds: number) => ledger.kept(e, t, t + seconds);
  /** Seconds spent on roads that are being kept clear. */
  const used = (way: Way) => { const t = enters(g, cost, way, at); return way.edges.reduce((s, e, i) => s + (ledger.kept(e, t[i], t[i + 1]) ? t[i + 1] - t[i] : 0), 0); };
  const busy = (way: Way) => { const t = enters(g, cost, way, at); return way.edges.map((e, i) => ledger.count(e, t[i], trip)); };
  // a kept road costs so much more that it is only taken when there is no other
  const away: Cost = ledger.keeping ? (e, t) => { const s = cost(e, t); return isKept(e, t, s) ? s * 8 + 120 : s; } : cost;
  const found = several(g, away, start, end, at, 7, floor);
  if (!found.length) return null;
  const ways = away === cost ? found : found.map((w) => ({ ...w, cost: drive(g, cost, w, at) }));
  const best = away === cost ? ways[0] : quickest(g, cost, start, end, at, floor)!;

  const least = Math.min(...ways.map(used)), clear = ways.filter((w) => used(w) <= least + 1), near = clear.filter((w) => w.cost <= best.cost * (1 + DETOUR));
  const fit = near.length ? near : [clear.reduce((a, b) => (b.cost < a.cost ? b : a))];
  const shown = (way: Way): Pick => ({ way, best: way.cost <= best.cost ? way : best, others: ways.filter((w) => w !== way), cleared: way.cost > best.cost && used(best) > used(way) + 1 });
  const first = fit.reduce((a, b) => (b.cost < a.cost ? b : a));
  if (fit.length === 1 || !busy(first).some(Boolean)) return shown(first); // an empty road is not crowded by one more

  const links: Record<string, Link> = {}, routes: Record<string, string[]> = {};
  fit.forEach((w, n) => {
    const t = enters(g, cost, w, at), on = busy(w);
    routes[n] = w.edges.flatMap((e, i) => {
      if (t[i + 1] <= t[i]) return [];
      links[`${n}:${i}`] = new Link(t[i + 1] - t[i], ROOM[g.header.kinds[g.kind[e]].replace('_link', '')] ?? 6, on[i]);
      return [`${n}:${i}`];
    });
  });
  const counts = allocate(links, [{ trips: 1, routes }], DETOUR).counts as Record<string, number>;
  return shown(fit[Number(Object.keys(counts).find((n) => counts[n]))]);
}

/** How this rule would share out some trips that all leave in the same five minutes, as a number for each way.
    It is told only what the page shows anyway, the roads of each way and its whole minutes, so it says nothing more about the speeds. */
export function crowd(g: Graph, ways: { edges: number[]; minutes: number }[], trips = 100): number[] {
  const links: Record<string, Link> = {}, routes: Record<string, string[]> = {};
  ways.forEach(({ edges, minutes }, n) => {
    const all = edges.reduce((s, e) => s + g.metres[e], 0) || 1;
    routes[n] = edges.filter((e) => g.metres[e] > 0).map((e) => { links[e] ??= new Link((g.metres[e] / all) * minutes * 60, ROOM[g.header.kinds[g.kind[e]].replace('_link', '')] ?? 6, 0); return String(e); });
  });
  const counts = allocate(links, [{ trips, routes }], DETOUR).counts as Record<string, number>;
  return ways.map((_, n) => counts[n]);
}
