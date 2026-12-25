"""Fit the shared controller to one junction, on a digital copy of it.

The copy knows only what the cameras counted on earlier days (the pattern), not the true traffic. Two changes are tried there:
  order   another order of the phases (decided once, then fixed: drivers can learn it)
  weights small changes to the shared weights
Everything is then scored on other days, with the true traffic.
"""

import itertools

import numpy as np

from green import sim

TWIN_DAYS = np.arange(300, 308)


def reorder(net, order):
    """The same junction with its phases in another order."""
    new = type(net).from_buffer_copy(net)
    for h in range(sim.HOURS):
        for to, old in enumerate(order):
            new.police[h][to], new.retimed[h][to] = net.police[h][old], net.retimed[h][old]
    for k in range(net.streams):
        new.serves[k] = sum(1 << to for to, old in enumerate(order) if net.serves[k] >> old & 1)
    new.crossing = sum(1 << to for to, old in enumerate(order) if net.crossing >> old & 1)
    return new


def twin(net):
    copy = type(net).from_buffer_copy(net)
    copy.demand = net.pattern
    return copy


def price(net, w, days, **kw):
    s = sim.summary(sim.run(net, sim.option(sim.LEARN, w=w, **kw), days)[:, 0])
    return float(np.mean(s["jam"] + 0.15 * s["jammed_roads"] + 100 * s["waited_h"] / s["through"]))


def orders(net):
    """Every order that keeps the first phase first and keeps together the phases that share a green."""
    n = net.phases
    if n > 6:
        return [tuple(range(n))]
    shared = {(a, b) for k in range(net.streams) for a in range(n) for b in range(n) if a != b and net.serves[k] >> a & 1 and net.serves[k] >> b & 1}
    found = []
    for rest in itertools.permutations(range(1, n)):
        o = (0, *rest)
        near = {(o[i], o[(i + 1) % n]) for i in range(n)}
        if all((a, b) in near or (b, a) in near for a, b in shared):
            found.append(o)
    return found or [tuple(range(n))]


def fit(net, w, seed=0, rounds=10, width=14, sigma=0.05, try_order=True, try_weights=True, **kw):
    """Returns the phase order and the weights that did best on the copy."""
    rng, copy, w = np.random.default_rng(seed), twin(net), np.array(w)
    order = tuple(range(net.phases))
    if try_order:
        choices = orders(net)
        if len(choices) > 24:
            choices = [order] + [choices[i] for i in rng.choice(len(choices), 23, replace=False)]
        first = sorted(choices, key=lambda o: price(reorder(copy, o), w, TWIN_DAYS[:4], **kw))[:4]
        full = {o: price(reorder(copy, o), w, np.arange(320, 332), **kw) for o in {*first, order}}
        best = min(full, key=full.get)
        if full[best] < 0.95 * full[order]:            # a change on the street must be worth it
            order = best
    copy = reorder(copy, order)
    if try_weights:
        start, centre = w.copy(), w.copy()
        for r in range(rounds):
            eps = rng.normal(size=(width // 2, len(w))) * sigma * (0.3 + np.abs(start))
            c = np.array([[price(copy, centre + s * e, TWIN_DAYS + 40 + 8 * r, **kw) for e in eps] for s in (1, -1)])
            gap = c[0] - c[1]
            if np.abs(gap).max() > 0:
                centre = centre - 0.8 * (gap[:, None] / (np.abs(gap).mean() + 1e-9) * eps).mean(0)
        check = np.arange(340, 364)                    # keep it only if it wins on days it was not tuned on
        w = centre if price(copy, centre, check, **kw) < 0.98 * price(copy, start, check, **kw) else start
    return order, w
