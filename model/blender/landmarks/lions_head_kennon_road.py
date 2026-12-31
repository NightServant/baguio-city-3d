"""lions-head-kennon-road: the Lion's Head on Kennon Road, a 12 m limestone lion's head (1972) facing the road on its
stone plinth, sculpted as one form: the combed orange-brown mane with its ears, the paler face with brow, amber eyes,
two-part muzzle and dark nose, the open mouth with fangs, and its two forelegs, the left on a wall that says WELCOME; trees on the slope behind (ready-made CC0 Kenney).
Dimensions: model/landmarks/lions-head-kennon-road.md ([S2] OSM outline, height 12 m; the carving is an ESTIMATE).
Run: /Applications/Blender.app/Contents/MacOS/Blender -b model/data/blend/baguio.blend --python model/blender/landmarks/lions_head_kennon_road.py"""
import math
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import lm_common as lm  # noqa: E402
from mesh_clean import _shared as shared_material  # noqa: E402

SLUG = "lions-head-kennon-road"
coll, fp = lm.begin(SLUG)
srgb = lm.srgb
rng = np.random.default_rng(1972)             # seeded; carved in 1972 [S2]

# [S4] as repainted: orange-brown, paler on the face, going to a purple-brown under the jaw and paws
MANE, FACE, TAN, NOSE, MAW, UNDER = (np.array(srgb(*c)) for c in ((196, 122, 70), (222, 164, 108), (232, 188, 140), (62, 50, 54), (40, 34, 36), (92, 66, 62)))
IVORY = lm.material("MAT_lion_ivory", srgb(208, 184, 138), 0.7)           # fangs and claws
AMBER = lm.material("MAT_lion_amber", srgb(204, 164, 58), 0.4)            # eyes
DARK = lm.material("MAT_lion_dark", srgb(40, 30, 28), 0.6)                # pupils and the eyes' rims
PLINTH = lm.material("MAT_lion_plinth", srgb(146, 140, 130), 0.95)
PAINT = shared_material("MAT_lion_paint", 0.9)                            # its colour comes from the vertices
TREES = lm.FloraMix("forest")   # mixed species (owner 2026-10-07: "not just pine trees"), model/flora.json
L = lm.Shapes(coll, 90.0, {})     # [S2] Kennon Road runs past the east side: the lion faces east (a)
ring = fp["rings"][0]
zt = max(lm.rel_ground(fp, ring))
zl = min(lm.rel_ground(fp, ring, low=True)) - 1.0
z0 = zt + 0.8                                   # top of the plinth (ESTIMATE)
H = 12.0                                        # [S2] height=12
S = lm.Shapes(coll, 0.0, {})
S.prism("plinth", [(y, x) for x, y in ring], zl, z0, PLINTH, tessellate=True)

# The sculpture [S3]: ellipsoids blended into one form (a towards the road, w to the lion's right, z up from the plinth),
# then a grid of four-sided faces laid over it by looking inward from all round, close-set on the face and wide at the back.


def ball(p, c, r):
    """Distance to an ellipsoid (near enough for blending)."""
    q = (p - np.array(c)) / np.array(r)
    k = np.linalg.norm(q, axis=-1)
    return (k - 1) * min(r)


