"""Build the street maps in src/lib/maps from OpenStreetMap data.

    python3 scripts/streets.py mumbai delhi bengaluru chennai hyderabad anaheim

Needs only the standard library. Roads and water come from the OpenFreeMap vector tiles
(data © OpenStreetMap contributors, ODbL; tile schema © OpenMapTiles). Each file holds one area:
four road tiers and the water, as whole numbers in steps of `metres`, packed as zigzag varints.
Anaheim also gets `links`: the real street shape of every road in src/lib/bench/anaheim.json.
"""
import base64, collections, gzip, heapq, json, math, pathlib, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

LIB = pathlib.Path(__file__).resolve().parent.parent / 'src/lib'
ZOOM = 13
AREAS = {  # south, west, north, east, metres per step
    'ahmedabad': (22.93, 72.46, 23.13, 72.70, 10),
    'mumbai': (18.88, 72.745, 19.29, 73.10, 14), 'delhi': (28.45, 77.00, 28.78, 77.38, 14),
    'bengaluru': (12.84, 77.45, 13.11, 77.75, 14), 'chennai': (12.92, 80.08, 13.21, 80.38, 14),
    'hyderabad': (17.28, 78.30, 17.56, 78.60, 14), 'anaheim': (33.735, -118.045, 33.925, -117.745, 8),
    'los-angeles': (33.99, -118.56, 34.26, -118.13, 14),
    'kolkata': (22.455, 88.215, 22.685, 88.485, 11), 'siouxfalls': (43.455, -96.885, 43.655, -96.605, 8),
}
BEND = {'siouxfalls': (1500, 900)}  # how far, in metres, a real street may stray from the straight line of a benchmark road, and how gladly
TIERS = {'motorway': 0, 'trunk': 0, 'primary': 1, 'secondary': 2, 'tertiary': 2, 'minor': 3}


# --- download and decode vector tiles -------------------------------------------------------------
def fetch(url):
    for wait in (1, 3, 6, None):
        try:
            data = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'street-map-drawing/1.0'}), timeout=40).read()
            return gzip.decompress(data) if data[:2] == b'\x1f\x8b' else data
        except OSError:
            if wait is None:
                raise
            time.sleep(wait)


def varint(b, i):
    value = shift = 0
    while True:
        c = b[i]
        i += 1
        value |= (c & 127) << shift
        shift += 7
        if c < 128:
            return value, i


def fields(b):
    i = 0
    while i < len(b):
        key, i = varint(b, i)
        if key & 7 == 0:
            value, i = varint(b, i)
        else:
            size, i = varint(b, i) if key & 7 == 2 else (4 if key & 7 == 5 else 8, i)
            value = b[i:i + size]
            i += size
        yield key >> 3, value


def numbers(b):
    i, out = 0, []
    while i < len(b):
        value, i = varint(b, i)
        out.append(value)
    return out


def shapes(commands):
    x = y = i = 0
    parts = []
    while i < len(commands):
        kind, count = commands[i] & 7, commands[i] >> 3
        i += 1
        for _ in range(count if kind != 7 else 0):
            x += (commands[i] >> 1) ^ -(commands[i] & 1)
            y += (commands[i + 1] >> 1) ^ -(commands[i + 1] & 1)
            i += 2
            if kind == 1:
                parts.append([])
            parts[-1].append((x, y))
    return parts


def features(tile, wanted):
    """Yield (layer, tags, parts) for each feature of the wanted layers."""
    for field, layer in fields(tile):
        if field != 3:
            continue
        name, keys, values, rows, extent = '', [], [], [], 4096
        for f, v in fields(layer):
            if f == 1: name = v.decode()
            elif f == 2: rows.append(v)
            elif f == 3: keys.append(v.decode())
            elif f == 4: values.append(next((x.decode() if k == 1 else x for k, x in fields(v)), None))
            elif f == 5: extent = v
        if name not in wanted:
            continue
        for row in rows:
            data = dict(fields(row))
            t = numbers(data.get(2, b''))
            tags = {keys[t[i]]: values[t[i + 1]] for i in range(0, len(t), 2)}
            yield name, tags, [[(x / extent, y / extent) for x, y in p] for p in shapes(numbers(data.get(4, b'')))]


