"""The street builder, on a hand-made town."""
import math

import numpy as np
import pytest
import requests

from india.streets import SERVERS, ask, build, load, places, write

NONE = 0xFFFFFFFF
# About 111 m per step. 1-2-3 runs east, 4-2-5 crosses it in the middle, 6-7 is an island, 8-9-10-11 a roundabout touching 3.
NODES = {
    1: (77.600, 12.970), 2: (77.601, 12.970), 3: (77.602, 12.970), 4: (77.601, 12.969), 5: (77.601, 12.971),
    6: (77.650, 12.990), 7: (77.651, 12.990), 8: (77.603, 12.970), 9: (77.6035, 12.9705), 10: (77.604, 12.970), 11: (77.6035, 12.9695),
}


def way(nodes, highway="residential", **tags):
    return {"type": "way", "id": hash(tuple(nodes)) % 10**6, "nodes": list(nodes), "tags": {"highway": highway, **tags}}


def town(*ways):
    header, arrays = build(list(ways), NODES, "test", "2026-12-23T00:00:00Z")
    return header, dict(arrays)


def streets(header, a):
    """Every street as (from, to) in the node numbers of the town."""
    where = {(round(x * 1e6), round(y * 1e6)): n for n, (x, y) in NODES.items()}
    name = [where[tuple(p)] for p in a["xy"].reshape(-1, 2).tolist()]
    return {(name[f], name[t]): i for i, (f, t) in enumerate(zip(a["from"], a["to"]))}


def metres(p, q):
    (x, y), (u, v) = [map(math.radians, NODES[n]) for n in (p, q)]
    return 2 * 6371008.8 * math.asin(math.sqrt(math.sin((v - y) / 2) ** 2 + math.cos(y) * math.cos(v) * math.sin((u - x) / 2) ** 2))


def test_junctions_split_streets():
    header, a = town(way([1, 2, 3]), way([4, 2, 5]))
    s = streets(header, a)
    assert set(s) == {(1, 2), (2, 1), (2, 3), (3, 2), (4, 2), (2, 4), (2, 5), (5, 2)}
    for (p, q), i in s.items():
        assert a["metres"][i] == pytest.approx(metres(p, q), rel=0.005)
    assert header["edges"] == 8 and header["nodes"] == 5
    for n in range(header["nodes"]):
        assert (a["from"][a["first"][n]:a["first"][n + 1]] == n).all()


def test_a_bend_stays_a_bend():
    header, a = town(way([1, 2, 5]))
    s = streets(header, a)
    assert set(s) == {(1, 5), (5, 1)}
    i = s[1, 5]
    assert a["shape"][2 * a["shape_first"][i]:2 * a["shape_first"][i + 1]].tolist() == [77601000, 12970000]
    assert a["metres"][i] == pytest.approx(metres(1, 2) + metres(2, 5), rel=0.005)


def test_one_way():
    # 1 to 2 only, back over 4: every junction must still reach every other
    header, a = town(way([1, 2], oneway="yes"), way([1, 4], oneway="-1"), way([2, 4]))
    s = streets(header, a)
    assert set(s) == {(1, 2), (4, 1), (2, 4), (4, 2)}
    assert a["twin"][s[1, 2]] == NONE
    assert a["twin"][s[2, 4]] == s[4, 2] and a["twin"][s[4, 2]] == s[2, 4]


def test_roundabouts_go_one_way():
    header, a = town(way([3, 8]), way([8, 9, 10, 11, 8], junction="roundabout"), way([10, 5]))
    s = streets(header, a)
    assert (8, 10) in s and (10, 8) in s
    assert a["twin"][s[8, 10]] == NONE and a["twin"][s[10, 8]] == NONE


def test_unreachable_parts_are_dropped():
    header, a = town(way([1, 2, 3]), way([4, 2, 5]), way([6, 7]))
    assert not {6, 7} & {n for pair in streets(header, a) for n in pair}


@pytest.mark.parametrize("closed", [
    way([2, 5], access="private"), way([2, 5], motor_vehicle="no"), way([2, 5], "footway"), way([2, 5], "service"),
])
def test_closed_to_cars(closed):
    header, a = town(way([1, 2, 3]), closed)
    assert 5 not in {n for pair in streets(header, a) for n in pair}


