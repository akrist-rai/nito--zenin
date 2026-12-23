"""Build src/lib/kolkata.json: the main roads of Kolkata as a network that trips can be routed over.

    python3 scripts/kolkata.py

Needs only the standard library and the map src/lib/maps/kolkata.json (scripts/streets.py kolkata). Roads and names are
from OpenStreetMap. The two sides of a wide road become one road, one-way streets run both ways, and dead ends are left out.
"""
import collections, json, math

import streets

BRIDGES = {  # from north to south; the two bridges at Bally stand side by side and count as one
    'bally': [(22.6527, 88.3533), (22.6533, 88.3530)], 'howrah': [(22.5851, 88.3468)], 'vidyasagar': [(22.5570, 88.3277)],
}
PLACES = {
    'howrah station': (22.5830, 88.3425), 'bbd bagh': (22.5726, 88.3490), 'sector v': (22.5760, 88.4330), 'park street': (22.5535, 88.3525),
    'eden gardens': (22.5646, 88.3433), 'liluah': (22.6220, 88.3370), 'shibpur': (22.5660, 88.3130), 'behala': (22.4980, 88.3160),
    'jadavpur': (22.4955, 88.3700), 'dum dum': (22.6220, 88.4200), 'dunlop': (22.6525, 88.3780), 'santragachi': (22.5830, 88.2850),
}
BOX = (22.470, 88.245, 22.675, 88.470)
CLOSE = 110
APART = 45  # metres within which two points are the same place


def inside(ring, p):
    odd = False
    for a, b in zip(ring, ring[1:] + ring[:1]):
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]:
            odd = not odd
    return odd


