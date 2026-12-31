"""burnham-park: Burnham Lake as reopened in September 2026: slate-blue water below a stone wall, the railed promenade round
it on a grassy bank, the dock, the boats (swans, and covered rowboats with a duck's, a shark's or a dragon's head), the
brick pavilion, and the weeping bottlebrush all round it.
Dimensions: model/landmarks/burnham-park.md ([S2] OSM outline; [S9] the 2026 photos; levels, widths and boats are ESTIMATEs).
Run: /Applications/Blender.app/Contents/MacOS/Blender -b model/data/blend/baguio.blend --python model/blender/landmarks/burnham_park.py"""
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import lm_common as lm  # noqa: E402

SLUG = "burnham-park"
coll, fp = lm.begin(SLUG)
srgb = lm.srgb


WATER = lm.material("MAT_burnham_lake_water", srgb(56, 70, 78), 0.9)           # [S9] slate blue; the app draws its ripples and reflections
RIM = lm.textured("MAT_burnham_rim", lm.pattern_image("TEX_burnham_rim", lm.wall_blocks((0.62, 0.62, 0.60))), srgb(158, 158, 153), 0.9)
BED = lm.material("MAT_burnham_bed", srgb(84, 80, 72), 0.95)
WALK = lm.material("MAT_burnham_promenade", srgb(176, 170, 160), 0.9)     # [S9] the promenade, its dark railing and red-brown top rail
IRON = lm.material("MAT_burnham_iron", srgb(38, 38, 42), 0.7)
RAIL = lm.material("MAT_burnham_rail", srgb(140, 72, 58), 0.7)
SWAN = lm.material("MAT_burnham_swan", srgb(240, 240, 236), 0.6)
BEAK = lm.material("MAT_burnham_beak", srgb(232, 130, 40), 0.6)
PAINT = {k: lm.material(f"MAT_burnham_boat_{k}", srgb(*c), 0.6) for k, c in   # [S9] the boats' colours
         (("red", (196, 52, 44)), ("blue", (36, 104, 190)), ("yellow", (232, 188, 48)), ("grey", (104, 116, 128)))}
DECK = lm.material("MAT_burnham_deck", srgb(120, 92, 64), 0.9)
BRICK = lm.material("MAT_burnham_pavilion", srgb(168, 96, 70), 0.9)
WEEPER = lm.material("MAT_burnham_weeper", srgb(104, 122, 62), 0.9)      # [S9] weeping bottlebrush, the trees all round the shore
BARK = lm.material("MAT_burnham_bark", srgb(92, 74, 58), 0.9)
SLATE = lm.material("MAT_burnham_pavilion_roof", srgb(72, 62, 58), 0.8)
S = lm.Shapes(coll, 0.0, {RIM.name: 2.0})   # bearing 0: a = north (y), w = east (x)

PK = json.loads((lm.ROOT / "model" / "data" / "landmarks" / SLUG / "park.json").read_text())   # landmark_osm.py park
ring = PK["lake"]                           # local metres around the lake's centroid, CCW
ax, ay = fp["anchor_tm"]


def inside(px, py):
    hit = False
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        if (y0 > py) != (y1 > py) and px < x0 + (py - y0) * (x1 - x0) / (y1 - y0):
            hit = not hit
    return hit


# Water level: above every terrain sample on the shore AND on a 5 m grid inside the lake. The 30 m DEM
# bulges above the water in the lake's middle (2026-10-02 render); S5 shows open water there.
grid = [(x, y) for x in np.arange(-100, 101, 5.0) for y in np.arange(-100, 101, 5.0) if inside(x, y)]
water = max(lm.rel_ground(fp, ring + grid)) + 0.3      # the map's terrain (lm.rel_ground); ESTIMATE offset
depth = lm.foundation(coll, dict(fp, rings=[ring]), BED)

S.prism("lake_water", [(y, x) for x, y in ring], water - 0.2, water, WATER, tessellate=True)

