"""Build src/lib/landing/morning.json: one hour of Los Angeles as the trained ST-Mamba reads, weighs and forecasts it.

    python scripts/morning.py <traffic.npz> <run folder with best.pt and config.json> <graph_sensor_locations.csv>

Needs PyTorch and the map src/lib/maps/los-angeles.json (scripts/streets.py los-angeles). The recorded speeds are METR-LA
(CC BY 4.0, doi.org/10.5281/zenodo.5724362); detector positions come from the DCRNN release (MIT). The hour was chosen
because a jam forms in it. Speeds are in half mph, 0 where a detector gave nothing.
"""
import base64, collections, csv, json, math, pathlib, sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import torch

HERE = pathlib.Path(__file__).resolve()
ROOT = HERE.parents[3]
sys.path[:0] = [str(ROOT), str(HERE.parent)]
import streets  # noqa: E402
from dataset.traffic_dataset import Scaler, TrafficWindows  # noqa: E402
from model import st_mamba  # noqa: E402

HOUR = '2012-05-24 07:00:00'  # the last reading the model sees
HEARD = 10  # how many sensors to keep for each one that listens


def recorded(module, x, bias, log):
    """GraphAttention.forward, keeping the weights."""
    B, T, N, D = x.shape
    q, k, v = module.qkv(x).view(B, T, N, 3, module.h, module.hd).permute(3, 0, 1, 4, 2, 5)
    a = torch.softmax(q @ k.transpose(-1, -2) / math.sqrt(module.hd) + bias[:, None, None], -1)
    log.append(a.mean((0, 1, 2)))  # over the 12 readings and 4 heads
    return module.out((a @ v).transpose(2, 3).reshape(B, T, N, D))


def model_hour(world, run):
    config = json.loads((run / 'config.json').read_text())
    speeds, (first, last) = world['data'][:, :, 0], config['split_bounds']['val']
    model, saved = st_mamba.STMamba(world['adj']), torch.load(run / 'best.pt', map_location='cpu', weights_only=False)
    model.load_state_dict(saved.get('model', saved.get('state_dict', saved)))
    model.eval()
    scaler, log = Scaler(*config['scaler']), []
    windows = TrafficWindows(speeds[first:last], first, scaler, 288, int(world['start_dow']))
    now = list(world['timestamps']).index(HOUR)
    at = now - 11 - first
    if not 0 <= at < len(windows):
        raise SystemExit(f'{HOUR} is not in the validation days')
    forward = st_mamba.GraphAttention.forward
    st_mamba.GraphAttention.forward = lambda self, x, bias: recorded(self, x, bias, log)
    with torch.no_grad():
        forecast = scaler.inverse(model(windows[at][0][None])[0])[0].numpy()
    st_mamba.GraphAttention.forward = forward
    return speeds[now - 11:now + 1], forecast, speeds[now + 1:now + 13], torch.stack(log).mean(0).numpy()


def freeways(metres):
    """The number of the freeway nearest to a point, from the name layer of the tiles."""
    south, west, north, east, _ = streets.AREAS['los-angeles']
    world, place = 2 ** streets.ZOOM, streets.placer('los-angeles')
    X = lambda lon: int((lon + 180) / 360 * world)
    Y = lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * world)
    x0, y0 = place(math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * Y(north) / world)))), X(west) / world * 360 - 180)
    x1, _ = place(north, (X(west) + 1) / world * 360 - 180)
    size, address, found = x1 - x0, json.loads(streets.fetch('https://tiles.openfreemap.org/planet'))['tiles'][0], collections.defaultdict(list)
    tiles = [(x, y) for x in range(X(west), X(east) + 1) for y in range(Y(north), Y(south) + 1)]
    with ThreadPoolExecutor(6) as pool:
        for (tx, ty), tile in zip(tiles, pool.map(lambda t: streets.fetch(address.format(z=streets.ZOOM, x=t[0], y=t[1])), tiles)):
            for field, layer in streets.fields(tile):
                parts = list(streets.fields(layer)) if field == 3 else []
                if (1, b'transportation_name') not in parts:
                    continue
                keys = [v.decode() for f, v in parts if f == 3]
                values = [next((x.decode() if k == 1 else x for k, x in streets.fields(v)), None) for f, v in parts if f == 4]
                for row in (dict(streets.fields(v)) for f, v in parts if f == 2):
                    tags = streets.numbers(row.get(2, b''))
                    tag = {keys[k]: values[v] for k, v in zip(tags[::2], tags[1::2])}
                    if tag.get('class') == 'motorway' and tag.get('ref'):
                        for line in streets.shapes(streets.numbers(row[4])):
                            for (ax, ay), (bx, by) in zip(line, line[1:]):
                                for i in range(9):
                                    found[tag['ref']].append((x0 + (tx - X(west) + (ax + (bx - ax) * i / 8) / 4096) * size, y0 + (ty - Y(north) + (ay + (by - ay) * i / 8) / 4096) * size))
    return lambda p: min(found, key=lambda ref: min(math.dist(p, q) for q in found[ref]))