def blend(a, b, k):
    """The union of two forms with a soft joint `k` wide."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def both(p, c, r):
    """A form and its mirror image on the other side of the face."""
    return np.minimum(ball(p, c, r), ball(p, (c[0], -c[1], c[2]), r))


def mane(p):
    d = blend(ball(p, (-1.0, 0, 6.2), (3.7, 4.7, 5.9)), ball(p, (-1.0, 0, 2.6), (3.5, 5.0, 4.2)), 1.2)
    d = blend(d, both(p, (1.2, 3.9, 9.5), (0.8, 1.15, 1.25)), 0.3)                                       # the ears
    lock = 9.0 * np.arctan2(p[..., 1], p[..., 0] + 2.0) + 1.4 * np.sin(0.9 * p[..., 2]) + 0.8 * np.sin(1.7 * p[..., 2] + 2.0)
    return d - 0.17 * np.sin(lock) - 0.09 * np.sin(2.3 * lock + 1.1 * p[..., 2])                             # combed locks


def face(p):
    d = ball(p, (1.1, 0, 4.9), (2.0, 2.95, 4.5))
    d = blend(d, ball(p, (2.6, 0, 7.5), (0.95, 2.35, 0.6)), 0.5)                                          # brow
    for t in np.linspace(0, 1, 4):                                                                         # bridge of the nose
        d = blend(d, ball(p, (2.9 + 1.25 * t, 0, 7.3 - 2.2 * t), (0.8, 0.72, 0.8)), 0.5)
    d = blend(d, both(p, (2.1, 1.75, 4.7), (1.2, 1.15, 1.6)), 0.6)                                          # cheeks
    d = blend(d, both(p, (3.6, 0.8, 3.8), (1.35, 1.15, 1.05)), 0.4)                                      # the muzzle's two halves
    d = blend(d, ball(p, (2.5, 0, 1.2), (1.85, 2.2, 1.2)), 0.6)                                           # chin
    d = np.maximum(d, -both(p, (3.3, 1.3, 6.62), (0.8, 0.66, 0.36)))                                        # eye sockets
    return np.maximum(d, -ball(p, (4.3, 0, 2.5), (2.2, 1.75, 0.34)))                                        # the open mouth


nose = lambda p: ball(p, (4.85, 0, 4.75), (0.62, 0.86, 0.52))
head = lambda p: np.minimum(blend(face(p), nose(p), 0.2), mane(p))


def shaded(c, p, low, high):
    """`c` going to the dark paint from height `high` down to `low`."""
    k = np.clip((p[..., 2] - low) / (high - low), 0, 1)[..., None]
    return UNDER * (1 - k) + c * k


def head_colour(p):
    d = np.stack([mane(p) + 0.05, face(p), nose(p)])
    c = np.array([MANE, FACE, NOSE])[d.argmin(0)]
    c = np.where((both(p, (4.6, 0.75, 3.45), (1.1, 1.1, 0.75)) < 0)[..., None] & (d.argmin(0) == 1)[..., None], TAN, c)
    c = shaded(c, p, 0.6, 2.6)
    return np.where((ball(p, (4.2, 0, 2.5), (2.3, 1.8, 0.4)) < 0)[..., None], MAW, c)


def around(centre, turn, up):
    """Rays from one point: `turn` the headings round it (0 is towards the road), `up` the heights, both in radians."""
    t, u = np.meshgrid(turn, up)
    return np.broadcast_to(centre, (*t.shape, 3)), np.stack([np.cos(u) * np.cos(t), np.cos(u) * np.sin(t), np.sin(u)], -1)


def along(path, rows, cols):
    """Rays from a limb's axis, square to it, fanning out over both of its ends."""
    path = np.array(path, float)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    s_ = np.concatenate([np.zeros(3), np.linspace(0, d[-1], rows), np.full(4, d[-1])])
    lean = np.radians(np.concatenate([[-80, -50, -25], np.zeros(rows), [20, 42, 62, 82]]))
    c = np.stack([np.interp(s_, d, path[:, k]) for k in range(3)], -1)
    fwd = np.stack([np.interp(np.clip(s_ + 0.4, 0, d[-1]), d, path[:, k]) - np.interp(np.clip(s_ - 0.4, 0, d[-1]), d, path[:, k]) for k in range(3)], -1)
    fwd /= np.linalg.norm(fwd, axis=-1, keepdims=True)
    side = np.cross(fwd, (0, 0, 1.0))
    side /= np.linalg.norm(side, axis=-1, keepdims=True)
    top = np.cross(side, fwd)
    t = np.linspace(0, 2 * math.pi, cols, endpoint=False)[None, :, None]
    ray = np.cos(t) * side[:, None] + np.sin(t) * top[:, None]
    return np.broadcast_to(c[:, None], ray.shape), np.cos(lean)[:, None, None] * ray + np.sin(lean)[:, None, None] * fwd[:, None]


def sculpt(name, form, colour, rays, reach):
    """A grid laid over `form` by looking inward along `rays` (where each starts, which way it points). What lies under the
    plinth is flattened onto it. Hollows are darker, as the app casts no shadow on a model."""
    centre, way = rays
    t = way[..., 0]
    far = np.full(t.shape, reach)
    out = np.ones(t.shape, bool)
    for _ in range(int(reach / 0.04)):                                    # inward to the first surface
        out &= form(centre + way * far[..., None]) > 0
        far = np.where(out, far - 0.04, far)
    p = centre + way * far[..., None]
    floor = p[..., 2] < 0
    p = np.where(floor[..., None], centre + way * (centre[..., 2] / np.maximum(-way[..., 2], 1e-3))[..., None], p)
    slope = np.stack([form(p + e) - form(p - e) for e in np.eye(3) * 0.05], -1)
    slope /= np.linalg.norm(slope, axis=-1, keepdims=True) + 1e-9
    open_ = np.clip(sum(form(p + slope * r) / r for r in (0.35, 0.9)) / 2, 0, 1)
    rgb = colour(p - slope * 0.02) * (0.42 + 0.58 * open_)[..., None]
    rows, cols = t.shape
    faces = [(r * cols + c, r * cols + (c + 1) % cols, (r + 1) * cols + (c + 1) % cols, (r + 1) * cols + c) for r in range(rows - 1) for c in range(cols)]
    ob = L.mesh(name, [(a, w, z0 + z) for a, w, z in p.reshape(-1, 3)], faces + [tuple(range(cols)), tuple(range((rows - 1) * cols, rows * cols))], PAINT)
    col = ob.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    col.data.foreach_set("color", np.dstack([rgb, np.ones(t.shape)]).astype(np.float32).ravel())
    ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
    return ob