# The map's terrain has a hill where the lake is, so the water stands 1 to 10 m above its shore. The park's own ground
# makes up the difference: a bank falling 1 in 1.5 from the promenade, never higher than it is far from the model's edge.
WIDE, TOP, pr = 3.0, water + 0.9, np.array(ring)         # the promenade's width and level (ESTIMATEs, S9)
pd = np.roll(pr, -1, axis=0) - pr
x0r, y0r, x1r, y1r = min(p[0] for p in PK["region"]), min(p[1] for p in PK["region"]), max(p[0] for p in PK["region"]), max(p[1] for p in PK["region"])


def shore(x, y):
    q = np.array((x, y))
    t = np.clip(((q - pr) * pd).sum(1) / (pd * pd).sum(1), 0, 1)
    return float(np.min(np.linalg.norm(pr + pd * t[:, None] - q, axis=1)))


fp["raised"] = lambda x, y, z: z + max(0.0, min(TOP - 0.6 - max(0.0, shore(x, y) - WIDE) / 1.5 - z, min(x - x0r, x1r - x, y - y0r, y1r - y)))


def out(d):
    """The shore moved `d` metres outward, its corners kept sharp (up to twice as far)."""
    n = np.stack([pd[:, 1], -pd[:, 0]], 1) / np.linalg.norm(pd, axis=1, keepdims=True)      # outward for a CCW ring
    b = n + np.roll(n, 1, axis=0)
    return pr + b * (d * np.minimum(2 / np.maximum((b * b).sum(1), 1e-6), 2.0 / np.maximum(np.linalg.norm(b, axis=1), 1e-6)))[:, None]


# [S9] one band, mitred at the corners: the stone wall out of the water, the promenade, its back wall into the bank
m = len(ring)


def band(name, rows, mat):
    """Faces round the lake between (metres from the shore, height) rows."""
    S.mesh(name, [(y, x, z) for d, z in rows for x, y in out(d)],
           [(k * m + i, k * m + (i + 1) % m, (k + 1) * m + (i + 1) % m, (k + 1) * m + i) for k in range(len(rows) - 1) for i in range(m)], mat)


band("wall", [(0.0, water - 0.3), (0.0, TOP)], RIM)
band("promenade", [(0.0, TOP), (WIDE, TOP), (WIDE, TOP - 3.0)], WALK)
band("top_rail", [(0.22, TOP + 1.0), (0.22, TOP + 1.08), (0.40, TOP + 1.08), (0.40, TOP + 1.0), (0.22, TOP + 1.0)], RAIL)
for k, z in enumerate((0.3, 0.65)):
    band(f"rail_{k}", [(0.28, TOP + z), (0.28, TOP + z + 0.05), (0.34, TOP + z + 0.05), (0.34, TOP + z)], IRON)

rng = np.random.default_rng(1925)           # seeded; the park's founding year [S1]
xs, ys = [p[0] for p in ring], [p[1] for p in ring]


def made(name, parts):
    """One mesh from (vertices, faces, material, smooth) parts, x to the right, y ahead, z up: every boat of a kind shares it."""
    me = bpy.data.meshes.new(name)
    verts, faces, mats, kind = [], [], [], []
    for v, f, mat, smooth in parts:
        if mat not in mats:
            mats.append(mat)
        kind += [(mats.index(mat), smooth)] * len(f)
        faces += [tuple(i + len(verts) for i in q) for q in f]
        verts += v
    me.from_pydata(verts, [], faces)
    for mat in mats:
        me.materials.append(mat)
    for poly, (k, smooth) in zip(me.polygons, kind):
        poly.material_index, poly.use_smooth = k, smooth
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)     # the hull's strips meet: closed, its outside is known
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for e in bm.edges:
        e.smooth = len({f.smooth for f in e.link_faces}) < 2    # a round side doesn't shade into a flat floor
    bm.to_mesh(me)
    bm.free()
    return me


