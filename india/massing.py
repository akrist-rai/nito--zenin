"""The form of a building inside its outline: a tower on a low base is two levels and not one high block.

The height map of india/buildings.py is only sharp to about 4 m and blurs every edge, so a level counts when it is wide enough to be seen for sure.
"""

import numpy as np

CELL = 2.0  # metres: the grid the levels are looked for on
STEP = 5.0  # metres: a smaller step is not told from noise
WIDE = 2  # cells: anything narrower than twice this on either side of a step is the blur of an edge
SMALL = 100  # square metres: the smallest level


def split(values):
    """The height that divides some heights best into low and high ones, and how far the middles of the two lie apart."""
    v = np.sort(values)
    n, total = np.arange(1, len(v)), np.cumsum(v)
    low, high = total[:-1] / n, (total[-1] - total[:-1]) / (len(v) - n)
    i = int(np.argmax(n * (len(v) - n) * (high - low) ** 2))
    return (v[i] + v[i + 1]) / 2, high[i] - low[i]


def opened(mask):
    """The parts of a mask that are wide and large enough."""
    from scipy import ndimage

    round_ = np.hypot(*np.mgrid[-WIDE : WIDE + 1, -WIDE : WIDE + 1]) <= WIDE + 0.3
    out = ndimage.binary_opening(mask, round_)
    label, n = ndimage.label(out)
    size = np.bincount(label.ravel(), minlength=n + 1) * CELL**2
    size[0] = 0
    return size[label] >= SMALL


def solid(shape):
    """An outline without places where it crosses itself, and without the lines that repairing them leaves."""
    import shapely

    return shapely.make_valid(shape, method="structure", keep_collapsed=False)


def common(a, b):
    """What two outlines share. One that was turned may touch itself by a hair, which stops the exact way; a grid of a centimetre does not mind."""
    import shapely

    return shapely.intersection(solid(a), solid(b), grid_size=0.01)


def outline(mask, west, north, shape):
    """The outline of a level, square to its building where it is nearly a rectangle, and up to the wall where it comes close."""
    import shapely
    from rasterio.features import shapes
    from rasterio.transform import from_origin
    from shapely import affinity

    frame = shapely.oriented_envelope(shape)
    c = shapely.get_coordinates(frame)
    a, b = c[1] - c[0], c[2] - c[1]
    way = a if np.hypot(*a) >= np.hypot(*b) else b
    turn, middle = float(np.degrees(np.arctan2(way[1], way[0]))), (c[0, 0], c[0, 1])
    straight = affinity.rotate(shape, -turn, origin=middle)
    walls, out = straight.bounds, []
    for g, v in shapes(mask.astype("uint8"), mask, transform=from_origin(west, north, CELL, CELL)):
        g = affinity.rotate(shapely.geometry.shape(g), -turn, origin=middle)
        x0, y0, x1, y1 = g.simplify(CELL * 1.5).bounds
        box = [e if abs(e - w) < 5 else e + s * CELL / 2 for e, w, s in zip((x0, y0, x1, y1), walls, (1, 1, -1, -1))]
        box = [w if abs(e - w) < 5 else e for e, w in zip(box, walls)]
        room = common(shapely.box(*box), straight)
        g = room if g.area > 0.74 * room.area else common(g.buffer(CELL, join_style="mitre").simplify(CELL * 1.5), straight)
        g = solid(affinity.rotate(g, turn, origin=middle))
        out += [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and p.area >= SMALL * 0.6]
    return out


def levels(shape, own, seen, west, north, known=None):
    """The levels of one building from the ground up, as [(outline, foot, top)], or nothing when it is one block.

    own: which cells lie in it. seen: heights of the cells, NaN where another building stands in the way. known: its mapped height."""
    from scipy import ndimage

    out = []

    def look(mask, foot, base, deep):
        """Splits what stands on a level. Returns the height of its low part, or nothing."""
        good = mask & np.isfinite(seen)
        if good.sum() * CELL**2 < 2.5 * SMALL:
            return None
        at, apart = split(seen[good])
        if apart < max(STEP, 0.2 * np.percentile(seen[good], 95)):
            return None
        low = opened(mask & (np.nan_to_num(seen, nan=-1) < at) & good)
        high = opened(mask & ~low)
        if not low.any() or not high.any():
            return None
        clear = low & ~ndimage.binary_dilation(high, iterations=2)
        bottom = float(np.percentile(seen[clear if clear.sum() > 8 else low], 60))
        tops = []
        label, n = ndimage.label(high)
        for i in range(1, n + 1):
            one = label == i
            v = seen[one & good]
            if not len(v):
                continue
            top = float(np.percentile(v, 85))
            if top - bottom < STEP:
                continue
            tops.append((one, top))
        if not tops:
            return None
        bottom = max(bottom, foot + 3.0)
        for one, top in tops:
            parts = outline(one, west, north, base)
            for p in parts:
                further = look(one, bottom, p, deep - 1) if deep and len(parts) == 1 else None
                out.append((p, bottom, further or top))
        return bottom

    first = look(own, 0.0, shape, 1)
    if first is None:
        return []
    if known:  # a mapped height is that of the highest part
        most = max(top for _, _, top in out)
        if known < first + STEP:
            return []
        out[:] = [(p, foot, known if top == most else min(top, known)) for p, foot, top in out]
        out[:] = [(p, foot, top) for p, foot, top in out if top > foot + 1]
    return [(shape, 0.0, first), *sorted(out, key=lambda q: q[1])] if out else []
