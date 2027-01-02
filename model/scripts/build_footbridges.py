# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["numpy==2.3.3", "pyproj==3.8.0", "shapely==2.1.2", "mapbox-earcut==1.0.3"]
# ///
"""The centre's footbridges as they stand: raised decks on legs, their stairs, railings and roofs (masterplan part 2, phase 7).
Where each runs is OpenStreetMap's (bridge, landing and stairway by their ids); how each looks is read off street photos
(model/landmarks/footbridges.md says which, and which two pieces no photo shows: those stay as the road tiles draw them).
Two looks: "concrete", a painted band under plants, white posts and a green hip roof with a deep white eave; and "steel", a
green girder with silver rails on braced towers. Heights and widths are ESTIMATEs: a deck leaves 4.6 m for the trucks under it,
which fits the one counted stair (28 steps of 0.18 m).
They are landmark files (model/landmarks.json), so the app draws them, and their shadows, as it does every landmark.
Writes model/data/out/<slug>.raw.glb. Run: uv run model/scripts/build_footbridges.py, then
uv run model/scripts/pack_landmark.py <slug> for each, and build_roads.py, which leaves out what is modelled here (MODELLED)."""
import json
import math
from types import SimpleNamespace

import numpy as np
import shapely
from pyproj import Transformer
from shapely.geometry import LineString, Point
from shapely.ops import linemerge, substring

from build_massing import EXAG, Ground, write_glb
from common import DATA, LANDMARKS, LOCAL_TM, OSM

# deck: the bridge's ways and the landings in line with it; aside: landings that turn off it; stairs: each flight's ways in order from the deck down (one may leave an earlier
# one at its landing, or name again the way both come down by); roofed: flights with a roof of their own.
BRIDGES = {
    "footbridges-magsaysay": [
        dict(name="Magsaysay, Session and Harrison roads", look="concrete", half=1.9, deck=[100402535, 1482292042, 1482292043], aside=[475602866, 479705410],
             stairs=[[475602862], [475602864, 1431729143], [479705402, 992634136], [479705409], [1019052421, 1019052422], [1019052421, 1019052423],
                     [479705408], [556195843], [479853900], [556195847]], roofed=[475602864]),
        dict(name="Magsaysay Avenue at Malcolm Square", look="concrete", half=1.9, deck=[1482292045, 190589940, 1482292044],
             stairs=[[190589941], [1455419883], [190589942], [557797984]], roofed=[]),
        dict(name="Magsaysay Avenue, Baguio Center Mall south", look="concrete", half=1.9, deck=[224041587, 344560637, 1482289825], aside=[416749802, 577077337],
             stairs=[[224041590], [577077336], [416749800], [416749807]], roofed=[]),
        dict(name="Magsaysay Avenue, Baguio Center Mall north", look="concrete", half=1.9, deck=[224041589, 224610084, 1482289827, 1482289826, 1482289828, 224041588],
             stairs=[[224041591], [1455419880], [224041593], [416749798], [224041592], [416749794]], roofed=[224041592, 416749794]),
    ],
    "footbridges-abanao": [
        dict(name="Abanao Street", look="steel", half=1.3, rail="truss", roof=True, deck=[1484742837, 1484742838, 224610793],
             stairs=[[479705403], [766163076], [558017732]], roofed=[766163076]),
        dict(name="Abanao Street at City Hall", look="steel", half=1.3, rail="truss", roof=False, deck=[208969504, 1484742846, 1482304870, 1482304872, 1482304871],
             stairs=[[479853894], [487203836], [1084172150], [1131852980, 1131852983, 1131852982, 1131852981], [992634149, 992634150, 992634148]], roofed=[]),
    ],
    "footbridges-governor-pack": [
        dict(name="Governor Pack Road", look="concrete", half=1.9, deck=[209340223, 1482938041, 1482938042],
             stairs=[[209340221], [938476581], [209340222], [938476580]], roofed=[]),
        dict(name="Governor Pack Road, the high school", look="steel", half=1.3, rail="bars", roof=False, deck=[1482945064, 938476586, 1482945063],
             stairs=[[938476582], [938476584], [938476583], [938476585]], roofed=[]),
    ],
}
MODELLED = {i for bs in BRIDGES.values() for b in bs for i in b["deck"] + b.get("aside", []) + [s for f in b["stairs"] for s in f]}

