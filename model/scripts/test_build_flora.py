"""The trees that stand in real courtyards. uv run --with pytest (and build_flora.py's own dependencies) pytest model/scripts/test_build_flora.py"""
import json

import numpy as np
import pytest
from shapely.geometry import Point, Polygon

import build_flora
from build_massing import EXAG
from common import OSM

YARDS = {y["osm"]: y for y in build_flora.FLORA["courtyards"]}


@pytest.fixture(scope="module")
def rings():
    return {e["id"]: [Polygon([(p["lon"], p["lat"]) for p in m["geometry"]]) for m in e["members"] if m.get("role") == "inner" and len(m.get("geometry") or []) > 3]
            for e in json.loads(OSM.read_text())["elements"] if e["id"] in YARDS and e["type"] == "relation"}


def test_every_courtyard_tree_is_planted_on_its_courtyards_own_ground(rings):
    rows = build_flora.planted(lambda lng, lat: np.full(len(np.atleast_1d(lng)), 1400.0))
    for osm, yard in YARDS.items():
        inside = [r for r in rows if r[2] == 1400.0 * EXAG and any(g.contains(Point(r[0], r[1])) for g in rings[osm])]
        assert len(inside) == len(yard["trees"]), yard["name"]
