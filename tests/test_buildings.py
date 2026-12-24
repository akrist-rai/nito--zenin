"""What a building is taken for, what its signs say, and that its file can be read back."""

import json

import numpy as np
import pytest

from india.buildings import KINDS, corner, kind, pack, signs, tile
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
    assert a["first"].tolist() == [0, 2, 3] and a["corner"].tolist() == [0, 4, 7, 11]
    assert a["height"].tolist() == [123, 30] and [KINDS[k] for k in a["kind"]] == ["flats", "home"]
    assert a["xy"][:2].tolist() == [77600000, 12900000]
    json.dumps(head)


def test_the_height_map_is_looked_up_in_the_right_folder():
    pytest.importorskip("s2sphere")
    from india.buildings import cells

    assert cells((77.38, 12.78, 77.82, 13.18)) == ["3bae4"]
