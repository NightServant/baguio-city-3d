# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["numpy==2.3.3", "pillow==11.3.0", "scipy==1.16.2", "shapely==2.1.2", "pyproj==3.8.0", "mapbox-earcut==1.0.3"]
# ///
"""Where the Baguio parts kit (model/blender/kit.py) stands on ordinary buildings: ILLUSTRATIVE, never a survey. Every
choice is seeded by the building's OSM id, and none falls on a landmark, a church, a school or a public building.
- flat roofs: a parapet along every wall, and a water tank on one home in three;
- gable roofs: a ridge cap and two gutters, on each wing;
- a door in the longest wall that faces a street within DOOR_REACH_M;
- balconies on the upper storeys, every second bay, of the street walls of apartments and hotels, and of one other
  building of three storeys or more in three;
- an awning along the shopfronts of every second building that has one;
- utility poles every 35 m along residential and tertiary roads, clear of doors, buildings and carriageways.
Walls, roofs and floors are build_massing.py's own (same heights, same ground), so the parts meet them.
A tile (z16, as the trees') is N records of RECORD: x and y in 1/80 m from the tile centre + 400 m, up in 1/20 m above
the tile's lowest, the part, its heading (1/256 turn anticlockwise from east), its width in 1/20 of its own, its colour.
Writes public/models/kit/. Run after kit.py and build_roads.py: uv run model/scripts/build_kit.py"""
import hashlib
import json
import math
import zlib
from collections import Counter

import numpy as np
import shapely
from shapely.geometry import LineString
from shapely.geometry.polygon import orient
from shapely.strtree import STRtree

from build_flora import C, Z, named_glb
from build_massing import EAVE_M, EXAG, SHOP_OUT_M, SHOPS, STOREY_M, VERGE_M, Ground, footing, gables, height_m, prepare, setback, shopfronts, slippy, tile_bounds
from build_roads import DEFAULT_LANES, LANE_M, MIN_WIDTH
from common import DATA, EXACT, LANDMARKS, OSM, ROOT

PUBLIC = ROOT / "public" / "models" / "kit"
BAY_M, STREET_M, DOOR_REACH_M, POLE_EVERY_M = 3.4, 16.0, 60.0, 35.0                   # ESTIMATEs but the bay
RECORD = np.dtype([("x", "<u2"), ("y", "<u2"), ("z", "<u2"), ("part", "u1"), ("turn", "u1"), ("wide", "u1"), ("hue", "u1")])
HOMES = {"yes", "residential", "house", "apartments", "detached", "terrace", "dormitory", "hotel"}
STAYS = {"apartments", "hotel", "dormitory"}
PUBLIC_USE = {"place_of_worship", "school", "university", "college", "kindergarten", "hospital", "clinic", "townhall", "police",
              "courthouse", "library", "fire_station", "community_centre", "shelter", "fuel"}
# trims, weathered: off-white, sand and two greys; then tank blue, black and steel, awning green, red and blue
PALETTE = [(198, 194, 184), (180, 170, 148), (158, 158, 154), (134, 132, 126), (52, 104, 172), (44, 44, 46), (190, 194, 198),
           (52, 110, 84), (160, 58, 48), (60, 96, 140)]
TRIM, TANK, AWNING = (0, 1, 2, 3), (4, 5, 6), (7, 8, 9)


def streets(fwd):
    """Drivable OSM ways in the model frame: centre lines, half widths, kinds."""
    lines, half, kinds = [], [], []
    for el in json.loads(OSM.read_text())["elements"]:
        t, g = el.get("tags", {}), el.get("geometry") or []
        kind = t.get("highway", "").removesuffix("_link")
        if el["type"] != "way" or len(g) < 2 or kind not in DEFAULT_LANES or kind == "track" or t.get("tunnel") == "yes" or t.get("bridge") == "yes":
            continue
        try:
            lanes = int(str(t.get("lanes", "")).split(";")[0])
        except ValueError:
            lanes = DEFAULT_LANES[kind]
        lines.append(LineString(np.column_stack(fwd.transform([p["lon"] for p in g], [p["lat"] for p in g]))))
        half.append(max(lanes * LANE_M, MIN_WIDTH.get(kind, 3.0)) / 2)
        kinds.append(kind)
    return lines, np.array(half), kinds