TRUCK_M, DEPTH_M, LANDING_M = 4.6, 0.6, 1.1   # room over the asphalt; the deck's own; past the stairs' heads at a free end
STAIR_HALF, PARAPET_M, STEP_M = 0.95, 1.05, 0.18
POST_EVERY_M, LEG_EVERY_M = 6.5, 14.0
LEAN_MAX = 0.12                           # a deck climbs with its street at most this much: the map's ground is 1.35 times as steep


def lin(r, g, b):
    f = lambda c: ((c / 255) / 12.92 if c / 255 <= 0.04045 else (((c / 255) + 0.055) / 1.055) ** 2.4) * 255
    return (round(f(r)), round(f(g)), round(f(b)), 255)


WHITE, TEAL, PIER, FLOOR, SOFFIT, TILE, RIDGE = (lin(*c) for c in ((226, 228, 226), (92, 158, 150), (22, 98, 80), (150, 150, 146), (190, 190, 188), (52, 120, 98), (38, 96, 78)))
STEEL, SILVER, SHEET, LEAF = (lin(*c) for c in ((24, 78, 68), (202, 204, 206), (70, 146, 118), (58, 82, 44)))


class Mesh:
    """Flat-coloured faces; corners are (east, north, up)."""

    def __init__(self):
        self.pos, self.col, self.tri = [], [], []

    def face(self, ring, colour):                       # convex, counter-clockwise from outside
        k = len(self.pos)
        self.pos.extend(tuple(float(v) for v in p) for p in ring)
        self.col.extend([colour] * len(ring))
        self.tri.extend([k, k + i, k + i + 1] for i in range(1, len(ring) - 1))

    def bar(self, a, b, half, lo, hi, colour, hide=""):
        """A beam from a to b (x, y, z), `half` wide to each side, from `lo` to `hi` over its line; its ends are plumb.
        `hide` leaves out what nobody sees: "e" its ends, "u" its underside."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        d = b[:2] - a[:2]
        n = np.array((-d[1], d[0])) / np.linalg.norm(d) * half
        q = [(*(p[:2] + n * s), p[2] + z) for z in (lo, hi) for p, s in ((a, -1), (b, -1), (b, 1), (a, 1))]
        for of, f in (("", (0, 1, 5, 4)), ("e", (1, 2, 6, 5)), ("", (2, 3, 7, 6)), ("e", (3, 0, 4, 7)), ("", (4, 5, 6, 7)), ("u", (3, 2, 1, 0))):
            if not of or of not in hide:
                self.face([q[i] for i in f], colour)

    def post(self, x, y, d, half, z0, z1, colour):        # its foot is in the ground or on a floor
        d = np.asarray(d) * half
        self.bar((x - d[0], y - d[1], 0), (x + d[0], y + d[1], 0), half, z0, z1, colour, "u")

    def prism(self, poly, z0, z1, side, top, under):
        for p in shapely.get_parts(shapely.orient_polygons(poly)):
            for ring in (p.exterior, *p.interiors):
                for a, b in zip(ring.coords, ring.coords[1:]):
                    self.face([(*a, z0), (*b, z0), (*b, z1), (*a, z1)], side)
            for t in panes(p):
                if top:
                    self.face([(*q, z1) for q in t], top)
                if under:
                    self.face([(*q, z0) for q in reversed(t)], under)


def panes(poly):
    return [list(shapely.orient_polygons(t).exterior.coords)[:3] for t in shapely.get_parts(shapely.constrained_delaunay_triangles(poly))]


class City:
    """The map data, and the ground as the map draws it."""

    def __init__(self):
        from build_roads import LIFT_M, WALK_LIFT, load
        self.fwd, ways, _ = load()
        self.lift, self.road_lift = WALK_LIFT, LIFT_M
        self.inv = Transformer.from_crs(LOCAL_TM, "EPSG:4326", always_xy=True)
        self.roads = shapely.unary_union([w[2].buffer(w[3], cap_style="flat") for w in ways])
        shapely.prepare(self.roads)
        self.dem = Ground(1)
        self.lines = {el["id"]: np.column_stack(self.fwd.transform([p["lon"] for p in el["geometry"]], [p["lat"] for p in el["geometry"]])).round(3)
                      for el in json.loads(OSM.read_text())["elements"] if el["type"] == "way" and el["id"] in MODELLED}

    def ground(self, x, y):
        lng, lat = self.inv.transform(np.atleast_1d(x), np.atleast_1d(y))
        return self.dem(np.asarray(lng), np.asarray(lat)) * EXAG


def beside(pts, off):
    """The polyline `off` metres to the left of pts (to the right if negative), its corners mitred; as many points."""
    p = np.asarray(pts, float)[:, :2]
    d = np.diff(p, axis=0)
    n = np.column_stack([-d[:, 1], d[:, 0]]) / np.linalg.norm(d, axis=1)[:, None]
    m = np.vstack([n[:1], n[:-1] + n[1:], n[-1:]])
    m /= np.linalg.norm(m, axis=1)[:, None]
    along = np.vstack([n[:1], n[1:], n[-1:]]) if len(n) > 1 else np.vstack([n, n])
    return p + m * (off / np.maximum(0.4, (m * along[:len(m)]).sum(1)))[:, None]


def network(lines):
    """The deck's centrelines: joined where two meet, each free end carried LANDING_M on, and the points where three meet."""
    merged = linemerge([LineString(l) for l in lines])
    merged = list(getattr(merged, "geoms", [merged]))
    ends = [l.coords[i] for l in merged for i in (0, -1)]
    knots = {e for e in ends if ends.count(e) > 2}
    out = []
    for l in merged:
        c = [np.array(p) for p in l.coords]
        for i, j in ((0, 1), (-1, -2)):
            if tuple(c[i]) not in knots:
                c[i] = c[i] + (c[i] - c[j]) / np.linalg.norm(c[i] - c[j]) * LANDING_M
        out.append(LineString(c))
    return out, knots