def names(place):
    """Points along every named road."""
    world, out = 2 ** 14, collections.defaultdict(list)
    for (tx, ty), tile in streets.download('kolkata', 14):
        for _, tags, parts in streets.features(tile, ('transportation_name',)):
            name = tags.get('name:latin') or tags.get('name_en')
            if not name or not name.isascii():
                continue
            for part in parts:
                ps = [place(math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (ty + y) / world)))), (tx + x) / world * 360 - 180) for x, y in part]
                for p, q in zip(ps, ps[1:]):
                    n = max(1, int(math.dist(p, q) / 4))
                    for i in range(n + 1):
                        x, y = p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n
                        out[int(x // 8), int(y // 8)].append((x, y, name.lower()))
    return out


def main():
    area = json.loads((streets.LIB / 'maps/kolkata.json').read_text())
    metres, place = area['metres'], streets.placer('kolkata')
    roads = [streets.unpack(r) for r in area['roads'][:3]]
    (x0, y1), (x1, y0) = place(*BOX[:2]), place(*BOX[2:])

    # every point of a road joins the first place within APART metres, so both sides of a wide road fall together
    size, cells, spots = APART / metres, collections.defaultdict(list), []

    def spot(p):
        cx, cy = int(p[0] // size), int(p[1] // size)
        near = min(((math.dist(p, spots[s]), s) for i in (-1, 0, 1) for j in (-1, 0, 1) for s in cells[cx + i, cy + j]), default=(size + 1, 0))
        if near[0] <= size:
            return near[1]
        spots.append(p)
        cells[cx, cy].append(len(spots) - 1)
        return len(spots) - 1

    links = collections.defaultdict(dict)  # spot -> spot -> tier
    for tier, lines in enumerate(roads):
        for line in lines:
            last = None
            for p, q in zip(line, line[1:]):
                n = max(1, round(math.dist(p, q) * metres / 22))
                for i in range(n + 1):
                    at = p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n
                    if not (x0 < at[0] < x1 and y0 < at[1] < y1):
                        last = None
                        continue
                    s = spot(at)
                    if last is not None and s != last:
                        links[last][s] = links[s][last] = min(tier, links[last].get(s, 9))
                    last = s
    # one connected city without dead ends
    ends = {min((s for s in links), key=lambda s: math.dist(spots[s], place(*p))) for p in PLACES.values()}
    seen, todo = set(), [next(iter(ends))]
    while todo:
        s = todo.pop()
        if s not in seen:
            seen.add(s)
            todo += links[s]
    for s in [s for s in links if s not in seen]:
        del links[s]
    todo = [s for s in links if len(links[s]) == 1 and s not in ends]
    while todo:
        s = todo.pop()
        for q in links.pop(s, ()):
            del links[q][s]
            if len(links[q]) == 1 and q not in ends:
                todo.append(q)

    # crossings closer than CLOSE metres become one, as long as the group stays small
    group = {s: [s] for s in links}
    whose = {s: s for s in links}
    for long, a, b in sorted((math.dist(spots[a], spots[b]) * metres, a, b) for a in links for b in links[a] if a < b and len(links[a]) > 2 and len(links[b]) > 2):
        a, b = whose[a], whose[b]
        if long > CLOSE or a == b or max(math.dist(spots[p], spots[q]) for p in group[a] for q in group[b]) * metres > CLOSE * 1.7:
            continue
        for s in group[b]:
            whose[s] = a
        group[a] += group.pop(b)
    joined = collections.defaultdict(dict)
    for a in links:
        for b, tier in links[a].items():
            if whose[a] != whose[b]:
                joined[whose[a]][whose[b]] = joined[whose[b]][whose[a]] = min(tier, joined[whose[a]].get(whose[b], 9))
    links, ends = joined, {whose[s] for s in ends}

    corners = {s for s in links if len(links[s]) != 2 or s in ends}
    chains = {}
    for s in corners:
        for q in links[s]:
            way = [s, q]
            while way[-1] not in corners:
                way.append(next(r for r in links[way[-1]] if r != way[-2]))
            if way[0] == way[-1]:
                continue
            key = min(way[0], way[-1]), max(way[0], way[-1])
            long = sum(math.dist(spots[a], spots[b]) for a, b in zip(way, way[1:]))
            if key not in chains or long < chains[key][0]:
                chains[key] = long, way if way[0] == key[0] else way[::-1]
    # joining crossings leaves some dead ends and stubs
    while True:
        count = collections.Counter(s for key in chains for s in key)
        loose = [key for key in chains if any(count[s] == 1 and s not in ends for s in key)]
        if not loose:
            break
        for key in loose:
            del chains[key]
    print(len(spots), 'spots', len(corners), 'corners', len(chains), 'roads')

    known = names(place)
    big = [r for r in streets.unpack(area['water']) if len(r) > 12]
    index, nodes, lines, rows = {}, [], [], []
    for key, (long, way) in sorted(chains.items()):
        for s in key:
            if s not in index:
                index[s] = len(nodes)
                nodes.append([round(v) for v in spots[s]])
        votes = collections.Counter()
        for s in way:
            x, y = spots[s]
            near = [(math.dist((x, y), n[:2]), n[2]) for i in (-1, 0, 1) for j in (-1, 0, 1) for n in known.get((int(x // 8) + i, int(y // 8) + j), ())]
            if near and min(near)[0] * metres < 60:
                votes[min(near)[1]] += 1
        tiers = collections.Counter(links[a][b] for a, b in zip(way, way[1:]))
        line = streets.simplify([tuple(round(v) for v in spots[s]) for s in way], 0.7)
        lines.append(line)
        rows.append([index[key[0]], index[key[1]], min(tiers, key=lambda t: (-tiers[t], t)), round(long * metres), votes.most_common(1)[0][0] if votes else ''])
    called = sorted({r[4] for r in rows})
    for r in rows:
        r[4] = called.index(r[4])
    bridges = []
    for name, at in BRIDGES.items():
        middles = [place(*p) for p in at]
        on = [i for i, l in enumerate(lines) if any(math.dist(m, (a[0] + (b[0] - a[0]) * u / 40, a[1] + (b[1] - a[1]) * u / 40)) * metres < 70 for m in middles for a, b in zip(l, l[1:]) for u in range(41))
              and any(inside(r, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) for r in big for a, b in zip(l, l[1:]))]
        bridges.append([name, [round(v) for v in middles[0]], on])
    out = {'nodes': nodes, 'lines': streets.pack(lines, order=False), 'roads': rows, 'names': called, 'bridges': bridges,
           'places': {n: index[min(index, key=lambda s: math.dist(spots[s], place(*p)))] for n, p in PLACES.items()}}
    text = json.dumps(out, separators=(',', ':'))
    (streets.LIB / 'kolkata.json').write_text(text)
    print(len(nodes), 'corners', len(rows), 'roads', len(called), 'names', len(text) // 1000, 'kB', 'by tier', collections.Counter(r[2] for r in rows), 'unnamed', sum(not called[r[4]] for r in rows))
    for b in bridges:
        print(b[0], [(i, rows[i][3], called[rows[i][4]]) for i in b[2]])


if __name__ == '__main__':
    main()
