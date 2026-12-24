"""Bus readings put onto streets, on a hand-made town."""
import numpy as np
import pytest

from india.flow import flows, match
from india.streets import build

# 1 to 2 to 3 runs east (about 1.1 km), 4-2-5 crosses it going north. All streets are residential unless said.
NODES = {1: (77.600, 12.970), 2: (77.605, 12.970), 3: (77.610, 12.970), 4: (77.605, 12.965), 5: (77.605, 12.975)}


def way(nodes, highway="residential"):
    return {"tags": {"highway": highway}, "nodes": nodes}


@pytest.fixture
def town():
    header, arrays = build([way([1, 2, 3], "primary"), way([4, 2, 5])], NODES, "test", "now")
    a = dict(arrays)
    where = {(round(x * 1e6), round(y * 1e6)): n for n, (x, y) in NODES.items()}
    name = [where[tuple(p)] for p in a["xy"].reshape(-1, 2).tolist()]
    return dict(header, id="town"), a, {(name[f], name[t]): i for i, (f, t) in enumerate(zip(a["from"], a["to"]))}


def link(line, speed=10.0, free=20.0, following=12.0, profile=15.0):
    return dict(id="test:a|b", line=[list(p) for p in line], speed=speed, free=free, next_hour_kmh=following, profile=[profile] * 24)


def snapshot(*rows):
    return dict(city="test", source_updated=1798040777, rows=list(rows))


def table(header, arrays):
    a = dict(arrays)
    return a["table"].reshape(-1, 26)[a["row"]]


def test_only_the_direction_of_the_bus(town):
    header, a, s = town
    found, = match(header, a, [link([NODES[1], NODES[2]])])
    assert found.tolist() == [s[1, 2]]


def test_a_little_beside_the_street_still_counts(town):
    header, a, s = town
    found, = match(header, a, [link([(77.600, 12.97012), (77.605, 12.97012), (77.610, 12.97012)])])  # 13 m to the side
    assert set(found.tolist()) == {s[1, 2], s[2, 3]}


def test_crossing_a_street_does_not_count(town):
    header, a, s = town
    found, = match(header, a, [link([(77.6025, 12.966), (77.6025, 12.974)])])
    assert found.tolist() == []


def test_part_of_a_street_is_not_enough(town):
    header, a, s = town
    found, = match(header, a, [link([NODES[1], (77.602, 12.970)])])  # 40% of the street
    assert found.tolist() == []


def test_values(town):
    header, a, s = town
    head, arrays = flows(header, a, snapshot(link([NODES[1], NODES[2]])))
    row = table(head, arrays)[s[1, 2]]
    assert row[0] == 100 and row[1] == 120 and set(row[2:]) == {150}
    assert head["streets"] == "town" and head["readings"] == 1798040777 and head["forecast"] is True


def test_two_buses_on_one_street_are_averaged(town):
    header, a, s = town
    both = snapshot(link([NODES[1], NODES[2]], speed=10), link([NODES[1], NODES[2]], speed=6))
    assert table(*flows(header, a, both))[s[1, 2]][0] == 80


def test_a_street_without_a_bus_takes_its_kind(town):
    header, a, s = town
    full = table(*flows(header, a, snapshot(link([NODES[1], NODES[2]], speed=8), link([NODES[4], NODES[2]], speed=16))))
    assert full[s[2, 1]][0] == full[s[3, 2]][0] == 80  # primary
    assert full[s[2, 5]][0] == 160  # residential


def test_faster_than_free_is_free(town):
    header, a, s = town
    assert table(*flows(header, a, snapshot(link([NODES[1], NODES[2]], speed=33))))[s[1, 2]][0] == 200


def test_without_a_forecast(town):
    header, a, s = town
    head, arrays = flows(header, a, snapshot(link([NODES[1], NODES[2]], following=None)))
    assert head["forecast"] is False
    assert table(head, arrays)[s[1, 2]][1] == 150  # the usual speed


def test_missing_hours_take_the_mean_of_the_others(town):
    header, a, s = town
    one = link([NODES[1], NODES[2]])
    one["profile"][5] = None
    assert table(*flows(header, a, snapshot(one)))[s[1, 2]][2 + 5] == 150


def test_no_usable_bus(town):
    header, a, _ = town
    with pytest.raises(ValueError, match="no bus"):
        flows(header, a, snapshot(link([NODES[1], NODES[2]], free=None)))
