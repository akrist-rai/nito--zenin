// The Route lab's replay settings and its in-browser fallback.
//
// The exact replay runs in Python (controllers/replay.py, served at /api/coordination/replay). When that service is
// down, the lab runs this TypeScript port of the same model instead, and says so. It is the same network, the same
// five policies, the same allocator and the same monitors, but a different random-number generator (Python's
// Mersenne Twister is not reproduced), so a seed gives a different draw here than in Python and the figures are
// approximate. The numbers quoted across the guide always come from the Python service.

export type ReplayEvent = 'delay' | 'shift' | 'none';
export type ReplaySettings = {event: ReplayEvent; demand: number; seed: number; step: number};

// Only synthetic settings travel in a replay link. Ignore unknown or invalid values.
export function replaySettings(search: string): ReplaySettings {
  const params = new URLSearchParams(search);
  const event = params.get('event');
  const integer = (name: string, max: number, fallback: number) => {
    const value = params.get(name);
    return value !== null && /^\d+$/.test(value) && Number(value) <= max ? Number(value) : fallback;
  };
  return {
    event: event === 'delay' || event === 'none' || event === 'shift' ? event : 'delay',
    demand: integer('demand', 120, 36),
    seed: integer('seed', 9999, 7),
    step: integer('step', 35, 13),
  };
}

export type ReplayWindow = {
  elapsed_s: number; event: boolean; background: Record<string, number>; share: number; reference: number | null;
  alert: boolean | null; wait_s: number; predicted_s: number; incident_s: number;
};
export type PolicyHistory = {counts: Record<string, number>; usage: Record<string, number>; minutes: number};
export type PolicyResult = {
  minutes: number; other_minutes: number; peak: number; counts: Record<string, number>;
  overflow_trips: number | null; history: PolicyHistory[];
};
export type WaitModel = {
  period_s: number | null; waits: number[]; typical_s: number; validation_mae_s: number; baseline_mae_s: number;
  replay_mae_s: number; typical_mae_s: number;
};
export type ReplayResult = {
  scope: string; seed: number; demand: number; event: ReplayEvent; windows: ReplayWindow[];
  capacity: Record<string, number>; policies: Record<string, PolicyResult>; window_s: number;
  detection_s: number | null; false_alert_windows: number; model: WaitModel;
  /** True only for the in-browser fallback. */
  approximate?: boolean;
};

// ---------- the model (controllers/replay.py, coordination.py, patterns.py, baselines.py) ----------

const ROUTES: Record<string, string[]> = {A: ['A', 'J'], B: ['B'], C: ['C'], D: ['D', 'J'], E: ['E']};
const SECONDS: Record<string, number> = {A: 65, B: 80, C: 110, D: 75, E: 115, J: 25};
const CAPACITY: Record<string, number> = {A: 36, B: 34, C: 37, D: 32, E: 30, J: 48};
const POLICIES = ['fastest', 'logit', 'split', 'periodic', 'coordinated'] as const;
const STEP_S = 30;
const START = 12, END = 24, STEPS = 36;

type Link = {seconds: number; capacity: number; background: number; residual: number; caution: number};
const time = (l: Link, added: number) => l.seconds * (1 + 0.35 * ((l.background + l.residual + added) / l.capacity) ** 2);
const marginal = (l: Link, added: number) => {
  const trips = l.background + added;
  return (trips + 1) * time(l, added + 1) - trips * time(l, added);
};
type Batch = {trips: number; routes: Record<string, string[]>};

