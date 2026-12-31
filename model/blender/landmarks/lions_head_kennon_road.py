"""lions-head-kennon-road: the Lion's Head on Kennon Road, a 12 m limestone lion's head (1972) facing the road on its
stone plinth, sculpted as one form: the combed gold mane with its ears, the brown face with brow, white eyes, two-part
muzzle and dark nose, the open mouth with white fangs, and two paws with white claws; trees on the slope behind (ready-made CC0 Kenney).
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

GOLD, BROWN, TAN, NOSE, MAW = (np.array(srgb(*c)) for c in ((204, 172, 104), (94, 72, 66), (168, 132, 90), (58, 52, 56), (44, 26, 24)))   # [S3]
WHITE = lm.material("MAT_lion_white", srgb(236, 232, 222), 0.7)           # eyes, fangs, claws
DARK = lm.material("MAT_lion_dark", srgb(40, 30, 28), 0.6)                # pupils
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


def head_colour(p):
    d = np.stack([mane(p) + 0.05, face(p), nose(p)])
    c = np.array([GOLD, BROWN, NOSE])[d.argmin(0)]
    c = np.where((both(p, (4.6, 0.75, 3.45), (1.1, 1.1, 0.75)) < 0)[..., None] & (d.argmin(0) == 1)[..., None], TAN, c)
    return np.where((ball(p, (4.2, 0, 2.5), (2.3, 1.8, 0.4)) < 0)[..., None], MAW, c)


def sculpt(name, form, colour, centre, turn, up, reach):
    """A grid over `form` seen from `centre`: `turn` the headings round it (0 is towards the road), `up` the heights, both in
    radians. What lies under the plinth is flattened onto it. Hollows are darker, as the app casts no shadow on a model."""
    t, u = np.meshgrid(turn, up)
    way = np.stack([np.cos(u) * np.cos(t), np.cos(u) * np.sin(t), np.sin(u)], -1)
    far = np.full(t.shape, reach)
    out = np.ones(t.shape, bool)
    for _ in range(int(reach / 0.04)):                                    # inward to the first surface
        out &= form(centre + way * far[..., None]) > 0
        far = np.where(out, far - 0.04, far)
    p = centre + way * far[..., None]
    floor = p[..., 2] < 0
    p = np.where(floor[..., None], centre + way * (centre[2] / np.maximum(-way[..., 2], 1e-3))[..., None], p)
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
sculpt("head", head, head_colour, np.array((0.4, 0.0, 4.6)), turn, up, 9.5)
for side in (-1, 1):                              # eyes, looking down the road
    E = np.array((2.62, side * 1.28, z0 + 6.62))
    L.ball(f"eye_{side}", E, 0.52, WHITE)
    L.ball(f"pupil_{side}", E + np.array((0.37, side * -0.05, 0.03)), 0.23, DARK)
for k, (fw, up_) in enumerate(((-1.05, 1), (1.05, 1), (-0.95, -1), (0.95, -1))):   # fangs, upper and lower
    zb = z0 + (2.95 if up_ > 0 else 2.05)
    L.cone(f"fang_{k}", 4.15 if up_ > 0 else 3.75, fw, 0.2, zb, zb - up_ * 0.7, WHITE, seg=6)

# [S3] two brown paws at the lion's left (the viewer's right), one raised above the other, with white claws
for k, (pa, pw, pz, size) in enumerate(((2.4, -4.3, 0.75, 1.0), (1.6, -4.7, 2.3, 0.85))):
    C = np.array((pa, pw, pz))

    def paw(p, C=C, size=size):
        q = (p - C) / size
        d = ball(q, (-1.0, 0, 0.1), (2.2, 1.3, 0.85))
        for w in (-0.96, -0.32, 0.32, 0.96):
            d = blend(d, ball(q, (1.05, w, -0.2), (0.62, 0.36, 0.55)), 0.14)
        return d * size

    sculpt(f"paw_{k}", paw, lambda p: np.broadcast_to(BROWN, p.shape), C, np.concatenate([np.radians(np.linspace(-65, 65, 18)), np.radians(np.linspace(65, 295, 8)[1:-1])]),
           np.radians(np.linspace(-70, 80, 11)), 3.0)
    for w in (-0.96, -0.32, 0.32, 0.96):
        base = C + np.array((1.5, w, -0.1)) * size
        L.beam(f"claw_{k}_{w:.1f}", L.P(base[0], base[1], z0 + base[2]), L.P(base[0] + 0.42 * size, base[1], z0 + max(base[2] - 0.45 * size, 0.05)), 0.12 * size, WHITE)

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
