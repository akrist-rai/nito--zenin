"""What a building is taken for, what its signs say, and that its file can be read back."""

import json

import numpy as np
import pytest

from india.buildings import KINDS, assemble, corner, distant, kind, pack, paint, roofing, signs, tile
from india.streets import load


def test_what_was_mapped_wins_over_guesses():
    assert kind(5000, 20, use="temple") == "temple"
    assert kind(90, 6, use="house", places=[("fashion_and_apparel_store", 0.9)]) == "shop"
    assert kind(400, 40, name="Brigade Towers") == "flats"
    assert kind(400, 9, name="Sri Rama Temple") == "temple"


def test_height_and_size_decide_when_nothing_else_is_known():
    assert kind(90, 6) == "home"
    assert kind(400, 15) == "flats"
    assert kind(1500, 7) == "shed"


def test_a_monument_is_not_a_block_of_flats():
    assert kind(600, 26, name="Gateway of India", parts=True) == "monument"
    assert kind(150, 72, name="Qutb Minar", places=[("monument", 0.9)]) == "monument"
    assert kind(155, 72.5, name="Qutb Minar") == "monument"  # no flats are that thin
    assert kind(90, 9, name="Tomb of Balban") == "monument"
    assert kind(570, 40, places=[("monument", 0.92)], parts=True) == "monument"  # the India Gate has no name of its own
    # any other name alone is not enough, and other words in it are stronger
    assert kind(400, 40, name="Rose Minar") == "flats"
    assert kind(600, 26, name="Golden Gate") == "flats"
    assert kind(600, 26, name="Golden Gate Apartments", places=[("historic_site", 0.9)]) == "flats"
    assert kind(3000, 12, use="hospital", name="Gandhi Memorial", parts=True) == "hospital"
    # a shrine can be of any faith
    assert kind(3000, 12, use="shrine", name="Haji Ali Dargah") == "mosque"


def test_a_clinic_in_a_small_house_is_no_hospital():
    assert kind(80, 6, places=[("hospital", 0.9)]) == "home"
    assert kind(600, 12, places=[("hospital", 0.9)]) == "hospital"


def test_an_unsure_place_is_not_believed():
    assert kind(90, 6, places=[("restaurant", 0.4)]) == "home"
    assert signs("", [("restaurant", 0.4, "Maybe Cafe")]) == []


def test_signs_are_short_and_not_said_twice():
    out = signs("Brigade Corner", [("cafe", 0.9, "BRIGADE CORNER"), ("cafe", 0.9, "Cafe One, Jayanagar"), ("hotel", 0.8, "A" * 60), ("cafe", 0.8, "Four")])
    assert out == ["Brigade Corner", "Cafe One", "A" * 28]
    assert signs("", [("corporate_or_business_office", 0.9, "Somebody & Sons")]) == []


def test_tile_and_corner_agree():
    x, y = tile(77.6, 12.93)
    (west, north), (east, south) = corner(int(x), int(y)), corner(int(x) + 1, int(y) + 1)
    assert west <= 77.6 < east and south < 12.93 <= north


def test_a_file_can_be_read_back(tmp_path):
    ring = np.array([[77.6, 12.9], [77.6001, 12.9], [77.6001, 12.9001], [77.6, 12.9001]])
    hole = np.array([[77.60003, 12.90003], [77.60006, 12.90003], [77.60006, 12.90006]])
    rows = [dict(rings=[ring, hole], height=12.34, kind="flats", shops=2, signs=["Cafe One"], paint=None, roof=None), dict(rings=[ring], height=3, kind="home", shops=0, signs=[], paint="#FFC0CB", roof="gabled")]
    pack(tmp_path / "a.tile", "bengaluru", rows)
    head, a = load(tmp_path / "a.tile")
    assert head["count"] == 2 and head["signs"] == {"0": ["Cafe One"]} and head["paint"] == {"1": "#FFC0CB"} and head["roof"] == {"1": "gabled"}
    assert a["ring"].tolist() == [2, 1] and a["corner"].tolist() == [4, 3, 4]
    assert a["height"].tolist() == [123, 30] and [KINDS[k] for k in a["kind"]] == ["flats", "home"]
    east, north = (np.cumsum(half.reshape(4, -1).T.copy().view("<i4").ravel()) for half in np.split(a["step"], 2))
    assert (east[0], north[0]) == (77600000, 12900000) and (east[5], north[5]) == (77600060, 12900030)
    json.dumps(head)


def test_the_height_map_is_looked_up_in_the_right_folder():
    pytest.importorskip("s2sphere")
    from india.buildings import cells

    assert cells((77.38, 12.78, 77.82, 13.18)) == ["3bae4"]


def test_a_colour_that_was_only_named_becomes_paint():
    assert paint("#ff0000") == "#B5443A"  # "red"
    assert paint("#D4AB88") == "#D4AB88" and paint(None, "marble") == "#F1EEE6"
    assert paint("url(x)") is None and paint(None) is None