def place(kept, mean, lines, shops):
    """The buildings' parts: [name, x, y, up, heading, width, colour] in the model frame. `up` is on the stretched
    ground; for a door it is metres above the ground at (x, y), resolved by the caller."""
    tree = STRtree(lines)
    out, walls = [], []
    for b, (oid, tags, _, tm, dist) in enumerate(kept):
        kind = tags["building"]
        if (kind not in HOMES and kind not in SHOPS and kind != "office") or tags.get("amenity") in PUBLIC_USE or "historic" in tags:
            continue
        seed = zlib.crc32((oid + "kit").encode())
        high = height_m(tags, tm.area, dist, oid)
        floor, storeys = mean[b] * EXAG, int(round(high / STOREY_M))
        top, trim = floor + high, TRIM[seed % 4]
        roofs, upper = gables(tags, tm, high, dist), setback(tm.simplify(0.3), high)
        shape = tm.simplify(0.3)
        shape = orient(shape if shape.geom_type == "Polygon" else max(shape.geoms, key=lambda g: g.area), 1.0)
        ring = np.asarray(shape.exterior.coords)
        for r, rise, open_ in roofs:
            along, across = r[1] - r[0], r[3] - r[0]
            half = np.linalg.norm(across) / 2
            long_, along, across = np.linalg.norm(along), along / np.linalg.norm(along), across / (2 * half)
            turn, far_end = math.atan2(-along[1], -along[0]), (r[1] + r[2]) / 2 + along * VERGE_M
            long_ += VERGE_M * (1 + open_)
            out.append(("ridge_cap", *(far_end + across * 0.2), top + rise - 0.05, turn, long_ / BAY_M, trim))
            low = top - 0.2 - EAVE_M * rise / half
            out.append(("gutter", *(r[1] + along * VERGE_M - across * EAVE_M), low, turn, long_ / BAY_M, 0))
            out.append(("gutter", *(r[3] - along * VERGE_M * open_ + across * EAVE_M), low, turn + math.pi, long_ / BAY_M, 0))
        if not roofs:
            edge = np.asarray(orient(upper, 1.0).exterior.coords) if upper is not None else None
            walls_up = [(a, c, top if upper is None else top - STOREY_M) for a, c in zip(ring[:-1], ring[1:])]
            walls_up += [(a, c, top) for a, c in zip(edge[:-1], edge[1:])] if edge is not None else []
            for a, c, z in walls_up:
                long_ = float(np.linalg.norm(c - a))
                if long_ < 1.0:
                    continue
                d = (c - a) / long_
                out.append(("parapet_cap", *(c - np.array([d[1], -d[0]]) * 0.3), z, math.atan2(-d[1], -d[0]), long_ / BAY_M, trim))
            if kind in HOMES and seed % 3 == 0 and not (room := (shape if upper is None else upper).buffer(-1.8)).is_empty:
                x, y = shapely.get_coordinates(room)[0]
                turn = math.atan2(*(ring[1] - ring[0])[::-1])
                out.append(("water_tank", x - 0.7 * (math.cos(turn) - math.sin(turn)), y - 0.7 * (math.sin(turn) + math.cos(turn)), top, turn, 1.0, TANK[seed // 7 % 3]))
        rows = floor if b not in shops else shops[b][1] * EXAG            # the storeys' rows start at a shop's street
        walls += [(b, a, c, seed, int((top - rows) // STOREY_M) - (upper is not None), rows, trim) for a, c in zip(ring[:-1], ring[1:]) if np.linalg.norm(c - a) >= 2.0]
    # which walls face a street: the nearest point of the nearest road lies ahead of the wall, near enough
    mids = np.array([(a + c) / 2 for _, a, c, *_ in walls])
    near = tree.nearest(shapely.points(mids))
    foot = shapely.get_coordinates(shapely.line_interpolate_point(np.array(lines, dtype=object)[near], shapely.line_locate_point(np.array(lines, dtype=object)[near], shapely.points(mids))))
    away = foot - mids
    reach = np.linalg.norm(away, axis=1)
    fronts = {}
    for i, (b, a, c, seed, storeys, floor, trim) in enumerate(walls):
        long_ = float(np.linalg.norm(c - a))
        d = (c - a) / long_
        n = np.array([d[1], -d[0]])
        if reach[i] > DOOR_REACH_M or away[i] @ n < 0.7 * reach[i]:
            continue
        turn, tags = math.atan2(-d[1], -d[0]), kept[b][1]
        if long_ > fronts.get(b, (0,))[0]:
            fronts[b] = (long_, (a + c) / 2 + d * 0.5, turn)
        if reach[i] > STREET_M:
            continue
        if storeys >= 2 and long_ >= 5.0 and (tags["building"] in STAYS or (storeys >= 3 and seed // 11 % 3 == 0)):
            bays = int(long_ // BAY_M)
            start = (long_ - bays * BAY_M) / 2
            for s in range(1, storeys):
                for k in range(0, bays, 2):
                    out.append(("balcony", *(c - d * (start + k * BAY_M)), floor + s * STOREY_M - 0.2, turn, 1.0, trim))
    for b, (shopfront, street) in shops.items():
        seed = zlib.crc32((kept[b][0] + "kit").encode())
        for a, c in shopfront if seed % 2 else ():
            long_ = float(np.linalg.norm(c - a))
            d = (c - a) / long_
            out.append(("awning", *(c + np.array([d[1], -d[0]]) * SHOP_OUT_M), street * EXAG + 2.05, math.atan2(-d[1], -d[0]), long_ / BAY_M, AWNING[seed // 2 % 3]))
    doors = [("door", *p, 0.0, turn, 1.0, 0) for b, (_, p, turn) in fronts.items() if b not in shops]   # a shop's door is in its front
    return out, doors, np.array([[x, y] for _, x, y, *_ in doors])


def poles(lines, half, kinds, footprints, rings, doors):
    every, solid, keep = STRtree(lines), STRtree(footprints), STRtree(rings)
    door_tree = STRtree(shapely.points(doors))
    out, stood = [], []
    for i, ln in enumerate(lines):
        if kinds[i] not in ("residential", "tertiary") or ln.length < POLE_EVERY_M:
            continue
        side = 1 if zlib.crc32(np.round(np.asarray(ln.coords[0]), 1).tobytes()) % 2 else -1
        for at in np.arange(POLE_EVERY_M / 2, ln.length, POLE_EVERY_M):
            p, q = (np.array(ln.interpolate(at + e).coords[0]) for e in (-0.5, 0.5))
            d = (q - p) / max(np.linalg.norm(q - p), 1e-6)
            stand = (p + q) / 2 + side * np.array([-d[1], d[0]]) * (half[i] + 0.5)
            pt = shapely.Point(stand)
            if any(lines[j].distance(pt) < half[j] + 0.3 for j in every.query(pt.buffer(8))) or len(solid.query(pt, predicate="dwithin", distance=0.4)) \
                    or len(keep.query(pt, predicate="intersects")) or len(door_tree.query(pt, predicate="dwithin", distance=3.0)):
                continue
            turn = math.atan2(d[0], -d[1])                                          # its arm across the road
            stood.append(("utility_pole", *(stand - np.array([math.cos(turn) - 0.15 * math.sin(turn), math.sin(turn) + 0.15 * math.cos(turn)])), -0.1, turn, 1.0, 0))
    return stood


def main():
    fwd, kept = prepare()
    kept = [k for k in kept if EXACT[0] <= k[2].centroid.x <= EXACT[2] and EXACT[1] <= k[2].centroid.y <= EXACT[3]]
    ground = Ground(1)
    _, mean = footing(kept, ground)
    lines, half, kinds = streets(fwd)
    rings = [shapely.Polygon(np.column_stack(fwd.transform(*np.array(e["exclusion"]).T))) for e in json.loads(LANDMARKS.read_text()).values() if e["exclusion"]]
    fixed, seated, doors = place(kept, mean, lines, shopfronts(kept, fwd, ground))
    seated += poles(lines, half, kinds, [k[3] for k in kept], rings, doors)
    corner = fwd.transform(EXACT[0::2], EXACT[1::2])
    seated = [r for r in seated if corner[0][0] < r[1] < corner[0][1] and corner[1][0] < r[2] < corner[1][1]]
    rows = fixed + seated
    xy = np.array([r[1:3] for r in rows], float)
    lng, lat = fwd.transform(xy[:, 0], xy[:, 1], direction="INVERSE")
    up = np.array([r[3] for r in rows], float)
    up[len(fixed):] += ground(lng[len(fixed):], lat[len(fixed):]) * EXAG
    clear = np.ones(len(rows), bool)
    clear[STRtree(rings).query(shapely.points(xy), predicate="intersects")[0]] = False
    a = np.load(DATA / "kit" / "parts.npz")
    names = [k.removesuffix("_pos") for k in a.files if k.endswith("_pos")]
    PUBLIC.mkdir(parents=True, exist_ok=True)
    for old in PUBLIC.iterdir():
        old.unlink()
    n = 2 ** Z
    tx, ty = np.floor((lng + 180) / 360 * n).astype(int), np.floor((1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n).astype(int)
    order = np.lexsort((np.arange(len(rows)), ty, tx))
    order = order[clear[order]]
    cuts = np.flatnonzero(np.diff(tx[order]) | np.diff(ty[order])) + 1
    tiles, count = [], Counter()
    for ids in np.split(order, cuts):
        x, y = int(tx[ids[0]]), int(ty[ids[0]])
        w, s, e, no = tile_bounds(x, y, Z)
        clng, clat = (w + e) / 2, (s + no) / 2
        k = C * math.cos(math.radians(clat))
        my = lambda v: np.arcsinh(np.tan(np.radians(v))) / (2 * math.pi)
        low = math.floor(up[ids].min() * 20) / 20
        rec = np.zeros(len(ids), RECORD)
        rec["x"] = np.clip(np.round(((lng[ids] - clng) / 360 * k + 400) * 80), 0, 65535)
        rec["y"] = np.clip(np.round(((my(lat[ids]) - my(clat)) * k + 400) * 80), 0, 65535)
        rec["z"] = np.clip(np.round((up[ids] - low) * 20), 0, 65535)
        rec["part"] = [names.index(rows[i][0]) for i in ids]
        rec["turn"] = [round(rows[i][4] / (2 * math.pi) * 256) % 256 for i in ids]
        rec["wide"] = [min(255, max(1, round(rows[i][5] * 20))) for i in ids]
        rec["hue"] = [rows[i][6] for i in ids]
        data = rec.tobytes()
        name = f"{Z}-{x}-{y}.{hashlib.sha256(data).hexdigest()[:8]}.bin"
        (PUBLIC / name).write_bytes(data)
        tiles.append([x, y, len(ids), round(low, 2), name])
        count.update(rows[i][0] for i in ids)
    glb = named_glb(a, names, PUBLIC, "parts", "kit")
    (PUBLIC / "index.json").write_text(json.dumps({"z": Z, "parts": f"/models/kit/{glb}", "names": names, "palette": PALETTE, "tiles": tiles}, separators=(",", ":")) + "\n")
    sizes = np.array([t[2] * RECORD.itemsize for t in tiles])
    print(f"kit: {len(tiles)} tiles, {sizes.sum() / 1e6:.2f} MB, largest {sizes.max() / 1e3:.1f} KB, parts {(PUBLIC / glb).stat().st_size:,} bytes")
    print(dict(count))


if __name__ == "__main__":
    main()