def links(points, ids, roads, metres):
    """Follow the freeway from each sensor to the next ones downstream. Road distances tell the two directions apart."""
    graph, far = streets.network(roads, [1, 4, 0, 0], metres), collections.defaultdict(dict)
    spot = {i: streets.nearest(graph, p) for i, p in zip(ids, points)}
    for a, b, metre in csv.reader((ROOT / 'data/real/distances_la_2012.csv').open()):
        if a in spot and b in spot and a != b:
            far[a][b] = float(metre)
    out, used = [], set()
    for a in ids:
        cost, back = streets.reach(graph, spot[a])
        good = {}
        for b, c in far[a].items():
            if c < 9000 and spot[a] != spot[b] and spot[b] in cost:
                way = streets.trail(back, spot[b])
                if abs(sum(map(math.dist, way, way[1:])) * metres - c) < 0.08 * c + 120:
                    good[b] = c, way
        for b, (c, way) in good.items():
            if not any(k != b and x < c and b in far[k] and x + far[k][b] <= c * 1.1 + 150 for k, (x, _) in good.items()):
                out.append((c, a, b, way))
    kept = []
    for c, a, b, way in sorted(out, key=lambda link: link[0]):
        steps = set(zip(way, way[1:]))
        if len(steps & used) < 0.6 * len(steps):  # two detectors in one place would draw the road twice
            used |= steps
            kept.append((ids.index(a), ids.index(b), streets.simplify(way, 0.6)))
    return kept


def main(data, run, places):
    world, area = np.load(data, allow_pickle=False), json.loads((streets.LIB / 'maps/los-angeles.json').read_text())
    ids = [str(i) for i in world['sensor_ids']]
    where = {r['sensor_id']: (float(r['latitude']), float(r['longitude'])) for r in csv.DictReader(open(places))}
    place = streets.placer('los-angeles')
    points = [place(*where[i]) for i in ids]
    past, forecast, seen, weight = model_hour(world, pathlib.Path(run))
    drawn, name = links(points, ids, [streets.unpack(r) for r in area['roads']], area['metres']), freeways(area['metres'])
    own, road = np.diag(weight).copy(), world['adj'] > 0
    others = weight - np.diag(own)
    heard = np.argsort(-others, 1)[:, :HEARD]
    whole = lambda speeds: base64.b64encode(np.clip(np.rint(speeds), 0, 255).astype(np.uint8).tobytes()).decode()
    half = lambda speeds: whole(np.floor(speeds * 2))
    observed = seen > 0
    out = {
        'hour': HOUR[:16], 'lines': streets.pack([way for *_, way in drawn], order=False), 'ends': [[a, b] for a, b, _ in drawn],
        'sensors': [[round(x), round(y)] for x, y in points], 'freeway': [name(p) for p in points],
        'past': half(past), 'forecast': half(forecast), 'seen': half(seen),
        'heard': base64.b64encode(heard.astype(np.uint8).tobytes()).decode(),
        'weight': whole(np.take_along_axis(others, heard, 1) * 1000), 'listened': [round(float(v), 2) for v in others.sum(0)],
        'own': round(float(own.mean()), 4), 'neighbours': round(float((others * road).sum(1).mean()), 4),
        'error': round(float(np.abs(forecast - seen)[observed].mean()), 2),
        'unchanged': round(float(np.abs(past[-1] - seen)[observed & (np.broadcast_to(past[-1] > 0, seen.shape))].mean()), 2),
    }
    text = json.dumps(out, separators=(',', ':'))
    (streets.LIB / 'landing/morning.json').write_text(text)
    top = np.sort(others.sum(0))[::-1]
    print(f'{len(drawn)} links, {len(text) // 1000} kB; error {out["error"]} against {out["unchanged"]}; own {out["own"]}, neighbours {out["neighbours"]}, ten most heard {top[:10].sum() / 207:.3f}')
    print(collections.Counter(out['freeway']).most_common())


if __name__ == '__main__':
    main(*sys.argv[1:])
