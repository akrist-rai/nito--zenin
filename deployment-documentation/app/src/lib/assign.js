// The allocator on published road networks. Delay follows each dataset's own BPR curve.
import { allocate } from './allocation.js';

export const timeOn = (l, x) => l.t0 * (1 + l.B * (x / l.cap) ** l.p);
const marginalOn = (l, x) => l.t0 * (1 + l.B * (l.p + 1) * (x / l.cap) ** l.p);

export function load(data) {
  const links = data.links.map(([a, b, cap, t0, B, p, published]) => ({ a, b, cap, t0, B, p, published }));
  const out = [];
  links.forEach((l, i) => (out[l.a] ??= []).push(i));
  const od = data.od.map(([o, d, v]) => ({ o, d, v }));
  const net = { ...data, links, out, od };
  net.equilibrium = totalTime(net, links.map((l) => l.published));
  return net;
}

export const totalTime = (net, x) => net.links.reduce((s, l, i) => s + x[i] * timeOn(l, x[i]), 0);

// equal distances are settled by node number, as in static/rebalance.py
const before = (p, q) => p[0] < q[0] || (p[0] === q[0] && p[1] < q[1]);

/** Cheapest paths from one origin. Zone nodes below `first` cannot be driven through. */
function tree(net, from, cost) {
  const dist = [], back = [], heap = [[0, from]];
  dist[from] = 0;
  const push = (v) => {
    heap.push(v);
    for (let i = heap.length - 1; i;) {
      const j = (i - 1) >> 1;
      if (!before(heap[i], heap[j])) break;
      [heap[i], heap[j]] = [heap[j], heap[i]];
      i = j;
    }
  };
  const pop = () => {
    const top = heap[0], end = heap.pop();
    if (heap.length) {
      heap[0] = end;
      for (let i = 0; ;) {
        let a = 2 * i + 1, m = i;
        if (a < heap.length && before(heap[a], heap[m])) m = a;
        if (a + 1 < heap.length && before(heap[a + 1], heap[m])) m = a + 1;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m], heap[i]];
        i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [d, n] = pop();
    if (d > dist[n] || (n !== from && n < net.first)) continue;
    for (const i of net.out[n] ?? []) {
      const v = d + cost[i], m = net.links[i].b;
      if (dist[m] === undefined || v < dist[m]) { dist[m] = v; back[m] = i; push([v, m]); }
    }
  }
  return back;
}

function shortestPaths(net, cost) {
  const trees = {};
  return net.od.map(({ o, d }) => {
    const back = (trees[o] ??= tree(net, o, cost));
    const path = [];
    for (let n = d; n !== o; n = net.links[back[n]].a) path.push(back[n]);
    return path.reverse();
  });
}

/**
 * Yields the road volumes after each pass.
 * Pass 1 is the documented allocator, unchanged. Later passes take each packet of
 * vehicles off the road and place it again, which is the proposed improvement.
 * rank 'documented' orders routes by spare capacity first; 'delay' by added delay only.
 */