def test_speed():
    header, a = town(way([1, 2]), way([2, 3], "trunk", maxspeed="30"), way([2, 4], "primary", maxspeed="signals"), way([2, 5], "motorway_link"))
    s = streets(header, a)
    assert [a["free"][s[p]] for p in ((1, 2), (2, 3), (2, 4))] == [20, 30, 40]
    assert header["kinds"][a["kind"][s[2, 3]]] == "trunk"


def test_names():
    header, a = town(way([1, 2], name="ಮುಖ್ಯ", **{"name:en": "Main Road"}), way([2, 3]))
    s = streets(header, a)
    assert header["names"][a["name"][s[1, 2]]] == "Main Road" and header["names"][a["name"][s[2, 3]]] == ""


def test_file_round_trip(tmp_path):
    header, arrays = build([way([1, 2, 3], name="Road"), way([4, 2, 5])], NODES, "test", "now")
    write(tmp_path / "a", header, arrays)
    head, back = load(tmp_path / "a")
    assert head["city"] == "test" and head["names"] == ["", "Road"]
    for name, value in arrays:
        assert back[name].dtype == value.dtype and np.array_equal(back[name], value)
    changed = [(n, v + 1 if n == "metres" else v) for n, v in arrays]
    write(tmp_path / "b", header, changed)
    assert load(tmp_path / "b")[0]["id"] != head["id"]


def test_places():
    header, arrays = build([way([1, 2, 3], name="Main Road"), way([4, 2, 5])], NODES, "test", "now")
    found = places([
        {"type": "way", "id": 1, "center": {"lon": 77.6010004, "lat": 12.9702}, "tags": {"amenity": "hospital", "name": "City Hospital"}},
        {"type": "node", "id": 2, "lon": 77.6011, "lat": 12.9703, "tags": {"amenity": "hospital", "name": "City Hospital"}},
        {"type": "node", "id": 3, "lon": 77.602, "lat": 12.971, "tags": {"place": "suburb", "name": "Old Town"}},
    ], header, dict(arrays))
    assert found[0] == ["City Hospital", "hospital", 77.601, 12.9702, "Old Town"]
    assert [p[0] for p in found].count("City Hospital") == 1
    assert ["Old Town", "area"] in [p[:2] for p in found]
    street = next(p for p in found if p[1] == "street")
    assert street[0] == "Main Road" and street[4] == "Old Town" and 77.6 <= street[2] <= 77.602


def test_small_areas_are_told_apart_from_big_ones():
    header, arrays = build([way([1, 2, 3], name="Main Road")], NODES, "test", "now")
    place = lambda i, x, kind, name: {"type": "node", "id": i, "lon": x, "lat": 12.97, "tags": {"place": kind, "name": name}}
    found = places([place(1, 77.6, "neighbourhood", "Green Park"), place(2, 77.61, "suburb", "Green Park"), place(3, 77.601, "suburb", "Old Town")], header, dict(arrays))
    assert [p for p in found if p[0] == "Green Park"] == [["Green Park", "area", 77.61, 12.97, ""], ["Green Park", "neighbourhood", 77.6, 12.97, "Old Town"]]


def test_a_busy_server_is_followed_by_the_next(monkeypatch, tmp_path):
    asked = []

    class Reply:
        def __init__(self, url):
            self.url = url

        def raise_for_status(self):
            if self.url == SERVERS[0]:
                raise requests.HTTPError("502")

        def json(self):
            return {"elements": []}

    monkeypatch.setattr(requests, "post", lambda url, **_: asked.append(url) or Reply(url))
    monkeypatch.setattr("time.sleep", lambda _: None)
    assert ask("query", tmp_path / "a.json") == {"elements": []}
    assert asked == list(SERVERS[:2])


def test_lanes_and_bridges_are_kept():
    header, a = town(way([1, 2], "primary", lanes="4"), way([2, 3], "primary", bridge="yes", lanes="two"), way([4, 2, 5], tunnel="yes"))
    got = {(int(f), int(t)): (int(n), int(v)) for f, t, n, v in zip(a["from"], a["to"], a["lanes"], a["level"])}
    assert sorted(set(got.values())) == [(0, 1), (0, 2), (4, 0)]