def legs_along(line, free):
    """Where it stands: at each end, then as near the middle of every long stretch as the traffic leaves room."""
    ok = [s for s in np.arange(0.5, line.length - 0.4, 0.5) if free(line, s)]
    at = [0.5, line.length - 0.5]
    while True:
        at.sort()
        for a, b in zip(at, at[1:]):
            between = [s for s in ok if a + 5 < s < b - 5]
            if b - a > LEG_EVERY_M and between:
                at.append(min(between, key=lambda s: abs(s - (a + b) / 2)))
                break
        else:
            return at


def at(line, s):
    p, q = line.interpolate(max(0, s - 0.2)), line.interpolate(min(line.length, s + 0.2))
    d = np.array((q.x - p.x, q.y - p.y))
    c = line.interpolate(s)
    return np.array((c.x, c.y)), d / np.linalg.norm(d)


def rails(m, path, colour, height, bars, every=1.5, zigzag=False, thick=0.035):
    """A railing along path (x, y, z): posts, `bars` rails up to `height`, or a top rail over slanting struts."""
    for a, b in zip(path, path[1:]):
        a, b = np.array(a, float), np.array(b, float)
        n = max(1, round(float(np.linalg.norm(b[:2] - a[:2])) / every))
        if np.linalg.norm(b[:2] - a[:2]) < 0.2:
            continue
        for k in range(bars):
            z = height * (k + 1) / bars
            m.bar(a, b, thick, z - 2 * thick, z, colour, "e")
        q = [a + (b - a) * i / n for i in range(n + 1)]
        d = (b - a)[:2] / np.linalg.norm((b - a)[:2])
        for i, p in enumerate(q):
            if not zigzag or i % 2 == 0:
                m.post(p[0], p[1], d, thick, p[2], p[2] + height, colour)
        if zigzag:
            for i, (p, r) in enumerate(zip(q, q[1:])):
                up = np.array((0, 0, height))
                m.bar(p + up * (i % 2), r + up * (1 - i % 2), thick, -thick, thick, colour, "e")