def roofs(**more):
    return {k: [more.get(k)] for k in ("roof_shape", "roof_height", "roof_color", "roof_direction", "roof_orientation")}


def test_a_roof_is_never_higher_than_its_building():
    r = roofing(roofs(roof_shape="onion", roof_height=9.0, roof_color="#FFE4B5", roof_direction=0.0), 0, 6)
    assert r == dict(roof="onion", rise=6, cap="#FFE4B5", lie=0, across=None)
    assert roofing(roofs(roof_shape="flat", roof_height=3.0), 0, 6)["rise"] is None


def square(x, y, side):
    shapely = pytest.importorskip("shapely")
    return shapely.box(x, y, x + side, y + side)


NOTHING = dict(roof=None, rise=None, cap=None, lie=None, across=None)


def whole(side, height):
    g = square(0, 0, side)
    return g, dict(rings=[np.array(g.exterior.coords)[:-1]], height=height, kind="monument", shops=0, signs=["Charminar"], paint="#FFE4B5", area=g.area, **NOTHING)


def test_the_parts_of_a_landmark_stand_on_each_other():
    g, b = whole(20, 19)
    parts = [(q, q, foot, top, None, NOTHING) for q, foot, top in ((square(0, 0, 4), 19.0, 53.0), (g, 0.0, 19.0), (square(5, 5, 10), 19.0, None))]
    main, *rest = assemble(b, parts, True, g, lambda m: 24.0, 19)
    assert main["height"] == 19 and main["signs"] == ["Charminar"] and "of" not in main
    assert [(r["base"], r["height"]) for r in rest] == [(19, 53), (19, 24)]  # what nobody measured comes from the height map
    assert all(r["of"] is main and r["signs"] == [] and r["paint"] == "#FFE4B5" and r["bare"] for r in rest)


def test_towers_that_were_mapped_without_their_base_get_one():
    g, b = whole(40, 60)
    parts = [(q, q, 0.0, 60.0, None, NOTHING) for q in (square(0, 0, 12), square(28, 28, 12))]
    out = assemble(b, parts, False, g, lambda m: 7.0, 60)
    assert sorted(o["height"] for o in out) == [7, 60, 60] and out[0]["height"] == 7
    assert len(assemble(b, parts, False, g, lambda m: 1.0, 60)) == 2  # there it is open ground


def test_the_space_below_an_arch_stays_open():
    g, b = whole(20, 45)
    lintel, piers = (g, g, 26.0, 38.0, None, NOTHING), [(q, q, 0.0, 36.0, None, NOTHING) for q in (square(0, 0, 7), square(13, 0, 7), square(0, 13, 7), square(13, 13, 7))]
    space = (square(1, 1, 18), square(1, 1, 18), 0.0, None, None, NOTHING)
    out = assemble(b, [space, lintel, *piers], True, g, lambda m: 38.0, 45)
    assert sorted((o.get("base", 0), o["height"]) for o in out) == [(0, 36)] * 4 + [(26, 38)]
    # with nothing to carry what is above, it is the wall below it
    assert sorted((o["base"], o["height"]) for o in assemble(b, [space, lintel], True, g, lambda m: 38.0, 45)) == [(0, 26), (26, 38)]


def test_a_mapped_outline_that_crosses_itself_is_no_reason_to_stop():
    shapely = pytest.importorskip("shapely")
    g, b = whole(20, 19)
    bow = shapely.Polygon([(0, 0), (10, 10), (10, 0), (0, 10)])
    assert len(assemble(b, [(bow, bow, 0.0, 19.0, None, NOTHING)], True, bow, lambda m: 5.0, 19)) == 1


def test_a_part_names_the_building_it_belongs_to(tmp_path):
    _, a = whole(20, 19)
    up = {**a, "height": 53.0, "base": 19.0, "of": a, "signs": []}
    pack(tmp_path / "a.tile", "delhi", [{**a, "signs": []}, a, up])
    head, _ = load(tmp_path / "a.tile")
    assert head["up"] == {"2": [19, 1]} and "cap" not in head
    pack(tmp_path / "b.tile", "delhi", [up])  # its building is not in this file
    assert load(tmp_path / "b.tile")[0]["up"] == {"0": [19]}


def test_from_far_away_only_the_high_ones_are_kept_and_nothing_floats():
    _, low = whole(0.001, 12)
    _, base = whole(0.001, 20)
    tower = {**base, "height": 80.0, "base": 12.0, "of": low}
    top = {**base, "height": 60.0, "base": 20.0, "of": base}
    out = distant([low, base, tower, top, {**base, "base": 19.0, "of": base}])
    assert [(b["height"], b["base"]) for b in out] == [(80, 0), (60, 20), (20, 0)]
    assert all(set(b) == {"rings", "height", "kind", "shops", "base"} for b in out)