def strips(rows, closed=False):
    """Faces between rows of equally many points."""
    n = len(rows[0])
    return [v for row in rows for v in row], [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i)
                                              for r in range(len(rows) - 1) for i in range(n if closed else n - 1)]


def hull(length, width, side, below, lift=0.35):
    """A boat's shell, pointed and raised at both ends: a coloured strake over a white (or the same) bottom, and its floor."""
    rows = {k: [] for k in ("left", "right", "bottom", "floor")}
    for t in np.linspace(-1, 1, 7):
        w, up, y = width / 2 * (1 - abs(t) ** 2.4) + 0.05, lift * abs(t) ** 3, t * length / 2
        rail, belly = 0.5 + up, 0.12 + up * 0.8
        rows["left"].append([(-w, y, rail), (-w * 0.9, y, belly)])
        rows["right"].append([(w * 0.9, y, belly), (w, y, rail)])
        rows["bottom"].append([(-w * 0.9, y, belly), (0.0, y, -0.25 + up * 0.8), (w * 0.9, y, belly)])
        rows["floor"].append([(w, y, rail), (0.0, y, rail - 0.3 * (1 - t * t)), (-w, y, rail)])
    return [(*strips(rows["left"]), side, True), (*strips(rows["right"]), side, True), (*strips(rows["bottom"]), below, True), (*strips(rows["floor"]), DECK, False)]


def roof(length, width, z, mat, y=0.0):
    """A canopy, a little arched, on four posts."""
    arch = [(x * width / 2, z + 0.14 * (1 - x * x)) for x in (-1, 0, 1)]
    loop = arch + [(x, h - 0.06) for x, h in reversed(arch)]
    v, f = strips([[(x, y + e * length / 2, h) for x, h in loop] for e in (-1, 1)], closed=True)
    parts = [(v, f + [tuple(range(6)), tuple(range(6, 12))], mat, False)]
    for x in (-1, 1):
        for e in (-1, 1):
            c = [(x * width * 0.44 + dx, y + e * length * 0.42 + dy) for dx, dy in ((-0.04, -0.04), (0.04, -0.04), (0.04, 0.04), (-0.04, 0.04))]
            parts.append((*strips([[(*q, 0.3) for q in c], [(*q, z) for q in c]], closed=True), mat, False))
    return parts


def tube(path, radii, mat, seg=6):
    """A round limb along a path in the boat's middle plane, its last point a tip."""
    rows = []
    for i, ((y, z), rad) in enumerate(zip(path, radii)):
        (ya, za), (yb, zb) = path[max(i - 1, 0)], path[min(i + 1, len(path) - 1)]
        d = math.hypot(yb - ya, zb - za)
        ny, nz = -(zb - za) / d, (yb - ya) / d
        rows.append([(rad * math.cos(t), y + ny * rad * math.sin(t), z + nz * rad * math.sin(t)) for t in np.linspace(0, 2 * math.pi, seg, endpoint=False)])
    return (*strips(rows, closed=True), mat, True)


def wing():
    """[S9] a swan's tall wing, a fan of feathers standing amidships on each side."""
    edge = [(0.35, 0.5), (0.25, 1.3), (0.05, 2.0), (-0.1, 2.55), (-0.35, 2.2), (-0.5, 2.3), (-0.65, 1.8), (-0.85, 1.85), (-0.9, 1.3), (-0.75, 0.5)]
    n, parts = len(edge), []
    for x in (-0.85, 0.85):
        a, b = [(x - 0.05, *q) for q in edge], [(x + 0.05, *q) for q in edge]
        parts.append((a + b, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)], SWAN, False))
    return parts


