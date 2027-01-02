# Run: uv run --python 3.13 --with pytest --with numpy==2.3.3 --with shapely==2.1.2 --with pyproj==3.8.0 --with mapbox-earcut==1.0.3 --with pillow==11.3.0 pytest model/scripts/test_build_massing.py -q
import sys
from pathlib import Path

import numpy as np
import pytest
from shapely.geometry import LineString, Point, Polygon, box

sys.path.insert(0, str(Path(__file__).parent))
from build_massing import EAVE_M, EXAG, GLASS, HOUSE, MIDRISE, SHOP, STOREY_M, building_mesh, gables, kind_of, street_walls  # noqa: E402
from build_walls import LAYERS, pictures  # noqa: E402

HOME, FAR_OUT = {"building": "house"}, 3000.0
L_SHAPE = Polygon([(0, 0), (12, 0), (12, 6), (5, 6), (5, 13), (0, 13)])


def mesh(shape, tags=HOME, storeys=2, dist=FAR_OUT, shops=()):
    pos, col, idx = building_mesh("way/1", tags, shape, 100.0, 100.0, storeys * STOREY_M, dist, False, shops)
    return np.array(pos, float), np.array(col), np.array(idx).reshape(-1, 3)


def roof_at(pos, idx, x, y):
    """The highest surface over a point, in metres above the floor."""
    best = -np.inf
    for t in idx:
        a, b, c = pos[t]
        m = np.array([[b[0] - a[0], c[0] - a[0]], [b[1] - a[1], c[1] - a[1]]])
        if abs(np.linalg.det(m)) < 1e-9:
            continue
        u, v = np.linalg.solve(m, [x - a[0], y - a[1]])
        if u >= -1e-9 and v >= -1e-9 and u + v <= 1 + 1e-9:
            best = max(best, a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]))
    return best - 100.0 * EXAG


def test_eaves_stick_out_past_the_walls():
    pos, _, idx = mesh(box(0, 0, 12, 8))
    assert pos[:, 1].min() == pytest.approx(-EAVE_M) and pos[:, 1].max() == pytest.approx(8 + EAVE_M)
    assert roof_at(pos, idx, 6, 4) > 2 * STOREY_M + 1                     # the ridge over the middle
    assert roof_at(pos, idx, 6, -EAVE_M / 2) < 2 * STOREY_M               # the eave hangs below the wall's top


def test_an_l_shaped_house_has_a_gable_on_each_wing():
    assert len(gables(HOME, L_SHAPE, 2 * STOREY_M, FAR_OUT)) == 2
    pos, _, idx = mesh(L_SHAPE)
    eaves = 2 * STOREY_M
    assert roof_at(pos, idx, 8, 3) > eaves + 0.5 and roof_at(pos, idx, 2.5, 10) > eaves + 0.5
    for x, y in ((0.3, 0.3), (11.7, 5.7), (4.7, 12.7), (2.5, 6.2), (4.9, 5.9)):   # no hole: corners and the joint are covered
        assert roof_at(pos, idx, x, y) > eaves - 0.3, (x, y)


def test_a_round_or_central_building_stays_flat():
    assert gables(HOME, Point(0, 0).buffer(6), 2 * STOREY_M, FAR_OUT) == []
    assert gables(HOME, box(0, 0, 12, 8), 2 * STOREY_M, 100.0) == []


def test_a_tall_building_has_a_set_back_top_floor():
    pos, _, idx = mesh(box(0, 0, 20, 15), {"building": "commercial"}, 6, 100.0)
    assert roof_at(pos, idx, 10, 7) == pytest.approx(6 * STOREY_M)
    assert roof_at(pos, idx, 0.5, 7) == pytest.approx(5 * STOREY_M)
    pos, _, idx = mesh(box(0, 0, 20, 15), {"building": "commercial"}, 4, 100.0)
    assert roof_at(pos, idx, 0.5, 7) == pytest.approx(4 * STOREY_M)


def test_the_kind_of_building_is_in_the_wall_bits():
    assert kind_of({"building": "house"}, 2, "way/1") == HOUSE
    assert kind_of({"building": "yes"}, 4, "way/1") == MIDRISE
    assert kind_of({"building": "office"}, 5, "way/1") == MIDRISE
    assert kind_of({"building": "commercial"}, 10, "way/486013236") == GLASS      # City Hub: a street photo shows it
    _, col, _ = mesh(box(0, 0, 12, 8))
    assert set(col[:, 3] // 64) == {HOUSE}


def test_a_shopfront_stands_only_on_the_wall_that_faces_the_street():
    shape = box(0, 0, 10, 8)
    walls = street_walls(shape, [LineString([(-50, -6), (50, -6)])])          # a road along the south side
    assert len(walls) == 1
    (a, b), = walls
    assert a[1] == b[1] == 0
    pos, col, _ = mesh(shape, {"building": "commercial"}, 3, FAR_OUT, walls)
    shop = pos[col[:, 3] // 64 == SHOP]
    assert len(shop) == 4 and (shop[:, 1] < 0).all()                         # proud of the south wall
    assert np.ptp(shop[:, 2]) == pytest.approx(STOREY_M)


def test_the_wall_picture_is_small_and_the_same_every_time():
    a, b = pictures(), pictures()
    assert a == b
    assert len(LAYERS) == 16
    assert len(a["walls"]) <= 150_000 and len(a["relief"]) <= 100_000
