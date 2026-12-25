// Formulas to play with. The pages hold the sliders and the places for the answers, these are the sums: the same as in the code they explain.
const one = (v) => v.toFixed(1), whole = (v) => Math.round(v).toLocaleString('en');
export const slows = (x, a = 0.35) => 1 + a * x * x;

export const LIVE = {
  // allocation.js: a full road takes 1 + 0.35 x² as long, one more trip costs everyone 1 + 1.05 x²
  price({ full }) { const x = full / 100; return { own: one(10 * slows(x)), others: one(20 * 0.35 * x * x), all: one(10 * slows(x, 1.05)) }; },
  split({ a }) {
    const fast = 20 * slows(a / 50), slow = 26 * slows((100 - a) / 70);
    return { fast: one(fast), slow: one(slow), total: one((a * fast + (100 - a) * slow) / 60) };
  },
  // leave.ts: 0.7 of a promise is shown, half an hour of waiting costs a minute, under five minutes nothing is said
  leave({ said, wait }) {
    const shown = 0.7 * said, gain = shown - wait / 30, good = said >= 5 && gain > 0;
    return { shown: one(shown), gain: one(gain), answer: good ? 'wait' : 'go now' };
  },
  // two lanes, 1,800 cars an hour each while green, no luck
  queue({ rate, green }) {
    const room = 3600 * green / 100;
    return { room: whole(room), load: whole(100 * rate / room), metres: whole(Math.max(0, rate - room) * 6.5 / 2) };
  },
  webster({ y, l }) {
    const cycle = (1.5 * l + 5) / (1 - y / 100);
    return { cycle: whole(cycle), wait: whole(cycle - 0.25 * (cycle - l)) + ' s' };
  },
  // model/st_mamba.py: the match of question and key plus gamma times the log of the map, then softmax over four sensors
  listen({ match, road, gamma }) {
    const all = [[match, 0], [0, road / 100], [0, 0], [0, 0]].map(([s, a]) => Math.exp(s + gamma * Math.log(a + 1e-4))), sum = all.reduce((a, b) => a + b);
    const part = (v) => whole(100 * v / sum) + '%';
    return { far: part(all[0]), near: part(all[1]), rest: part(all[2] + all[3]) };
  },
  // model/mamba_block.py: each reading leaves exp(delta A) of the memory
  fade({ delta, a }) {
    const left = Math.exp(-delta * a), half = 5 * Math.log(2) / (delta * a);
    return { once: (100 * left).toFixed(1) + '%', hour: (100 * left ** 12).toFixed(1) + '%', half: half < 120 ? whole(half) + ' min' : one(half / 60) + ' h' };
  },
  laplace({ b, x }) {
    const half = b * Math.log(5);
    return { low: one(40 - half), high: one(40 + half), loss: (Math.abs(x - 40) / b + Math.log(b)).toFixed(2) };
  }
};

/** Connects one box on a page. Returns how to let go of it. */
export function connect(box) {
  const sum = LIVE[box.dataset.live];
  const run = () => {
    const given = Object.fromEntries([...box.querySelectorAll('input')].map((i) => [i.name, +i.value]));
    for (const o of box.querySelectorAll('[data-of]')) o.textContent = given[o.dataset.of];
    const found = sum(given);
    for (const o of box.querySelectorAll('[data-out]')) o.textContent = found[o.dataset.out];
  };
  box.addEventListener('input', run); run();
  return () => box.removeEventListener('input', run);
}