def roof(m, deck, wide, lines, knots, z, over, fascia, rise, colour, edge):
    """A hip roof over the deck: a level soffit, a fascia, and panes from the eave to a ridge along the centrelines."""
    eave = deck.buffer(over, join_style="mitre")          # every corner kept: the ridge bends where the eave does
    half = wide + over                                       # a hip as long as the roof is half wide
    ridges = []
    for l in lines:
        a = 0 if l.coords[0] in knots else half
        b = l.length - (0 if l.coords[-1] in knots else half)
        if b - a > 1:
            ridges.append(substring(l, a, b))
    slit = shapely.unary_union([r.buffer(0.05, cap_style="square", join_style="mitre") for r in ridges])
    top, out = z + fascia, []
    m.prism(eave, z, top, edge, None, SOFFIT)
    for t in panes(eave.difference(slit)):
        out.append([(*p, top + (rise if slit.distance(Point(p)) < 0.01 else 0)) for p in t])
        m.face(out[-1], colour)
    for r in ridges:
        for a, b in zip(r.coords, r.coords[1:]):
            m.bar((*a, top + rise), (*b, top + rise), 0.16, -0.05, 0.1, RIDGE if edge == WHITE else colour, "u")
    return out


def climb(city, lines):
    """How the deck rises and falls with the street: its corners' ground, LEAN_MAX steep at most, and straight between them."""
    nodes = sorted({p for l in lines for p in l.coords})
    g = city.ground(*np.array(nodes).T)
    steps = [(nodes.index(p), nodes.index(q)) for l in lines for p, q in zip(l.coords, l.coords[1:])]
    steepest = max(abs(g[i] - g[j]) / math.dist(nodes[i], nodes[j]) for i, j in steps if math.dist(nodes[i], nodes[j]) > 5)
    g = (g - g.mean()) * min(1.0, LEAN_MAX / max(steepest, 1e-9))
    a, d = np.array([nodes[i] for i, _ in steps]), np.array([np.subtract(nodes[j], nodes[i]) for i, j in steps])
    h0, h1 = np.array([(g[i], g[j]) for i, j in steps]).T

    def rise(x, y):
        """At any place: that of the arm beside it, and between two arms something of both."""
        p = np.column_stack([np.atleast_1d(x), np.atleast_1d(y)]).astype(float)[:, None, :]
        t = np.clip(((p - a) * d).sum(2) / (d * d).sum(1), 0, 1)
        w = (np.linalg.norm(p - a - d * t[..., None], axis=2) + 0.01) ** -6
        return (w * (h0 + (h1 - h0) * t)).sum(1) / w.sum(1)
    return rise


