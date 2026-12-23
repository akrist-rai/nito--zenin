"""Nito Zenin allocation on a published road network, with and without rebalancing.

    git clone https://github.com/bstabler/TransportationNetworks
    python rebalance.py TransportationNetworks/Anaheim

The first pass is the documented greedy rule. Each later pass removes one packet of
vehicles, adds any newly cheaper route, and places the packet again. Delay follows the
dataset's BPR curve. Standard library only.
"""
import heapq
import pathlib
import re
import sys


def read(folder):
    folder = pathlib.Path(folder)
    net = next(folder.glob("*_net.tntp")).read_text()
    first = int(re.search(r"FIRST THRU NODE>\s*(\d+)", net).group(1))
    links = []
    for line in net.split("<END OF METADATA>")[1].splitlines():
        a = line.split()
        if len(a) > 9 and a[0].isdigit():
            links.append((int(a[0]), int(a[1]), float(a[2]), float(a[4]), float(a[5]), float(a[6])))
    demand, origin = [], None
    trips = next(folder.glob("*_trips.tntp")).read_text().split("<END OF METADATA>")[1]
    for part in re.split(r"(Origin\s+\d+)", trips):
        head = re.match(r"Origin\s+(\d+)", part)
        if head:
            origin = int(head.group(1))
            continue
        for d, v in re.findall(r"(\d+)\s*:\s*([\d.]+)", part):
            if float(v) > 0 and int(d) != origin:
                demand.append((origin, int(d), float(v)))
    index = {(l[0], l[1]): i for i, l in enumerate(links)}
    published = [0.0] * len(links)
    for line in next(folder.glob("*_flow.tntp")).read_text().splitlines()[1:]:
        a = line.split()
        if len(a) >= 4:
            published[index[int(a[0]), int(a[1])]] = float(a[2])
    return first, links, demand, published


def time_on(link, x):
    _, _, capacity, free, b, power = link
    return free * (1 + b * (x / capacity) ** power)


def total_time(links, x):
    return sum(v * time_on(l, v) for l, v in zip(links, x))


def shortest_paths(first, links, demand, cost):
    out = {}
    for i, link in enumerate(links):
        out.setdefault(link[0], []).append(i)
    trees = {}
    for origin in dict.fromkeys(o for o, _, _ in demand):
        dist, back, heap = {origin: 0.0}, {}, [(0.0, origin)]
        while heap:
            d, n = heapq.heappop(heap)
            if d > dist[n] or (n != origin and n < first):
                continue
            for i in out.get(n, []):
                v, m = d + cost[i], links[i][1]
                if m not in dist or v < dist[m]:
                    dist[m], back[m] = v, i
                    heapq.heappush(heap, (v, m))
        trees[origin] = back
    paths = []
    for origin, node, _ in demand:
        path = []
        while node != origin:
            path.append(trees[origin][node])
            node = links[path[-1]][0]
        paths.append(tuple(reversed(path)))
    return paths


def marginal_cost(link, x):
    _, _, capacity, free, b, power = link
    return free * (1 + b * (power + 1) * (x / capacity) ** power)


def assign(first, links, demand, packet, passes=10, detour=0.2, rank="delay"):
    """Yield total network time after each pass."""
    routes = [dict() for _ in demand]

    def offer(paths):
        for known, path in zip(routes, paths):
            known[path] = None

    cost = [l[3] for l in links]
    offer(shortest_paths(first, links, demand, cost))
    mean = [0.0] * len(links)
    for k in range(6):
        paths = shortest_paths(first, links, demand, cost)
        offer(paths)
        x = [0.0] * len(links)
        for path, (_, _, v) in zip(paths, demand):
            for i in path:
                x[i] += v
        mean = [m + (v - m) / (k + 1) for m, v in zip(mean, x)]
        cost = [marginal_cost(l, v) for l, v in zip(links, mean)]

    need = [int(v / packet + 0.5) for _, _, v in demand]
    scale = sum(v for _, _, v in demand) / (sum(need) * packet)
    x = [0.0] * len(links)
    held = [[None] * n for n in need]

    def choose(k, documented):
        scored = []
        for path in routes[k]:
            excess = added = eta = 0.0
            for i in path:
                v = x[i]
                after = time_on(links[i], v + packet)
                excess += min(1.0, max(0.0, 1 - (links[i][2] - v) / packet))
                added += (v + packet) * after - v * time_on(links[i], v)
                eta += after
            scored.append((excess if documented else 0.0, added, eta, path))
        limit = min(s[2] for s in scored) * (1 + detour)
        return min((s for s in scored if s[2] <= limit), key=lambda s: s[:3])[3]

    def put(path, sign):
        for i in path:
            x[i] += sign * packet

    for p in range(passes):
        if p:
            offer(shortest_paths(first, links, demand, [marginal_cost(l, v) for l, v in zip(links, x)]))
        for r in range(max(need)):
            for k, n in enumerate(need):
                if r >= n:
                    continue
                if p:
                    put(held[k][r], -1)
                held[k][r] = choose(k, p == 0 or rank == "documented")
                put(held[k][r], 1)
        if not p:
            for paths, known in zip(held, routes):
                paths.sort(key=list(known).index)  # revisit route by route, as the page does
        yield total_time(links, [v * scale for v in x])


if __name__ == "__main__":
    folder = sys.argv[1]
    first, links, demand, published = read(folder)
    baseline = total_time(links, published)
    packet = 100 if "Sioux" in folder else 10
    print(f"published equilibrium: {baseline:,.0f} vehicle-minutes")
    for rank in ("documented", "delay"):
        print(f"ranking by {rank}")
        for number, total in enumerate(assign(first, links, demand, packet, rank=rank), 1):
            print(f"  pass {number:2d}: {100 * (total / baseline - 1):+.2f}% against equilibrium")