front = np.radians(np.linspace(-62, 62, 35))
turn = np.concatenate([front, np.radians(np.linspace(62, 298, 17)[1:-1])])
up = np.radians(np.concatenate([np.linspace(-62, 42, 34), np.linspace(42, 86, 9)[1:]]))
sculpt("head", head, head_colour, around((0.4, 0.0, 4.6), turn, up), 9.5)
for side in (-1, 1):                              # eyes, looking down the road
    E = np.array((2.62, side * 1.28, z0 + 6.62))
    L.ball(f"rim_{side}", E, 0.52, DARK)
    L.ball(f"eye_{side}", E + np.array((0.17, side * -0.02, 0.0)), 0.41, AMBER)
    L.ball(f"pupil_{side}", E + np.array((0.47, side * -0.06, 0.03)), 0.15, DARK)
for k, (fw, up_) in enumerate(((-1.05, 1), (1.05, 1), (-0.95, -1), (0.95, -1))):   # fangs, upper and lower
    zb = z0 + (2.95 if up_ > 0 else 2.05)
    L.cone(f"fang_{k}", 4.15 if up_ > 0 else 3.75, fw, 0.2, zb, zb - up_ * 0.7, IVORY, seg=6)

# The forelegs [S4], one a side: the right lies low on the stone wall, out from under the chin to 1.4 m past the muzzle; the
# left rests on a wall beside the head, its paw raised to the mouth with the claws hanging down.
TOES = (-0.87, -0.29, 0.29, 0.87)


def foreleg(name, path, radii, paw, paw_r, toe, toe_r, claw):
    """`path` the bones' line with a radius at each point; the paw, its toes and claws relative to the line's end."""
    path, end = np.array(path, float), np.array(path[-1], float)

    def form(p):
        d = np.full(p.shape[:-1], 99.0)
        for a, b, ra, rb in zip(path, path[1:], radii, radii[1:]):
            k = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
            d = blend(d, np.linalg.norm(p - a - k[..., None] * (b - a), axis=-1) - (ra + (rb - ra) * k), 0.3)
        d = blend(d, ball(p, end + paw, paw_r), 0.4)
        for w in TOES:
            d = blend(d, ball(p, end + toe + np.array((0, w, 0)), toe_r), 0.12)
        return d

    sculpt(name, form, lambda p: shaded(np.broadcast_to(FACE, p.shape), p, end[2] - 0.7, end[2] + 0.4), along(path, 12, 22), 3.0)
    for w in TOES:
        a, b = (end + np.array((c[0], w, c[1])) for c in claw)
        L.beam(f"{name}_claw_{w:.1f}", L.P(a[0], a[1], z0 + a[2]), L.P(b[0], b[1], z0 + max(b[2], 0.05)), 0.11, IVORY)


foreleg("right", [(0.4, 2.7, 0.3), (2.6, 2.3, 0.45), (4.6, 1.8, 0.7)], (0.7, 0.85, 0.95), np.array((0.3, 0, 0.1)), (1.5, 1.25, 0.8),
        np.array((1.15, 0, -0.2)), (0.8, 0.34, 0.52), ((1.65, -0.1), (2.1, -0.6)))
WALL = lm.material("MAT_lion_wall", srgb(58, 54, 60), 0.9)                # [S4] the dark wall under the left foreleg
ledge = [(a, w, 1.0 + 0.207 * (a + 4.2)) for a, w in ((-4.6, -3.4), (-4.2, -6.0), (1.6, -6.0), (2.6, -4.9), (2.6, -2.6))]
m = len(ledge)
L.mesh("ledge", [(a, w, zl) for a, w, _ in ledge] + [(a, w, z0 + h) for a, w, h in ledge],
       [tuple(range(m)), tuple(range(m, 2 * m))] + [(k, (k + 1) % m, m + (k + 1) % m, m + k) for k in range(m)], WALL)
foreleg("left", [(-3.9, -4.7, 1.3), (-1.2, -5.4, 2.25), (1.2, -5.0, 2.85), (2.3, -4.2, 3.1)], (0.55, 0.75, 0.8, 0.8), np.array((0.1, 0, 0.0)), (1.1, 1.2, 0.8),
        np.array((0.85, 0, -0.45)), (0.52, 0.33, 0.85), ((1.2, -0.95), (1.3, -1.75)))

YELLOW = lm.material("MAT_lion_yellow", srgb(226, 190, 60), 0.8)
L.letters("welcome", "WELCOME", (-1.9, -6.0, z0 + 0.0), (-1, 0, 0), (0, 0, 1), 0.72, 0.06, YELLOW)   # [S4] towards the road from the city

n = 0
for x, y in ((-14.0, -10.0), (-16.0, 4.0), (-12.0, 14.0), (-24.0, -2.0), (-22.0, 16.0), (-20.0, -16.0)):
    z = lm.rel_ground(fp, [(x, y)], low=True)[0] - 0.3
    zl = min(zl, z)
    lm.place(coll, f"tree_{n}", TREES[n], x, y, z, rng.uniform(0, 360), rng.uniform(0.85, 1.15))
    n += 1

lm.finish_all(coll)
lm.human_reference(coll, 9.0, -5.0)
print("PLINTH", round(z0, 2))
lm.detail(coll, fp, blocks=[PLINTH])   # shared sub-detail pass (lm_common.detail)
lm.report(SLUG, coll, -zl)
lm.context_instance(SLUG, fp)
bpy.ops.wm.save_mainfile()