# --- lines ----------------------------------------------------------------------------------------
def simplify(p, tolerance):
    keep, stack = {0, len(p) - 1}, [(0, len(p) - 1)]
    while stack:
        a, b = stack.pop()
        (ax, ay), (bx, by) = p[a], p[b]
        length, far, at = math.dist(p[a], p[b]), tolerance, -1
        for i in range(a + 1, b):
            d = abs((bx - ax) * (p[i][1] - ay) - (by - ay) * (p[i][0] - ax)) / length if length else math.dist(p[i], p[a])
            if d > far:
                far, at = d, i
        if at > 0:
            keep.add(at)
            stack += [(a, at), (at, b)]
    return [p[i] for i in sorted(keep)]


def join(lines):
    """Put the pieces of a road back together, going straight on wherever several pieces meet."""
    ends, used, out = collections.defaultdict(list), [False] * len(lines), []
    for i, l in enumerate(lines):
        ends[l[0]].append(i)
        ends[l[-1]].append(i)

    def grow(line):
        while True:
            (ax, ay), end = line[-2], line[-1]
            best = (0.3, None, None)
            for i in ends[end]:
                if used[i]:
                    continue
                m = lines[i] if lines[i][0] == end else lines[i][::-1]
                ux, uy, vx, vy = end[0] - ax, end[1] - ay, m[1][0] - end[0], m[1][1] - end[1]
                best = max(best, ((ux * vx + uy * vy) / (math.hypot(ux, uy) * math.hypot(vx, vy)), i, m), key=lambda b: b[0])
            if best[1] is None:
                return line
            used[best[1]] = True
            line = line + best[2][1:]

    for i in sorted(range(len(lines)), key=lambda i: -len(lines[i])):
        if not used[i]:
            used[i] = True
            out.append(grow(grow(lines[i])[::-1]))
    return out


def distinct(points):
    out = []
    for p in points:
        if not out or out[-1] != p:
            out.append(p)
    return out