# [S9] the boats, each kind one shape: how many in ten, its hull, canopy and head at the bow
duck = [tube([(1.9, 0.5), (2.1, 1.0), (2.15, 1.3), (2.3, 1.55), (2.3, 1.75)], (0.35, 0.24, 0.28, 0.3, 0.05), PAINT["blue"]), tube([(2.5, 1.45), (2.95, 1.4)], (0.16, 0.05), PAINT["yellow"])]
shark = [tube([(1.8, 0.6), (2.3, 0.95), (2.75, 1.15), (3.1, 1.1)], (0.4, 0.38, 0.26, 0.03), PAINT["grey"]), tube([(2.15, 1.2), (2.0, 1.65)], (0.14, 0.02), PAINT["grey"])]
dragon = lambda c: [tube([(2.0, 0.5), (2.35, 0.95), (2.2, 1.4), (2.4, 1.75), (2.75, 1.65), (2.95, 1.55)], (0.28, 0.2, 0.18, 0.22, 0.16, 0.05), PAINT[c])]
swan = [tube([(1.15, 0.35), (1.5, 0.95), (1.4, 1.5), (1.25, 2.0), (1.4, 2.4), (1.68, 2.35)], (0.3, 0.2, 0.15, 0.13, 0.18, 0.13), SWAN), tube([(1.66, 2.35), (2.05, 2.2)], (0.12, 0.02), BEAK)]
FLEET = [("swan", 4, hull(3.0, 1.8, SWAN, SWAN, 0.2) + roof(2.6, 1.7, 1.6, SWAN, -0.1) + wing() + swan),
         ("duck", 2, hull(5.0, 1.5, PAINT["blue"], SWAN) + roof(3.2, 1.45, 1.8, SWAN) + duck),
         ("shark", 1, hull(5.0, 1.5, PAINT["red"], SWAN) + roof(3.2, 1.45, 1.8, PAINT["red"]) + shark),
         ("dragon", 2, hull(5.0, 1.5, SWAN, SWAN) + roof(3.2, 1.45, 1.8, PAINT["red"]) + dragon("red")),
         ("lizard", 1, hull(5.0, 1.5, PAINT["yellow"], PAINT["blue"]) + roof(3.2, 1.45, 1.8, PAINT["blue"]) + dragon("yellow"))]
FLEET = [(name, share, made(f"boat_{name}", parts)) for name, share, parts in FLEET]

# [S9] the dock at the north-west end, swans moored along it; the railing's posts
i = ring.index(min(ring, key=lambda q: q[0]))             # the west corner; the shore running south-east from it
u, L = pd[i] / np.linalg.norm(pd[i]), float(np.linalg.norm(pd[i]))
inn = np.array((-u[1], u[0]))                                # into the lake
at = lambda l, w: pr[i] + u * l + inn * w
quay = [at(L / 2 - 11, 0.2), at(L / 2 + 11, 0.2), at(L / 2 + 11, 3.4), at(L / 2 - 11, 3.4)]
S.prism("dock", [(y, x) for x, y in quay], water - 0.2, water + 0.45, DECK)
afloat = []
for k in range(7):
    x, y = at(L / 2 - 9.6 + 3.2 * k, 5.6)
    lm.place(coll, f"moored_{k}", FLEET[0][2], x, y, water, math.degrees(math.atan2(inn[0], inn[1])))
    afloat.append((x, y))
post = made("post", [(*strips([[(dx, dy, z) for dx, dy in ((-0.04, -0.04), (0.04, -0.04), (0.04, 0.04), (-0.04, 0.04))] for z in (0.0, 1.02)], closed=True), IRON, False)])
line = out(0.31)
for k in range(m):
    a, b = line[k], line[(k + 1) % m]
    n = max(1, round(float(np.linalg.norm(b - a)) / 2.5))
    for j in range(n):
        lm.place(coll, f"post_{k:02d}_{j:02d}", post, *(a + (b - a) * j / n), TOP)

