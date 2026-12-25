"""Choke points that stand close together, joined into one picture: what one lets go, the next must hold.

The neighbours come from the landmarks written in the police plans ("approach A: from CMP").
"""

import numpy as np

from choke import fit, sim

PAIRS = {  # (first, second): (approach of the second fed by the first, approach of the first fed by the second or None)
    ("Johnson Market", "CMP Gate"): (0, 0),       # Hosur Road
    ("Arbindo Circle", "Rajalakshmi"): (1, None),
    ("Hudson Circle", "Devanga Hostel"): (1, None),
}
FROM_NEIGHBOUR = 0.6       # assumed: this much of the traffic on the shared road comes from the other signal
DETOUR = 1.3               # assumed: road distance against straight distance


def metres(a, b):
    return DETOUR * np.hypot((a["lon"] - b["lon"]) * 108_400, (a["lat"] - b["lat"]) * 110_600)


def join(specs, worlds, first, second, into_second, into_first, world, longest, stored=True):
    """The two junctions of a pair, linked. Traffic that now comes from the neighbour is taken out of the outside arrivals."""
    names = [s["name"] for s in specs]
    pick = [names.index(first), names.index(second)]
    both = [specs[i] for i in pick]
    data = [tuple(np.array(x) for x in worlds[i, world]) for i in pick]
    outside = [d.copy() for d, _ in data]
    feeds = []
    for here, there, gate in ((0, 1, into_second), (1, 0, into_first)):
        if gate is None:
            continue
        order = sorted({s["approach"] for s in both[there]["streams"]})
        entry = [k for k, s in enumerate(both[there]["streams"]) if order.index(s["approach"]) == gate]
        # cars reach the shared road from every approach of `here` except the one that comes from `there`
        back = {0: into_first, 1: into_second}[here]
        mine = sorted({s["approach"] for s in both[here]["streams"]})
        source = [k for k, s in enumerate(both[here]["streams"]) if back is None or mine.index(s["approach"]) != back]
        wanted, sent = data[there][0][:, entry].sum(1), data[here][0][:, source].sum(1)
        share = min(0.9, FROM_NEIGHBOUR * wanted.sum() / sent.sum())
        left = np.clip(wanted - share * sent, 0.1 * wanted, None) / wanted
        outside[there][:, entry] *= left[:, None]
        feeds.append((here, there, gate, source, share))
    far = metres(*both)
    net = [sim.junction(s, o, p, fit.stored(s, d, p, longest) if stored else None) for s, o, (d, p) in zip(both, outside, data)]
    for here, there, gate, source, share in feeds:
        net[there].room_m[gate] = far
        for k in source:
            net[here].to_junction[k], net[here].to_approach[k], net[here].to_share[k] = there, gate, share
            net[here].travel[k] = int(min(far / 8.3, 250))
    return net, far