def pack(lines, order=True):
    """Each line is its number of points, then the step from one point to the next. Neighbours come together, so steps stay small."""
    out, px, py = bytearray(), 0, 0

    def put(v):
        while v > 127:
            out.append(v & 127 | 128)
            v >>= 7
        out.append(v)

    if order:
        lines = sorted(lines, key=lambda l: (l[0][1] // 160, l[0][0] if l[0][1] // 160 % 2 else -l[0][0]))
    for line in lines:
        put(len(line))
        for x, y in line:
            for d in (x - px, y - py):
                put(-2 * d - 1 if d < 0 else 2 * d)
            px, py = x, y
    return base64.b64encode(bytes(out)).decode()


# --- the real street under every road of a benchmark network ---------------------------------------
def follow(network, roads, place, metres, most=420, ease=90):
    graph, cells = collections.defaultdict(dict), collections.defaultdict(list)
    for tier in roads[:3]:
        for line in tier:
            for p, q in zip(line, line[1:]):
                n = max(1, int(math.dist(p, q) * metres / 60))
                steps = distinct((round(p[0] + (q[0] - p[0]) * i / n), round(p[1] + (q[1] - p[1]) * i / n)) for i in range(n + 1))
                for a, b in zip(steps, steps[1:]):
                    graph[a][b] = graph[b][a] = math.dist(a, b) * metres
    size = 150 / metres
    for p in graph:
        cells[int(p[0] / size), int(p[1] / size)].append(p)
    if most > 1000:  # long straight streets cross between two of their points
        reach = range(-3, 4)
        for p in list(graph):
            for q in ((p[0] + i, p[1] + j) for i in reach for j in reach):
                if q != p and q in graph and q not in graph[p]:
                    graph[p][q] = graph[q][p] = math.dist(p, q) * metres

    def near(p):
        cx, cy = int(p[0] / size), int(p[1] / size)
        found = [(math.dist(p, q) * metres, q) for i in range(cx - 2, cx + 3) for j in range(cy - 2, cy + 3) for q in cells[i, j]]
        return sorted(f for f in found if f[0] < 220)[:14]

    nodes = [tuple(map(round, place(*n))) if n else None for n in network['nodes']]
    out, straight = [], 0
    for a, b, *_ in network['links']:
        if min(a, b) < network['first']:  # a zone connector: no such road exists
            out.append([])
            continue
        A, B = nodes[a], nodes[b]
        length = math.dist(A, B) * metres
        room, goals = max(140, min(most, length * (0.3 if most < 1000 else 0.6))), {q: d for d, q in near(B)}
        cost, back, heap, end, total = {}, {}, [], None, math.inf
        for d, q in near(A):
            cost[q], back[q] = 3 * d, None
            heapq.heappush(heap, (3 * d, q))
        while heap:
            c, p = heapq.heappop(heap)
            if c >= total:
                break
            if c > cost[p]:
                continue
            if p in goals and c + 3 * goals[p] < total:
                end, total = p, c + 3 * goals[p]
            for q, w in graph[p].items():
                t = max(0, min(1, ((q[0] - A[0]) * (B[0] - A[0]) + (q[1] - A[1]) * (B[1] - A[1])) / (math.dist(A, B) ** 2 or 1)))
                off = math.dist(q, (A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t)) * metres
                if off < room and c + w * (1 + off / ease) < cost.get(q, math.inf):
                    cost[q], back[q] = c + w * (1 + off / ease), p
                    heapq.heappush(heap, (cost[q], q))
        path = []
        while end is not None:
            path.append(end)
            end = back[end]
        real = sum(math.dist(p, q) for p, q in zip(path, path[1:])) * metres
        if len(path) < 2 or not length * 0.4 - 60 < real < length * 1.7 + 200:
            path, straight = [B, A], straight + 1
        out.append(simplify(path[::-1], 0.7))
    print(f'  {sum(map(bool, out))} roads, {straight} of them drawn straight because no street fits')
    return out


def download(name, zoom=ZOOM):
    """Every vector tile of an area, with its place in the grid of tiles."""
    south, west, north, east, _ = AREAS[name]
    X = lambda lon: (lon + 180) / 360 * 2 ** zoom
    Y = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** zoom
    tiles = [(x, y) for x in range(int(X(west)), int(X(east)) + 1) for y in range(int(Y(north)), int(Y(south)) + 1)]
    address = json.loads(fetch('https://tiles.openfreemap.org/planet'))['tiles'][0]
    with ThreadPoolExecutor(6) as pool:
        return list(zip(tiles, pool.map(lambda t: fetch(address.format(z=zoom, x=t[0], y=t[1])), tiles)))


def build(name):
    south, west, north, east, metres = AREAS[name]
    world = 2 ** ZOOM
    X = lambda lon: (lon + 180) / 360 * world
    Y = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * world
    x0, y0, k = X(west), Y(north), 40075016 * math.cos(math.radians((south + north) / 2)) / world / metres
    width, height = round((X(east) - x0) * k), round((Y(south) - y0) * k)
    pieces, water = [set() for _ in range(4)], []
    for (tx, ty), tile in download(name):
        for layer, tags, parts in features(tile, ('transportation', 'water')):
            kind, ramp = tags.get('class'), tags.get('ramp')
            for part in parts:
                line = distinct((round((tx + x - x0) * k), round((ty + y - y0) * k)) for x, y in part)
                if layer == 'water':
                    ring = distinct((max(-40, min(width + 40, x)), max(-40, min(height + 40, y))) for x, y in line)
                    ring = simplify(ring + ring[:1], 0.7)[:-1]
                    if abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1]))) > 120:
                        water.append(ring)
                elif kind in TIERS and len(line) > 1 and any(-30 <= x <= width + 30 and -30 <= y <= height + 30 for x, y in line):
                    tier = TIERS[kind]
                    pieces[tier + (1 if ramp and tier < 2 else 0)].add(min(tuple(line), tuple(line[::-1])))
    roads = []
    for tier, lines in enumerate(pieces):
        shortest = (60 if metres < 10 else 120) / metres if tier == 3 else 3
        lines = [simplify(l, (0.6, 0.7, 0.8, 1.1)[tier]) for l in join([list(l) for l in sorted(lines)])]
        roads.append([l for l in lines if sum(math.dist(p, q) for p, q in zip(l, l[1:])) > shortest])
    out = {'name': name, 'size': [width, height], 'metres': metres, 'at': [round((south + north) / 2, 3), round((west + east) / 2, 3)],
           'roads': [pack(l) for l in roads], 'water': pack(water)}
    print(name, f'{width} x {height}', [len(l) for l in roads], 'roads by tier')
    bench = LIB / f'bench/{name}.json'
    if bench.exists():
        out['links'] = pack(follow(json.loads(bench.read_text()), roads, lambda lon, lat: ((X(lon) - x0) * k, (Y(lat) - y0) * k), metres, *BEND.get(name, ())), order=False)
    text = json.dumps(out, separators=(',', ':'))
    (LIB / 'maps').mkdir(exist_ok=True)
    (LIB / f'maps/{name}.json').write_text(text)
    print(f'  {len(text) // 1000} kB')


