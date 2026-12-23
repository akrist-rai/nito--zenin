"""Build src/lib/landing/bridges.json: the ways from west to east Ahmedabad over each of six bridges.

    python3 scripts/bridges.py

Needs only the standard library and the map src/lib/maps/ahmedabad.json (scripts/streets.py ahmedabad). Every way is the
quickest one along the drawn streets at an assumed speed per class of road. Where trips start and end is assumed too.
"""
import collections, json, math

import streets

BRIDGES = {  # from south to north, positions from OpenStreetMap
    'ambedkar': (22.9965, 72.5637), 'sardar': (23.0113, 72.5745), 'ellis': (23.0223, 72.5753),
    'nehru': (23.0269, 72.5747), 'gandhi': (23.0401, 72.5731), 'dadhichi': (23.0537, 72.5776),
}
WEST = [(23.027, 72.511), (23.039, 72.532), (23.060, 72.553), (23.012, 72.548), (23.037, 72.556), (23.000, 72.522)]
EAST = [(23.027, 72.602), (22.997, 72.603), (23.055, 72.600), (23.037, 72.632), (22.985, 72.615), (23.018, 72.625)]
KMH = (45, 35, 28)  # assumed, for trunk, primary and smaller through roads
NEAR = 520  # metres from the middle of a bridge that still belong to it


def inside(ring, p):
    odd = False
    for a, b in zip(ring, ring[1:] + ring[:1]):
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]:
            odd = not odd
    return odd


def main():
    area = json.loads((streets.LIB / 'maps/ahmedabad.json').read_text())
    metres, place = area['metres'], streets.placer('ahmedabad')
    roads, water = [streets.unpack(r) for r in area['roads']], [r for r in streets.unpack(area['water']) if len(r) > 12]
    graph = streets.network(roads, [3.6 / v for v in KMH] + [0], metres)
    wet = {p for p in graph if any(inside(r, p) for r in water)}
    ends = [[streets.nearest(graph, place(*p)) for p in side] for side in (WEST, EAST)]
    middles = {name: streets.nearest(wet, place(*p)) for name, p in BRIDGES.items()}

    users, seconds, ways = collections.defaultdict(list), [], []  # which ways use each step of road
    for name, middle in middles.items():
        # leaving one bridge, the river can only be crossed here
        cost, back = streets.reach(graph, middle, lambda p: p not in wet or math.dist(p, middle) * metres < NEAR)
        for side, places in enumerate(ends):
            for end in places:
                way = streets.trail(back, end)
                way = way if side else way[::-1]
                for step in zip(way, way[1:]):
                    users[step].append(len(ways))
                ways.append(way)
                seconds.append(round(cost[end]))
    lines, parts = [], []  # stretches of road with the same users are drawn once
    index = {}
    for way in ways:
        mine, i = [], 0
        while i < len(way) - 1:
            j, who = i + 1, users[way[i], way[i + 1]]
            while j < len(way) - 1 and users[way[j], way[j + 1]] == who:
                j += 1
            key = way[i], way[i + 1]
            if key not in index:
                index[key] = len(lines)
                lines.append(streets.simplify(way[i:j + 1], 0.6))
            mine.append(index[key])
            i = j
        parts.append(mine)
    out = {'bridges': [[name, *middles[name]] for name in BRIDGES], 'lines': streets.pack(lines, order=False), 'ways': parts, 'seconds': seconds}
    text = json.dumps(out, separators=(',', ':'))
    (streets.LIB / 'landing/bridges.json').write_text(text)
    print(f'{len(ways)} half ways, {len(lines)} stretches, {len(text) // 1000} kB')
    for i, name in enumerate(BRIDGES):
        print(f'  {name:9} west', [round(s / 60, 1) for s in seconds[i * 12:i * 12 + 6]], 'east', [round(s / 60, 1) for s in seconds[i * 12 + 6:i * 12 + 12]], 'off by', round(math.dist(middles[name], place(*BRIDGES[name])) * metres), 'm')


if __name__ == '__main__':
    main()