def build(city, b):
    m, concrete, half = Mesh(), b["look"] == "concrete", b["half"]
    lines, knots = network([city.lines[i] for i in b["deck"]])
    aside = network([city.lines[i] for i in b["aside"]])[0] if "aside" in b else []
    wide = lambda ls: shapely.unary_union([l.buffer(half, cap_style="flat", join_style="mitre") for l in ls] + [Point(k).buffer(half, quad_segs=3) for k in knots])
    deck = wide(lines + aside)
    rise = climb(city, lines)
    ground = lambda x, y: city.ground(x, y) - rise(x, y)          # all is built level, and bent to the street at the end
    depth = DEPTH_M
    room = lambda g: float(ground(*np.array([p for q in shapely.get_parts(g) for p in q.exterior.segmentize(2.0).coords]).T).max())
    top = max(room(deck.intersection(city.roads)) + city.road_lift + TRUCK_M, room(deck) + 2.6) + depth
    r = SimpleNamespace(mesh=m, deck=deck, lines=lines, depth=depth, legs=[], spans=[], flights=[], roof=[], knots=sorted(knots),
                        up=lambda x, y: top + rise(x, y))

    # the stairs' lines first: the railing opens where they leave
    level, doors, drawn = {}, [], {}
    for ways in b["stairs"]:
        pts = [drawn.get(i, city.lines[i]) for i in ways]
        for i in range(len(pts)):                        # each way turned to run on from the one before, the first from the deck
            start = pts[i - 1][-1] if i else min((tuple(p) for p in (pts[0][0], pts[0][-1])), key=lambda p: (tuple(p) not in level, deck.distance(Point(p))))
            if np.linalg.norm(pts[i][-1] - start) < np.linalg.norm(pts[i][0] - start):
                pts[i] = pts[i][::-1]
        drawn |= {i: p[-1:] for i, p in zip(ways, pts)}            # where it ends, for another to go on from
        path = [tuple(p) for l in pts for p in l]
        path = [p for i, p in enumerate(path) if not i or math.dist(p, path[i - 1]) > 0.05]
        landing = {tuple(pts[i][0]) for i in range(1, len(pts)) if math.dist(pts[i][0], pts[i - 1][-1]) > 0.05}   # a gap between ways is a level landing
        z0 = level.get(path[0], top)
        if path[0] not in level:
            off = LineString(path).difference(deck)
            path = list((max(off.geoms, key=lambda g: g.length) if hasattr(off, "geoms") else off).coords)
        foot = float(ground(*path[-1])[0]) + city.lift
        runs = [0.0 if q in landing else math.dist(p, q) for p, q in zip(path, path[1:])]
        zs = z0 + (foot - z0) * np.concatenate([[0], np.cumsum(runs)]) / sum(runs)
        for p, z in zip(path, zs):
            level.setdefault(p, float(z))
        flight = [(*p, float(z)) for p, z in zip(path, zs)]
        r.flights.append(flight)
        doors.append(LineString(path[:2]).buffer(STAIR_HALF - 0.1, cap_style="square"))
        stair(m, flight, b, roofed=bool(set(ways) & set(b["roofed"])))

    # the deck, and what runs along its edge
    m.prism(deck, top - depth, top + (0.12 if concrete else 0.04), TEAL if concrete else STEEL, FLOOR, SOFFIT if concrete else STEEL)
    edge = deck.buffer(-0.1, join_style="mitre").exterior.difference(shapely.unary_union(doors))
    edge = linemerge(edge) if hasattr(edge, "geoms") else edge
    for part in getattr(edge, "geoms", [edge]):
        path = [(*p, top) for p in part.simplify(0.02).coords]
        if not concrete:
            rails(m, path, SILVER, 1.25, 1 if b["rail"] == "truss" else 4, zigzag=b["rail"] == "truss")
            continue
        for p, q in zip(path, path[1:]):
            L = math.dist(p, q)
            if L < 0.15:
                continue
            m.bar(p, q, 0.1, 0.12, PARAPET_M, WHITE, "u")
            n = int(L // 2.2) if L > 4 else 0                # the plants in the boxes along it, uneven as they grow
            for i in range(n):
                f = lambda t: np.array(p) + (np.array(q) - p) * t
                m.bar(f((i + 0.06) / n), f((i + 0.94) / n), 0.17, PARAPET_M, PARAPET_M + 0.14 + 0.07 * ((i * 7 + int(L * 10)) % 4), LEAF, "u")

    # what it stands on, and the roof's posts over it
    eave = top + (2.9 if concrete else 2.5)
    for l in lines:
        side = half - (0.45 if concrete else 0.2)
        def free(line, s, side=side):
            c, d = at(line, s)
            n = np.array((-d[1], d[0]))
            return not any(city.roads.intersects(Point(c + n * side * k).buffer(0.75 if concrete else 0.35)) for k in (-1, 1))
        where = legs_along(l, free)
        r.spans += [b_ - a_ for a_, b_ in zip(where, where[1:])]
        for s in where:
            c, d = at(l, s)
            n = np.array((-d[1], d[0]))
            feet = [c + n * side * k for k in (-1, 1)]
            zs = [float(ground(*f)[0]) for f in feet]
            r.legs += [tuple(f) for f in feet]
            for f, z in zip(feet, zs):
                m.post(f[0], f[1], d, 0.42 if concrete else 0.16, z - 0.8, top - depth, PIER if concrete else STEEL)
            if not concrete:                                 # a braced tower
                z, h = max(zs) + 0.6, top - depth
                lo, hi = [(*f, z) for f in feet], [(*f, h) for f in feet]
                for a, e in ((lo[0], hi[1]), (lo[1], hi[0])):
                    m.bar(a, e, 0.05, -0.08, 0.08, STEEL)
                m.bar(lo[0], lo[1], 0.06, -0.08, 0.08, STEEL)
        if not (concrete or b["roof"]):
            continue
        n_posts = max(1, math.ceil((l.length - 1.2) / (POST_EVERY_M if concrete else 3.0)))
        for i in range(n_posts + 1):
            c, d = at(l, 0.6 + (l.length - 1.2) * i / n_posts)
            n, w = np.array((-d[1], d[0])), 0.17 if concrete else 0.06
            for k in (-1, 1):
                m.post(*(c + n * (half - 0.3) * k), d, w, top, eave, WHITE if concrete else STEEL)
            if concrete:
                m.bar((*(c - n * (half + 0.8)), eave), (*(c + n * (half + 0.8)), eave), 0.15, -0.35, 0.05, SOFFIT)
    if concrete:
        r.roof = roof(m, wide(lines), half, lines, knots, eave, 1.1, 0.6, 1.7, TILE, WHITE)
    elif b["roof"]:
        r.roof = roof(m, wide(lines), half, lines, knots, eave, 0.5, 0.18, 0.8, SHEET, SHEET)
    def bend(pts):
        x, y, z = np.array(pts).T
        return [tuple(p) for p in np.column_stack([x, y, z + rise(x, y)]).tolist()]
    m.pos, r.flights, r.roof = bend(m.pos), [bend(f) for f in r.flights], [bend(t) for t in r.roof]
    return r


def stair(m, flight, b, roofed):
    concrete = b["look"] == "concrete"
    half = STAIR_HALF if concrete else 0.8
    left, right = beside(flight, half), beside(flight, -half)
    for i, (p, q) in enumerate(zip(flight, flight[1:])):
        z0, z1 = p[2], q[2]
        n = max(1, round(abs(z0 - z1) / STEP_M))
        L = lambda t, z: (*(left[i] + (left[i + 1] - left[i]) * t), z)
        R = lambda t, z: (*(right[i] + (right[i + 1] - right[i]) * t), z)
        for k in range(n):
            a, e, hi, lo = k / n, (k + 1) / n, z0 + (z1 - z0) * k / n, z0 + (z1 - z0) * (k + 1) / n
            m.face([L(a, lo), R(a, lo), R(e, lo), L(e, lo)], FLOOR)
            if hi - lo > 0.01:
                m.face([L(a, hi), R(a, hi), R(a, lo), L(a, lo)][::-1], FLOOR)
        d = 0.4
        m.face([L(0, z0 - d), L(1, z1 - d), R(1, z1 - d), R(0, z0 - d)], SOFFIT if concrete else STEEL)
        for side in (left, right):
            a, e = (*side[i], z0), (*side[i + 1], z1)
            if math.dist(a, e) < 0.1:
                continue
            if concrete:
                m.bar(a, e, 0.08, -0.45, 0.2, TEAL)
                m.bar(a, e, 0.08, 0.2, 0.95, WHITE, "u")
                m.bar(a, e, 0.05, 1.02, 1.1, PIER)
            else:
                m.bar(a, e, 0.05, -0.45, 0.06, STEEL)
                if b["rail"] == "truss":
                    m.bar(a, e, 0.03, 0.14, 0.9, SILVER)
                    m.bar(a, e, 0.03, 1.0, 1.06, SILVER)
                else:
                    rails(m, [a, e], SILVER, 1.1, 4)
        if roofed:
            m.bar(p, q, half + 0.35, 2.5, 2.62, TILE if concrete else SHEET)
            for s in (left, right):
                m.post(*s[i + 1], (1, 0), 0.06, z1, z1 + 2.5, PIER if concrete else STEEL)


def main():
    city, reg = City(), json.loads(LANDMARKS.read_text())
    for slug, bridges in BRIDGES.items():
        lng, lat = reg[slug]["anchor"]
        ax, ay = city.fwd.transform(lng, lat)
        foot = float(city.ground(ax, ay)[0])
        pos, col, tri = [], [], []
        for b in bridges:
            r = build(city, b)
            k = len(pos)
            pos += [(x - ax, y - ay, z - foot) for x, y, z in r.mesh.pos]
            col += r.mesh.col
            tri += [k + i for t in r.mesh.tri for i in t]
            x, y = np.array(r.legs).T
            high = r.up(x, y) - city.ground(x, y)
            print(f"  {b['name']}: {len(r.mesh.tri):,} triangles, deck {high.min():.1f} to {high.max():.1f} m over its legs' feet, "
                  f"longest span {max(r.spans, default=0):.0f} m, stairs at {', '.join(f'{math.degrees(math.atan2(f[0][2] - f[-1][2], sum(math.dist(p[:2], q[:2]) for p, q in zip(f, f[1:])))):.0f}' for f in r.flights)} degrees")
        (DATA / "out" / f"{slug}.trees.json").write_text("[]")      # no trees of its own (pack_landmark.py)
        print(f"{slug}: {write_glb(DATA / 'out' / f'{slug}.raw.glb', pos, col, tri):,} triangles")


if __name__ == "__main__":
    main()