function allocate(links: Record<string, Link>, batches: Batch[], detour = 0.2) {
  const counts: Record<string, number> = {};
  for (const b of batches) for (const name of Object.keys(b.routes)) counts[name] = 0;
  const loads: Record<string, number> = {};
  let overflow = 0;
  const score = (path: string[]): [number, number, number] => {
    let excess = 0, marg = 0, eta = 0;
    for (const key of path) {
      const road = links[key], added = loads[key] ?? 0;
      const spare = road.capacity - road.background - road.residual - added;
      excess += Math.min(1, Math.max(0, 1 - spare));
      eta += time(road, added + 1) + road.caution;
      marg += marginal(road, added) + road.caution;
    }
    return [excess, marg, eta];
  };
  const rounds = Math.max(0, ...batches.map((b) => b.trips));
  // Interleave cohorts so one large origin cannot take all the headroom first.
  for (let i = 0; i < rounds; i++) {
    for (const batch of batches) {
      if (i >= batch.trips) continue;
      const scores = Object.entries(batch.routes).map(([n, path]) => [n, score(path)] as const);
      const limit = Math.min(...scores.map(([, v]) => v[2])) * (1 + detour);
      const eligible = scores.filter(([, v]) => v[2] <= limit);
      const [name, best] = eligible.reduce((a, b) => {
        for (let k = 0; k < 3; k++) if (a[1][k] !== b[1][k]) return a[1][k] < b[1][k] ? a : b;
        return a[0] <= b[0] ? a : b;
      });
      counts[name]++;
      for (const key of batch.routes[name]) loads[key] = (loads[key] ?? 0) + 1;
      overflow += best[0] > 0 ? 1 : 0;
    }
  }
  return {counts, loads, overflow_trips: overflow};
}

const networkSeconds = (links: Record<string, Link>, loads: Record<string, number>) =>
  Object.entries(links).reduce((sum, [key, road]) => sum + (road.background + (loads[key] ?? 0)) * time(road, loads[key] ?? 0), 0);

// Independent riders: share(r) = softmax(-eta[r] / theta), largest-remainder rounding so the total is exact.
function logitCounts(trips: number, times: Record<string, number>, theta: number): Record<string, number> {
  const names = Object.keys(times);
  const fastest = Math.min(...Object.values(times));
  const weights = names.map((n) => Math.exp(-(times[n] - fastest) / theta));
  const scale = trips / weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => w * scale);
  const counts = exact.map(Math.floor);
  const leftover = trips - counts.reduce((a, b) => a + b, 0);
  const byRemainder = names.map((_, i) => i).sort((a, b) => counts[a] - exact[a] - (counts[b] - exact[b]) || a - b);
  for (const i of byRemainder.slice(0, leftover)) counts[i]++;
  return Object.fromEntries(names.map((n, i) => [n, counts[i]]));
}

// ---------- seeded randomness (mulberry32; Python's generator is not reproduced) ----------