while len(afloat) < 36:                     # [S9] about 25 out in one view
    bx, by = rng.uniform(min(xs) + 6, max(xs) - 6), rng.uniform(min(ys) + 6, max(ys) - 6)
    if min(math.dist((bx, by), q) for q in afloat) < 8 or not inside(bx, by) or shore(bx, by) < 4:
        continue
    pick, kind = np.cumsum([share for _, share, _ in FLEET]), rng.uniform(0, 10)
    name, _, mesh = FLEET[min(int(np.searchsorted(pick, kind)), len(FLEET) - 1)]
    lm.place(coll, f"boat_{len(afloat):02d}_{name}", mesh, bx, by, water, rng.uniform(0, 360))
    afloat.append((bx, by))

# [S9] the brick pavilion behind the promenade on the south-west shore (its place and size are ESTIMATEs)
(x0, y0), (x1, y1) = (-26, -32), (29, -90)
L = math.hypot(x1 - x0, y1 - y0)
dx, dy = (x1 - x0) / L, (y1 - y0) / L
at = lambda l, w: (y0 + dy * l - dx * w, x0 + dx * l + dy * w)            # along the shore, outward -> (a, w)
S.prism("pavilion", [at(l, w) for l, w in ((44, 4.5), (54, 4.5), (54, 11), (44, 11))], TOP - 5.0, TOP + 3.2, BRICK)
S.prism("pavilion_roof", [at(l, w) for l, w in ((43, 3.6), (55, 3.6), (55, 12), (43, 12))], TOP + 3.2, TOP + 3.6, SLATE)

# [S9] weeping bottlebrush all round, the crowns hanging to head height behind the promenade (spacing and size are ESTIMATEs)
seg, turn = 12, np.linspace(0, 2 * math.pi, 12, endpoint=False)
crown = [[(rad * (1 + 0.09 * (-1) ** k) * math.cos(t), rad * (1 + 0.09 * (-1) ** k) * math.sin(t), z - (0.9 * (k % 3) / 2 if z < 3 else 0.0)) for k, t in enumerate(turn)]
         for rad, z in ((0.4, 7.4), (1.8, 7.0), (2.9, 5.8), (3.2, 4.2), (3.0, 2.8))]
v, f = strips(crown, closed=True)
trunk = strips([[(rad * math.cos(t), rad * math.sin(t), z) for t in np.linspace(0, 2 * math.pi, 5, endpoint=False)] for rad, z in ((0.24, -0.6), (0.16, 6.0))], closed=True)
weeper = made("weeper", [(v, f + [tuple(range(seg))], WEEPER, False), (*trunk, BARK, False)])
house = at(49, 7.75)[::-1]
line, n = out(WIDE + 3.6), 0
for k in range(m):
    a, b = line[k], line[(k + 1) % m]
    span = float(np.linalg.norm(b - a))
    for j in range(max(1, round(span / 8.5))):
        x, y = a + (b - a) * (j + rng.uniform(0.25, 0.75)) / max(1, round(span / 8.5))
        if shore(x, y) < WIDE + 2.5 or inside(x, y) or math.dist((x, y), house) < 9:   # off the paving, out of the water, clear of the pavilion
            continue
        lm.place(coll, f"tree_{n:02d}", weeper, x, y, lm.rel_ground(fp, [(x, y)], low=True)[0], rng.uniform(0, 360), rng.uniform(0.8, 1.2))
        n += 1
PK["trees"] = [t for t in PK["trees"] if shore(*t["xy"]) > WIDE + 8 and math.dist(t["xy"], house) > 10]

lm.human_reference(coll, ring[0][0] * 1.08, ring[0][1] * 1.08)
print("WATER", round(water, 2), "m above the centroid's ground")
depth = max(depth, -lm.park(coll, fp, PK, "burnham"))   # the rest of the park's north part (owner 2026-10-06)
lm.detail(coll, fp, roofs=[SLATE])   # shared sub-detail pass (lm_common.detail)
lm.report(SLUG, coll, depth)
lm.context_instance(SLUG, fp)
bpy.ops.wm.save_mainfile()