export function* run(net, { passes = 10, rank = 'delay', detour = 0.2, packet = net.packet } = {}) {
  const { links, od } = net;
  const routes = od.map(() => new Map());
  const offer = (paths) => paths.forEach((p, k) => routes[k].set(p.join(), p));
  // a starting set of routes: cheapest empty, then cheapest as volumes build up
  let cost = links.map((l) => l.t0);
  offer(shortestPaths(net, cost));
  const mean = new Float64Array(links.length);
  for (let k = 0; k < 6; k++) {
    const paths = shortestPaths(net, cost);
    offer(paths);
    const x = new Float64Array(links.length);
    paths.forEach((p, j) => p.forEach((i) => (x[i] += od[j].v)));
    x.forEach((v, i) => (mean[i] += (v - mean[i]) / (k + 1)));
    cost = links.map((l, i) => marginalOn(l, mean[i]));
  }

  const need = od.map((q) => Math.round(q.v / packet));
  const demand = od.reduce((s, q) => s + q.v, 0);
  const scale = demand / (need.reduce((a, b) => a + b, 0) * packet);
  const x = new Float64Array(links.length);
  const held = od.map(() => []);
  const rounds = Math.max(...need);

  const roads = Object.fromEntries(links.map((l, i) => [i, {
    capacity: l.cap / packet, background: 0, residual: 0, caution: 0,
    time: (n) => timeOn(l, n * packet),
    marginal: (n) => (n + 1) * timeOn(l, (n + 1) * packet) - n * timeOn(l, n * packet)
  }]));
  const batches = od.map((q, k) => ({
    trips: need[k],
    routes: Object.fromEntries([...routes[k].values()].map((p, j) => [`${k}:${j}`, p]))
  }));
  const first = allocate(roads, batches, detour);
  batches.forEach((b, k) => {
    for (const [name, path] of Object.entries(b.routes))
      for (let n = 0; n < first.counts[name]; n++) held[k].push(path);
  });
  links.forEach((_, i) => (x[i] = first.loads[i] * packet));
  const result = (pass) => {
    const volumes = Array.from(x, (v) => v * scale);
    return { pass, volumes, total: totalTime(net, volumes) };
  };
  yield result(1);

  const choose = (k) => {
    const scored = [...routes[k].values()].map((path) => {
      let excess = 0, added = 0, eta = 0;
      for (const i of path) {
        const l = links[i], v = x[i], after = timeOn(l, v + packet);
        excess += Math.min(1, Math.max(0, 1 - (l.cap - v) / packet));
        added += (v + packet) * after - v * timeOn(l, v);
        eta += after;
      }
      return { path, excess, added, eta };
    });
    const limit = Math.min(...scored.map((r) => r.eta)) * (1 + detour);
    const ok = scored.filter((r) => r.eta <= limit);
    ok.sort(rank === 'documented' ? (a, b) => a.excess - b.excess || a.added - b.added : (a, b) => a.added - b.added);
    return ok[0].path;
  };
  const put = (path, sign) => { for (const i of path) x[i] += sign * packet; };

  for (let pass = 2; pass <= passes; pass++) {
    offer(shortestPaths(net, links.map((l, i) => marginalOn(l, x[i]))));
    for (let r = 0; r < rounds; r++)
      for (let k = 0; k < od.length; k++) {
        if (r >= need[k]) continue;
        put(held[k][r], -1);
        held[k][r] = choose(k);
        put(held[k][r], 1);
      }
    yield result(pass);
  }
}

/** The two yardsticks: everyone on the empty-road route, and the best that exists. */
export function freeFlow(net) {
  const x = new Float64Array(net.links.length);
  shortestPaths(net, net.links.map((l) => l.t0)).forEach((p, k) => p.forEach((i) => (x[i] += net.od[k].v)));
  return Array.from(x);
}

export function bestPossible(net, iterations = 600) {
  const all = (cost) => {
    const x = new Float64Array(net.links.length);
    shortestPaths(net, cost).forEach((p, k) => p.forEach((i) => (x[i] += net.od[k].v)));
    return x;
  };
  const x = all(net.links.map((l) => l.t0));
  for (let k = 0; k < iterations; k++) {
    const cost = net.links.map((l, i) => marginalOn(l, x[i]));
    const y = all(cost);
    let gap = 0, spent = 0;
    for (let i = 0; i < x.length; i++) { gap += cost[i] * (x[i] - y[i]); spent += cost[i] * x[i]; }
    if (gap / spent < 1e-5) break;
    let lo = 0, hi = 1;
    for (let j = 0; j < 30; j++) {
      const m = (lo + hi) / 2;
      let slope = 0;
      for (let i = 0; i < x.length; i++) slope += (y[i] - x[i]) * marginalOn(net.links[i], x[i] + m * (y[i] - x[i]));
      if (slope > 0) hi = m; else lo = m;
    }
    for (let i = 0; i < x.length; i++) x[i] += lo * (y[i] - x[i]);
  }
  return Array.from(x);
}