function rng(seed: number) {
  let a = (seed * 2654435761 + 0x9e3779b9) >>> 0;
  const random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    random,
    int: (lo: number, hi: number) => lo + Math.floor(random() * (hi - lo + 1)), // inclusive, like randint
    below: (n: number) => Math.floor(random() * n),
    gauss: (mu: number, sigma: number) => {
      const u = 1 - random(), v = random();
      return mu + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    choices: (letters: string, weights: number[], k: number) => {
      const total = weights.reduce((a, b) => a + b, 0);
      return Array.from({length: k}, () => {
        let x = random() * total;
        for (let i = 0; i < weights.length; i++) { x -= weights[i]; if (x < 0) return letters[i]; }
        return letters[letters.length - 1];
      });
    },
    // k distinct integers from lo..hi-1
    sample: (lo: number, hi: number, k: number) => {
      const pool = Array.from({length: hi - lo}, (_, i) => lo + i);
      for (let i = 0; i < k; i++) {
        const j = i + Math.floor(random() * (pool.length - i));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      return pool.slice(0, k);
    },
  };
}

const mod = (a: number, n: number) => ((a % n) + n) % n;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const mae = (y: number[], p: number[]) => mean(y.map((v, i) => Math.abs(v - p[i])));

type WaitProfile = {period_s: number | null; waits: number[]; typical_s: number; validation_mae_s: number; baseline_mae_s: number};
const predict = (p: WaitProfile, arrival: number) => (p.period_s === null ? p.waits[0] : p.waits[Math.floor(mod(arrival, p.period_s) / 5)]);

// Search candidate cycles on an early block. Select on later arrivals only.
function learnWait(t: number[], y: number[]): WaitProfile {
  const cut = Math.floor((y.length * 3) / 4);
  const typical = median(y.slice(0, cut));
  const baseline = mae(y.slice(cut), y.slice(cut).map(() => typical));
  let best: WaitProfile = {period_s: null, waits: [typical], typical_s: typical, validation_mae_s: baseline, baseline_mae_s: baseline};
  for (let period = 40; period <= 150; period += 5) {
    const bins = t.map((x) => Math.floor(mod(x, period) / 5));
    const size = period / 5;
    const seen = new Array<number>(size).fill(0);
    for (const b of bins.slice(0, cut)) seen[b]++;
    if (Math.min(...seen) < 3) continue;
    const profile = Array.from({length: size}, (_, i) => median(y.slice(0, cut).filter((_v, j) => bins[j] === i)));
    const error = mae(y.slice(cut), bins.slice(cut).map((b) => profile[b]));
    if (error < Math.min(best.validation_mae_s, 0.85 * baseline)) best = {period_s: period, waits: profile, typical_s: typical, validation_mae_s: error, baseline_mae_s: baseline};
  }
  return best;
}

// Monitor an independent reference cohort. Never feed back our own diversions.
class ShareMonitor {
  expected: number | null = null;
  samples = 0; lows = 0; recoveries = 0; alert = false;
  observe(chosen: number, total: number): boolean | null {
    if (total < 20) { this.lows = this.recoveries = 0; return null; }
    const share = chosen / total;
    if (this.expected === null) this.expected = share;
    const low = this.samples >= 6 && this.expected >= 0.15 && share < this.expected * 0.45;
    this.lows = low ? this.lows + 1 : 0;
    this.recoveries = share >= this.expected * 0.75 ? this.recoveries + 1 : 0;
    if (this.lows >= 2) this.alert = true;
    else if (this.recoveries >= 3) this.alert = false;
    if (!this.alert && !low) this.expected += (share - this.expected) / Math.min(this.samples + 1, 12);
    this.samples++;
    return this.alert;
  }
}

function scenario(seed: number, event: ReplayEvent) {
  const r = rng(seed);
  const offset = r.below(85);
  const wait = (t: number) => Math.max(0, 38 - mod(t + offset, 85));
  const arrivals = r.sample(-7200, -120, 600).sort((a, b) => a - b);
  const profile = learnWait(arrivals, arrivals.map((t) => Math.max(0, wait(t) + r.gauss(0, 2))));
  const monitor = new ShareMonitor();
  const windows: ReplayWindow[] = [];
  for (let i = 0; i < STEPS; i++) {
    const drop = event !== 'none' && i >= START && i < END;
    const disrupted = event === 'delay' && drop;
    const choices = r.choices('ABC', drop ? [50, 2, 48] : [30, 40, 30], 40);
    const background: Record<string, number> = {};
    for (const c of choices) background[c] = (background[c] ?? 0) + 1;
    background.D = r.int(5, 10);
    background.E = 14 - background.D;
    background.J = (background.A ?? 0) + background.D;
    const alert = monitor.observe(background.B ?? 0, choices.length);
    const arrival = (i + 1) * STEP_S + 15;
    windows.push({
      elapsed_s: (i + 1) * STEP_S, event: drop, background, share: (background.B ?? 0) / choices.length,
      reference: monitor.expected, alert, wait_s: wait(arrival), predicted_s: predict(profile, arrival),
      incident_s: disrupted ? 90 : 0,
    });
  }
  return {profile, windows};
}

function roads(bg: Record<string, number>, residual: Record<string, number>, extra: number, caution = 0) {
  return Object.fromEntries(Object.entries(SECONDS).map(([k, v]): [string, Link] => [k, {
    seconds: v + (k === 'B' ? extra : 0), capacity: CAPACITY[k], background: bg[k] ?? 0, residual: residual[k] ?? 0, caution: k === 'B' ? caution : 0,
  }]));
}

function runPolicy(policy: (typeof POLICIES)[number], windows: ReplayWindow[], demand: number, typical: number, theta: number): PolicyResult {
  let residual: Record<string, number> = {};
  const history: PolicyHistory[] = [];
  let total = 0, other = 0, overflow = 0, peak = 0;
  const trips: Record<string, number> = {};
  windows.forEach((w, i) => {
    const bg = w.background;
    const reported = i >= 4 ? windows[i - 4].incident_s : 0;
    const predicted = policy === 'periodic' || policy === 'coordinated' ? w.predicted_s : typical;
    const warning = policy === 'coordinated' && w.alert && !reported && (i < 4 || !windows[i - 4].alert);
    const estimate = roads(bg, residual, predicted + reported, warning ? 20 : 0);
    const actual = roads(bg, residual, w.wait_s + w.incident_s);
    const groups: Batch[] = [[demand - Math.floor(demand / 3), 'ABC'], [Math.floor(demand / 3), 'DE']]
      .map(([n, names]) => ({trips: n as number, routes: Object.fromEntries([...(names as string)].map((k) => [k, ROUTES[k]]))}));
    const eta = (n: string) => ROUTES[n].reduce((s, k) => s + time(estimate[k], 0), 0);
    let counts: Record<string, number> = {};
    const loads: Record<string, number> = {};
    const place = (n: string, c: number) => { counts[n] = (counts[n] ?? 0) + c; for (const k of ROUTES[n]) loads[k] = (loads[k] ?? 0) + c; };
    if (policy === 'fastest') {
      // All requests in a cohort see the same pre-dispatch ETA.
      for (const g of groups) {
        const names = Object.keys(g.routes);
        place(names.reduce((a, b) => (eta(b) < eta(a) ? b : a)), g.trips);
      }
    } else if (policy === 'logit') {
      for (const g of groups) {
        const etas = Object.fromEntries(Object.keys(g.routes).map((n) => [n, eta(n)]));
        for (const [n, c] of Object.entries(logitCounts(g.trips, etas, theta))) place(n, c);
      }
    } else {
      const plan = allocate(estimate, groups);
      counts = plan.counts;
      Object.assign(loads, plan.loads);
      overflow += plan.overflow_trips;
    }
    for (const [n, c] of Object.entries(counts)) trips[n] = (trips[n] ?? 0) + c;
    const seconds = networkSeconds(actual, loads);
    total += seconds;
    other += Object.entries(actual).reduce((s, [k, r]) => s + r.background * time(r, loads[k] ?? 0), 0);
    const pressure = Object.fromEntries(Object.entries(actual).map(([k, r]) => [k, r.background + r.residual + (loads[k] ?? 0)]));
    const usage = Object.fromEntries(Object.entries(pressure).map(([k, v]) => [k, v / CAPACITY[k]]));
    peak = Math.max(peak, ...Object.values(usage));
    residual = Object.fromEntries(Object.entries(pressure).map(([k, v]) => [k, 0.65 * Math.max(0, v - CAPACITY[k])]));
    history.push({counts, usage, minutes: seconds / 60});
  });
  return {minutes: total / 60, other_minutes: other / 60, peak, counts: trips, overflow_trips: policy === 'fastest' || policy === 'logit' ? null : overflow, history};
}

/** The replay model in the browser. Same shape as the service's answer, flagged `approximate`. */
export function browserReplay(seed = 7, demand = 36, event: ReplayEvent = 'delay', thetaS = 30): ReplayResult {
  if (!['none', 'delay', 'shift'].includes(event) || !Number.isInteger(demand) || demand < 0 || demand > 120) throw new Error('Invalid replay');
  const {profile, windows} = scenario(seed, event);
  const typical = profile.typical_s;
  const policies = Object.fromEntries(POLICIES.map((p) => [p, runPolicy(p, windows, demand, typical, thetaS)]));
  const first = windows.findIndex((w) => w.event && w.alert);
  return {
    scope: 'synthetic', seed, demand, event, windows, capacity: {...CAPACITY}, policies, window_s: STEP_S,
    detection_s: first >= 0 ? (first - START + 1) * STEP_S : null,
    false_alert_windows: event !== 'none' ? windows.filter((w, i) => w.alert && i < START).length : windows.filter((w) => w.alert).length,
    model: {...profile, replay_mae_s: mean(windows.map((w) => Math.abs(w.wait_s - w.predicted_s))), typical_mae_s: mean(windows.map((w) => Math.abs(w.wait_s - typical)))},
    approximate: true,
  };
}