# --- finding a way along the drawn streets, for the scenes that send trips down them ----------------
def unpack(text):
    data, i, x, y, lines = base64.b64decode(text), 0, 0, 0, []
    while i < len(data):
        count, i = varint(data, i)
        lines.append([])
        for _ in range(count):
            dx, i = varint(data, i)
            dy, i = varint(data, i)
            x, y = x + ((dx >> 1) ^ -(dx & 1)), y + ((dy >> 1) ^ -(dy & 1))
            lines[-1].append((x, y))
    return lines


def placer(name):
    """Where a latitude and longitude fall on the map, in map units."""
    south, west, north, east, metres = AREAS[name]
    X = lambda lon: (lon + 180) / 360 * 2 ** ZOOM
    Y = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** ZOOM
    k = 40075016 * math.cos(math.radians((south + north) / 2)) / 2 ** ZOOM / metres
    return lambda lat, lon: ((X(lon) - X(west)) * k, (Y(lat) - Y(north)) * k)


def network(roads, cost, metres):
    """Every road as steps of about 30 m. cost: what a metre costs on each tier, or 0 to leave the tier out."""
    graph = collections.defaultdict(dict)
    for lines, each in zip(roads, cost):
        for line in lines if each else ():
            for p, q in zip(line, line[1:]):
                n = max(1, int(math.dist(p, q) * metres / 30))
                steps = distinct((round(p[0] + (q[0] - p[0]) * i / n), round(p[1] + (q[1] - p[1]) * i / n)) for i in range(n + 1))
                for a, b in zip(steps, steps[1:]):
                    graph[a][b] = graph[b][a] = min(math.dist(a, b) * metres * each, graph[a].get(b, math.inf))
    for a in list(graph):  # roads that pass one step apart meet
        for b in ((a[0] + 1, a[1]), (a[0], a[1] + 1), (a[0] + 1, a[1] + 1), (a[0] + 1, a[1] - 1)):
            if b in graph and b not in graph[a]:
                graph[a][b] = graph[b][a] = math.dist(a, b) * metres * max(cost)
    return graph


def nearest(places, p):
    return min(places, key=lambda q: math.dist(p, q))


def reach(graph, start, allowed=lambda p: True):
    """The cheapest way from start to everywhere: cost, and the step before."""
    cost, back, heap = {start: 0}, {start: None}, [(0, start)]
    while heap:
        c, p = heapq.heappop(heap)
        if c > cost[p]:
            continue
        for q, w in graph[p].items():
            if c + w < cost.get(q, math.inf) and allowed(q):
                cost[q], back[q] = c + w, p
                heapq.heappush(heap, (c + w, q))
    return cost, back


def trail(back, end):
    out = []
    while end is not None:
        out.append(end)
        end = back[end]
    return out[::-1]


if __name__ == '__main__':
    for area in sys.argv[1:] or AREAS:
        build(area)
