// The allocation rule, mirroring build/src/controllers/coordination.py.
class Link {
  constructor(seconds, capacity, background = 0) {
    this.seconds = seconds;
    this.capacity = capacity;
    this.background = background;
    this.residual = 0;
    this.caution = 0;
  }

  time(added) {
    const load = this.background + this.residual + added;
    return this.seconds * (1 + 0.35 * (load / this.capacity) ** 2);
  }

  marginal(added) {
    const trips = this.background + added;
    return (trips + 1) * this.time(added + 1) - trips * this.time(added);
  }
}

function emptyLoads(links) {
  return Object.fromEntries(Object.keys(links).map(key => [key, 0]));
}

function allocate(links, batches, detour = 0.2) {
  const counts = {};
  const loads = emptyLoads(links);
  let overflow = 0;
  let rounds = 0;
  for (const batch of batches) {
    rounds = Math.max(rounds, batch.trips);
    for (const name of Object.keys(batch.routes)) counts[name] = 0;
  }

  function score([name, path]) {
    let excess = 0, marginal = 0, eta = 0;
    for (const key of path) {
      const road = links[key];
      const added = loads[key];
      const spare = road.capacity - road.background - road.residual - added;
      excess += Math.min(1, Math.max(0, 1 - spare));
      marginal += road.marginal(added) + road.caution;
      eta += road.time(added + 1) + road.caution;
    }
    return { name, path, excess, marginal, eta };
  }

  // Alternate between districts so neither can take all the spare capacity first.
  for (let i = 0; i < rounds; i++) {
    for (const batch of batches) {
      if (i >= batch.trips) continue;
      const scores = Object.entries(batch.routes).map(score);
      const limit = Math.min(...scores.map(route => route.eta)) * (1 + detour);
      const eligible = scores.filter(route => route.eta <= limit);
      eligible.sort((a, b) => a.excess - b.excess || a.marginal - b.marginal ||
        a.eta - b.eta || (a.name < b.name ? -1 : 1));
      const chosen = eligible[0];
      counts[chosen.name]++;
      for (const key of chosen.path) loads[key]++;
      if (chosen.excess > 0) overflow++;
    }
  }
  return { counts, loads, overflow };
}

// Each district picks its fastest route before any of the new trips depart.
function fastestLoads(links, batches) {
  const loads = emptyLoads(links);
  for (const batch of batches) {
    let best, shortest = Infinity;
    for (const path of Object.values(batch.routes)) {
      const seconds = path.reduce((sum, key) => sum + links[key].time(1), 0);
      if (seconds < shortest) {
        best = path;
        shortest = seconds;
      }
    }
    for (const key of best) loads[key] += batch.trips;
  }
  return loads;
}

function networkSeconds(links, loads) {
  let seconds = 0;
  for (const [key, road] of Object.entries(links)) {
    seconds += (road.background + loads[key]) * road.time(loads[key]);
  }
  return seconds;
}

// Counts cover new trips. Vehicle-minutes also include traffic already on the road.
function simulate({ west = 20, east = 12, capacity = 35, background = 20, detour = 0.2, detailed = false } = {}) {
  const links = {
    J: new Link(25, capacity, background),
    west: new Link(65, 35),
    east: new Link(75, 30),
    bypass: new Link(110, 30)
  };
  const batches = [
    { trips: west, routes: { A: ["west", "J"], B: ["bypass"] } },
    { trips: east, routes: { D: ["east", "J"], E: ["bypass"] } }
  ];
  function summary(loads) {
    return { junction: loads.J, bypass: loads.bypass, minutes: networkSeconds(links, loads) / 60 };
  }
  const result = allocate(links, batches, detour);
  const coordinated = summary(result.loads);
  if (detailed) {
    coordinated.counts = result.counts;
    coordinated.overflow = result.overflow;
  }
  return { coordinated, fastest: summary(fastestLoads(links, batches)) };
}

export { Link, allocate, fastestLoads, networkSeconds, simulate };
