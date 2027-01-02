# Run: uv run -q --python 3.13 --with pytest --with numpy==2.3.3 --with shapely==2.1.2 --with pyproj==3.8.0 --with mapbox-earcut==1.0.3 pytest model/scripts/test_build_footbridges.py -q
import sys
from pathlib import Path

import numpy as np
import pytest
import shapely
from shapely.geometry import LineString, Point

sys.path.insert(0, str(Path(__file__).parent))
import build_footbridges as fb  # noqa: E402
from build_roads import LIFT_M, WALK_LIFT, load, walkways  # noqa: E402

_, WAYS, _ = load()
ROADS = shapely.unary_union([w[2].buffer(w[3], cap_style="flat") for w in WAYS])
CITY = fb.City()
BUILT = [pytest.param(fb.build(CITY, b), id=b["name"]) for bs in fb.BRIDGES.values() for b in bs]


@pytest.mark.parametrize("b", BUILT)
def test_a_truck_passes_under_it(b):
    over = b.deck.intersection(ROADS)
    assert over.area > 10
    x, y = np.array([p for g in shapely.get_parts(over) for p in g.exterior.coords]).T
    assert (b.up(x, y) - b.depth - CITY.ground(x, y) - LIFT_M).min() > 4.55


@pytest.mark.parametrize("b", BUILT)
def test_it_stands_on_legs_beside_the_traffic(b):
    assert len(b.legs) >= 4
    # the roads' widths are estimates, so the map's own stair heads, and the corner where three decks meet, count as off them
    paved = shapely.MultiPoint([f[0][:2] for f in b.flights] + b.knots).buffer(3.5)
    assert not [p for p in b.legs if ROADS.contains(Point(p)) and not paved.contains(Point(p))]
    # and no stretch of it hangs further than the longest span the photos show
    assert max(b.spans) < 32


@pytest.mark.parametrize("b", BUILT)
def test_its_stairs_lead_from_the_pavement_to_the_deck(b):
    assert b.flights
    for path in b.flights:
        (x, y, z), (x1, y1, z1) = path[0], path[-1]
        assert abs(z - b.up(x, y)) < 0.01 or any(abs(z - q[2]) < 0.01 and np.hypot(x - q[0], y - q[1]) < 0.01 for o in b.flights if o is not path for q in o)
        assert abs(z1 - CITY.ground([x1], [y1])[0] - WALK_LIFT) < 0.01
        run = sum(np.hypot(*np.subtract(p[:2], q[:2])) for p, q in zip(path, path[1:]))
        # the map's ground is stretched 1.35 times and the bridge is not, so some are steeper here than in the street
        assert abs(z - z1) / run < 1.2, f"steeper than a ladder: {z - z1:.1f} m up in {run:.1f}"


@pytest.mark.parametrize("b", BUILT)
def test_its_roof_sheds_rain(b):
    if not b.roof:
        return
    slopes = [np.cross(q - p, r - p) for p, q, r in (map(np.array, t) for t in b.roof)]
    assert all(n[2] > 0 for n in slopes)                                        # every pane looks up
    assert all(n[2] / np.linalg.norm(n) < 0.995 for n in slopes)                # and none lies flat
    cover = shapely.unary_union([shapely.Polygon([p[:2] for p in t]) for t in b.roof]).buffer(0.1)
    assert b.deck.difference(cover).area < 0.15 * b.deck.area                     # all but the landings at its side


def test_the_road_builder_leaves_them_out_but_keeps_what_no_photo_shows():
    left = {el["id"] for el in walkways()}
    assert not left & fb.MODELLED
    assert {509366025, 1482292046} <= left    # the Monument Bridge, and the arm along Baguio Center Mall


@pytest.mark.parametrize("b", BUILT)
def test_it_climbs_no_more_than_its_street(b):
    for l in b.lines:
        for p, q in zip(l.coords, l.coords[1:]):
            if (run := LineString([p, q]).length) > 5:
                assert abs(float(b.up(*p)[0] - b.up(*q)[0])) / run <= fb.LEAN_MAX + 0.01


def test_twice_the_same():
    b = fb.BRIDGES["footbridges-governor-pack"][0]
    one, two = fb.build(CITY, b), fb.build(CITY, b)
    assert one.mesh.pos == two.mesh.pos and one.mesh.col == two.mesh.col and one.mesh.tri == two.mesh.tri
