"""A tower on a low base is found in the height map, and the blur at an edge is not taken for one."""

import numpy as np
import pytest

pytest.importorskip("shapely")
pytest.importorskip("rasterio")
import shapely
from scipy import ndimage

from india.massing import CELL, levels, split


def scene(blocks, wide=80, high=60, margin=20):
    """A height map of boxes (x0, y0, x1, y1, height), blurred as the real one is, with the cells of the first box."""
    n, m = int((wide + 2 * margin) / CELL), int((high + 2 * margin) / CELL)
    x, y = np.meshgrid((np.arange(n) + 0.5) * CELL - margin, high + margin - (np.arange(m) + 0.5) * CELL)
    z = np.zeros((m, n))
    for x0, y0, x1, y1, h in blocks:
        z[(x > x0) & (x < x1) & (y > y0) & (y < y1)] = h
    x0, y0, x1, y1, _ = blocks[0]
    return shapely.box(x0, y0, x1, y1), (x > x0) & (x < x1) & (y > y0) & (y < y1), ndimage.gaussian_filter(z, 1.1), -margin, high + margin


def test_the_best_place_to_divide():
    at, apart = split(np.array([4, 5, 6, 40, 41, 42.0]))
    assert 6 < at < 40 and apart == pytest.approx(36)


def test_a_tower_on_a_low_base():
    shape, *rest = scene([(0, 0, 80, 60, 10), (10, 12, 40, 44, 60)])
    base, tower = levels(shape, *rest)
    assert base[0].equals(shape) and base[1] == 0 and base[2] == pytest.approx(10, abs=1)
    assert tower[1] == base[2] and tower[2] == pytest.approx(60, abs=3)
    real = shapely.box(10, 12, 40, 44)
    assert tower[0].intersection(real).area / tower[0].union(real).area > 0.85


def test_a_plain_block_stays_one_block():
    assert levels(*scene([(0, 0, 80, 60, 30)])) == []
    assert levels(*scene([(0, 0, 24, 24, 45)])) == []


def test_two_towers_and_a_wall_they_share_with_the_base():
    shape, *rest = scene([(0, 0, 80, 60, 8), (0, 0, 24, 60, 50), (56, 0, 80, 60, 32)])
    base, *towers = levels(shape, *rest)
    assert base[2] == pytest.approx(8, abs=1) and sorted(round(t[2] / 10) for t in towers) == [3, 5]
    west = min(towers, key=lambda t: t[0].bounds[0])[0].bounds
    assert west[0] == pytest.approx(0) and west[1] == pytest.approx(0) and west[3] == pytest.approx(60)  # up to the wall


def test_a_mapped_height_is_that_of_the_tower():
    shape, *rest = scene([(0, 0, 80, 60, 10), (10, 12, 40, 44, 60)])
    assert levels(shape, *rest, known=72)[1][2] == 72
    assert levels(shape, *rest, known=11) == []  # the high part belongs to something else


def test_nothing_is_made_up_where_nothing_was_seen():
    shape, own, seen, *at = scene([(0, 0, 80, 60, 10), (10, 12, 40, 44, 60)])
    assert levels(shape, own, np.full_like(seen, np.nan), *at) == []


def test_an_outline_that_crosses_itself_is_no_reason_to_stop():
    shape, *rest = scene([(0, 0, 80, 60, 10), (10, 12, 40, 44, 60)])
    crossed = shapely.Polygon([(0, 0), (80, 0), (80, 60), (0, 60), (0, 30), (4, 34), (4, 30), (0, 34)])
    assert not crossed.is_valid
    assert levels(crossed, *rest)[1][2] == pytest.approx(60, abs=3)
