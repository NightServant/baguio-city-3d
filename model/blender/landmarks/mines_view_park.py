"""mines-view-park: the observation deck on the cliff edge (stone paving on a sculpted rock base, log railings with pickets),
its timber tepee frame with the panelled canopy and the black eagle on top, the overhanging rock beside it, the
stepped stone walkway down from the park, and Benguet pines (ready-made CC0 Kenney pines).
Dimensions: model/landmarks/mines-view-park.md ([S2] OSM deck loop, walkway and cliff; heights are ESTIMATEs).
Run: /Applications/Blender.app/Contents/MacOS/Blender -b model/data/blend/baguio.blend --python model/blender/landmarks/mines_view_park.py"""
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector, noise

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import lm_common as lm  # noqa: E402

SLUG = "mines-view-park"
coll, fp = lm.begin(SLUG)
srgb = lm.srgb
ax, ay = fp["anchor_tm"]
ring = fp["rings"][0]                       # [S2] park outline, local metres around its centroid, CCW


def rock_grain():
    """Bare rock in grey, to multiply the painted colours by: seeded 1/f noise with dark cracks; tiles seamlessly."""
    f = np.hypot(np.fft.fftfreq(lm.N)[:, None] * 1.6, np.fft.fftfreq(lm.N)[None]) * lm.N     # stretched sideways, as beds are
    f[0, 0] = 1
    rnd = np.random.default_rng(1950)
    cloud = lambda e: (lambda g: g / g.std())(np.fft.ifft2(np.fft.fft2(rnd.normal(size=(lm.N, lm.N))) * f ** -e * (f > 1.5)).real)
    crack = np.exp(-(cloud(1.5) / 0.07) ** 2)
    return np.repeat((0.80 + 0.10 * cloud(1.0) - 0.34 * crack)[..., None], 3, 2)


PAVING = lm.textured("MAT_mines_paving", lm.pattern_image("TEX_mines_paving", lm.flagstones((0.46, 0.43, 0.39))), srgb(117, 110, 99), 0.9)
ROCK = lm.textured("MAT_mines_rock", lm.pattern_image("TEX_mines_rock", rock_grain()), srgb(112, 104, 94), 0.95)
nt = ROCK.node_tree                         # grain x the colours painted on the corners
tint, mix = nt.nodes.new("ShaderNodeVertexColor"), nt.nodes.new("ShaderNodeMix")
tint.layer_name, mix.data_type, mix.blend_type = "Col", "RGBA", "MULTIPLY"
mix.inputs[0].default_value = 1.0
nt.links.new(next(x for x in nt.nodes if x.type == "TEX_IMAGE").outputs["Color"], mix.inputs[6])
nt.links.new(tint.outputs["Color"], mix.inputs[7])
nt.links.new(mix.outputs[2], next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED").inputs["Base Color"])
POLE = lm.material("MAT_mines_pole", srgb(196, 168, 128), 0.8)       # [S3] pale weathered timber poles
SLAT = lm.material("MAT_mines_slat", srgb(134, 58, 52), 0.7)         # [S3] the canopy's red-brown frames
BOARD = lm.material("MAT_mines_board", srgb(148, 132, 116), 0.95)     # [S3] and its pale, weathered boards
LOG = lm.material("MAT_mines_log", srgb(84, 62, 50), 0.85)           # [S3] dark log railings
EAGLE = lm.material("MAT_mines_eagle", srgb(38, 38, 40), 0.6)        # [S3] black eagle sculpture
CURB = lm.material("MAT_mines_curb", srgb(128, 124, 116), 0.9)
# Ready-made CC0 assets (Kenney kits, model/sources.json), recoloured toward S3
PINES = lm.FloraMix("park")   # mixed species (owner 2026-10-07: "not just pine trees"), model/flora.json
S = lm.Shapes(coll, 0.0, {PAVING.name: 3.0})   # bearing 0: a = north (y), w = east (x)
rng = np.random.default_rng(1950)


def q(x, y, z):
    return (y, x, z)                        # local (x east, y north, z) -> Shapes (a, w, z)


def ztop(pts):
    """Highest ground over the given local points, relative to the anchor's, on the map's terrain (lm.rel_ground)."""
    return max(lm.rel_ground(fp, pts))


def zlow(pts):
    return min(lm.rel_ground(fp, pts, low=True))


def beam(name, p0, p1, half, mat):
    """Square-section timber from p0 to p1 (local x, y, z)."""
    d = np.subtract(p1, p0)
    d = d / np.linalg.norm(d)
    u = np.cross(d, (0, 0, 1)) if abs(d[2]) < 0.99 else np.array((1.0, 0, 0))
    u = u / np.linalg.norm(u) * half
    v = np.cross(d, u)
    v = v / np.linalg.norm(v) * half
    corners = [-u - v, u - v, u + v, -u + v]
    S.hexa(name, [q(*(np.add(p0, c))) for c in corners], [q(*(np.add(p1, c))) for c in corners], mat)


def log(name, p0, p1, r, mat, seg=6, cap=False):
    """A round timber from p0 to p1 (local x, y, z): round in its shading, and open where its ends are hidden (all but a post's top)."""
    d = np.subtract(p1, p0) / np.linalg.norm(np.subtract(p1, p0))
    u = np.cross(d, (0, 0, 1)) if abs(d[2]) < 0.99 else np.array((1.0, 0, 0))
    u /= np.linalg.norm(u)
    v = np.cross(d, u)
    off = [r * (math.cos(t) * u + math.sin(t) * v) for t in (2 * math.pi * k / seg for k in range(seg))]
    ob = S.mesh(name, [q(*(np.add(p, o))) for p in (p0, p1) for o in off],
                [(k, (k + 1) % seg, seg + (k + 1) % seg, seg + k) for k in range(seg)] + [tuple(range(seg, 2 * seg))] * cap, mat)
    ob.data.polygons.foreach_set("use_smooth", [True] * seg + [False] * cap)


def crag(name, at, out, amp):
    """Rock [S3] from rings of points (rows x columns x 3, from the bottom up), pushed along `out` by up to about `amp` metres of
    seeded noise with ledges in it. Brown, darker in hollows, moss where it lies flat."""
    rows, cols = at.shape[:2]
    n = lambda k, o=0.0: np.array([[noise.fractal(Vector(c) * k + Vector((o, o, o)), 1.0, 2.0, 4) for c in row] for row in at])
    big, small = n(0.22), n(0.75, 7.0)
    ledge = np.abs(((at[..., 2] + 1.5 * big) / 1.6) % 1 - 0.5) * 2 - 0.5
    push = amp * (1.0 * big + 0.6 * small + 0.45 * ledge + 0.45 * n(1.9, 60.0))
    v = at.copy()
    v[..., :2] += out * push[..., None]
    side = np.roll(v, -1, 1) - np.roll(v, 1, 1)
    rise = np.gradient(v, axis=0)
    up = np.cross(side, rise)
    up = up[..., 2] / (np.linalg.norm(up, axis=-1) + 1e-9)
    hollow = np.clip(0.5 + 1.6 * (push - sum(np.roll(push, k, 1) for k in (-2, -1, 1, 2)) / 4), 0, 1)
    moss = np.clip(1.3 * up + 2.2 * n(0.4, 21.0) - 0.35, 0, 1)[..., None]
    rust = np.clip(0.5 + 1.4 * n(0.5, 40.0), 0, 1)[..., None]
    rgb = np.array(srgb(140, 130, 118)) * (1 - rust) + np.array(srgb(146, 116, 94)) * rust
    rgb = (rgb * (1 - 0.75 * moss) + np.array(srgb(88, 104, 62)) * 0.75 * moss) * (0.4 + 0.75 * hollow)[..., None]
    v, rgb = (np.concatenate([x, x[:, :1]], 1) for x in (v, rgb))      # the first column again, where the grain's wrap closes
    wraps = max(1, round(np.linalg.norm(np.diff(v[rows // 2], axis=0), axis=1).sum() / 5.0))
    uvs = [(k * wraps / cols, v[i, 0, 2] / 5.0) for i in range(rows) for k in range(cols + 1)]
    c = cols + 1
    faces = [(i * c + k, i * c + k + 1, (i + 1) * c + k + 1, (i + 1) * c + k) for i in range(rows - 1) for k in range(cols)]
    ob = S.mesh(name, [q(*x) for x in v.reshape(-1, 3)], faces + [tuple(range((rows - 1) * c, rows * c - 1))], ROCK, uvs=uvs)
    ob.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT").data.foreach_set("color", np.dstack([rgb, np.ones((rows, c))]).astype(np.float32).ravel())
    ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))


def chaikin(pts):
    out = []
    for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
        out += [(0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1), (0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1)]
    return out


# --- The deck: [S2] the OSM footway loop round the cliff-top (way/53619552), grown 20% about its centre
loop = [(38.4, -0.4), (41.3, -6.6), (47.0, -11.2), (52.2, -11.8), (57.9, -7.8), (57.4, -1.5), (51.6, 3.0), (45.3, 3.0)]
cx, cy = sum(p[0] for p in loop) / len(loop), sum(p[1] for p in loop) / len(loop)
deck = chaikin([(cx + (x - cx) * 1.2, cy + (y - cy) * 1.2) for x, y in loop])
deck = [p for p in deck] if sum((x1 - x0) * (y1 + y0) for (x0, y0), (x1, y1) in zip(deck, deck[1:] + deck[:1])) < 0 else deck[::-1]
grid = [(cx + gx, cy + gy) for gx in range(-12, 13, 2) for gy in range(-12, 13, 2)]
inside_deck = lambda px, py: sum(((y0 > py) != (y1 > py)) and px < x0 + (py - y0) * (x1 - x0) / (y1 - y0)
                                 for (x0, y0), (x1, y1) in zip(deck, deck[1:] + deck[:1])) % 2 == 1
zd = ztop(deck + [p for p in grid if inside_deck(*p)]) + 0.3     # flat deck above every sample: never buried
zbot = zlow(deck) - 1.5
lowest = zbot
# Rock base: tapers out 35% to the lowest ground, so the 30 m DEM's smoothed slope reads as the cliff [S2]
n = len(deck)
seam = np.array(deck + deck[:1])
along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(seam, axis=0), axis=1))])
even = np.linspace(0, along[-1], 40, endpoint=False)
rim = np.stack([np.interp(even, along, seam[:, k]) for k in (0, 1)], 1)
out = rim - (cx, cy)
down = np.linspace(1, 0, 8)[:, None, None]
at = np.concatenate([rim * 1.0 + out * 0.35 * down, np.broadcast_to(zbot + (zd - 0.3 - zbot) * (1 - down), (8, 40, 1))], 2)
crag("deck_rock", at, out / np.linalg.norm(out, axis=1, keepdims=True), np.minimum(1.6, 5 * down[..., 0]))
S.prism("deck_paving", [(y, x) for x, y in deck], zd - 0.35, zd, PAVING)

# The rock on the deck's south side [S3: on the right, looking out east]: taller than the tepee, leaning over the deck
ROCKS = ((43.0, -13.2, 7.8, 4.3, 3.6, 1.5), (50.6, -14.8, 4.2, 3.6, 2.5, 0.4))     # x, y, height over the deck, radii, lean (ESTIMATEs)
for k, (rx, ry, h, ra, rb, lean) in enumerate(ROCKS):
    zb = min(zlow([(rx, ry)]), zd) - 1.0
    lowest = min(lowest, zb)
    levels = np.concatenate([np.linspace(zb, zd - 0.6, 2), np.linspace(zd + 0.1, zd + h, 12)])
    t = np.linspace(0, 2 * math.pi, (22, 16)[k], endpoint=False)      # a corner every 1.2 m or so
    ways = np.stack([np.cos(t), np.sin(t)], 1)
    at = []
    for z in levels:
        u = max(0.0, (z - zd) / h)
        fat = math.sqrt(1 - (max(0.0, u - 0.72) / 0.31) ** 2) * (0.86 + 0.2 * u)
        at.append([(rx + ra * fat * c, ry + rb * fat * s_ + lean * u ** 0.7, z) for c, s_ in ways])
    crag(f"rock_{k}", np.array(at), ways[None], np.full((14, 1), 1.15))


def in_rock(x, y):
    return any(((x - rx) / (ra + 0.3)) ** 2 + ((y - ry) / (rb + 0.3)) ** 2 < 1 for rx, ry, _, ra, rb, _ in ROCKS)


# Edge: a low stone curb, then log posts every ~2 m with two rails and pickets between them [S3], open at the walkway (west)
entrance = min(range(n), key=lambda i: deck[i][0])


def fence(name, p, r):
    """One bay of railing between the feet of two posts (local x, y, z); the post stands at p."""
    log(f"{name}_post", p, np.add(p, (0, 0, 1.2)), 0.15, LOG, seg=5, cap=True)
    if r is None:
        return
    for k, h in enumerate((0.25, 0.95)):
        log(f"{name}_rail_{k}", np.add(p, (0, 0, h)), np.add(r, (0, 0, h)), 0.08, LOG, seg=4)
    c = max(1, round(math.dist(p, r) / 0.6))
    for k in range(1, c):
        x, y, z = np.add(p, np.subtract(r, p) * k / c)
        log(f"{name}_picket_{k}", (x, y, z + 0.2), (x, y, z + 0.98), 0.09, LOG, seg=3)


for i in range(n):
    if i in (entrance, (entrance - 1) % n):
        continue
    (x0, y0), (x1, y1) = deck[i], deck[(i + 1) % n]
    L = math.hypot(x1 - x0, y1 - y0)
    dx, dy = (x1 - x0) / L, (y1 - y0) / L
    nx, ny = dy, -dx                        # outward for a CCW ring
    f = lambda t, o, x0=x0, y0=y0, dx=dx, dy=dy, nx=nx, ny=ny: (x0 + dx * t - nx * o, y0 + dy * t - ny * o)
    quad = [f(-0.2, 0.0), f(L + 0.2, 0.0), f(L + 0.2, 0.4), f(-0.2, 0.4)]
    S.mesh(f"curb_{i:02d}", [q(x, y, z) for z in (zd - 0.35, zd + 0.35) for x, y in quad],      # its ends only show at the opening
           [(4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6)] + [(1, 2, 6, 5)] * ((i + 2) % n == entrance) + [(3, 0, 4, 7)] * ((i - 1) % n == entrance), CURB)
    bays = max(1, round(L / 2.0))
    feet = [(*f(k * L / bays, 0.2), zd + 0.3) for k in range(bays + 1)]
    for k in range(bays):
        if not in_rock(*feet[k][:2]):
            fence(f"rail_{i:02d}_{k}", feet[k], None if in_rock(*feet[k + 1][:2]) else feet[k + 1])
    if (i + 2) % n == entrance:             # the last post before the opening
        fence(f"rail_{i:02d}_end", feet[-1], None)

# --- The tepee [S3], measured off the 2022 photo in canopy widths (10.8 m, an ESTIMATE from the people in it): legs in pairs
# that splay outward, a canopy of overlapping boards in red frames, poles that meet 4.5 m above it, the eagle on top.
tx, ty = cx, cy
ZF = zd + 0.4                               # [S3] it stands on a low stone platform, two steps up from the entrance
ZC = ZF + 2.8
polar = lambda rad, t, z: (tx + rad * math.cos(t), ty + rad * math.sin(t), z)
S.prism("platform", [q(*polar(3.5, 2 * math.pi * k / 16, 0))[:2] for k in range(16)], zd - 0.1, ZF, PAVING)
S.box("platform_step", ty - 1.2, ty + 1.2, tx - 3.9, tx - 3.2, zd - 0.1, zd + 0.2, PAVING)
for k in range(8):
    t = 2 * math.pi * (k + 0.5) / 8
    for j, d in enumerate((-0.17, 0.17)):
        log(f"leg_{k}_{j}", polar(2.25, t + 0.25 * d, ZF - 0.05), polar(3.05, t + d, ZC + 0.05), 0.08, POLE)
for k in range(12):                         # overlapping in turn, so the lower ones' frames show at the sides
    t, z = 2 * math.pi * k / 12, ZC + 0.17 * (k % 2)
    ends = [(1.2, -0.16), (4.9, -0.33), (4.9, 0.33), (1.2, 0.16)]
    S.mesh(f"canopy_{k}", [q(*polar(rad, t + d, z + h)) for h in (0.08, 0.14) for rad, d in ends], [(3, 2, 1, 0), (4, 5, 6, 7)], BOARD)
    for j, side in enumerate((-1, 1)):
        log(f"canopy_{k}_edge_{j}", polar(1.2, t + 0.16 * side, z + 0.05), polar(5.15, t + 0.33 * side, z + 0.05), 0.09, SLAT, seg=4, cap=True)
        log(f"canopy_{k}_tip_{j}", polar(4.6, t + 0.12 * side, z + 0.02), polar(5.5, t + 0.12 * side, z + 0.02), 0.06, POLE, seg=4, cap=True)
    log(f"canopy_{k}_rim", polar(4.75, t - 0.33, z + 0.05), polar(4.75, t + 0.33, z + 0.05), 0.08, SLAT, seg=4)
ZT = ZC + 4.5
for k in range(10):
    t = 2 * math.pi * k / 10
    log(f"pole_{k:02d}", polar(1.4, t, ZC), polar(0.12, t, ZT), 0.07, POLE, seg=5)
wing = [(0.51, 0.0), (0.66, 0.12), (0.66, 0.24), (0.49, 0.24), (0.53, 0.38), (0.93, 0.38), (0.93, 0.51), (0.59, 0.51), (0.62, 0.65), (1.2, 0.65), (1.2, 0.78),
        (0.53, 0.78), (0.3, 0.41)]          # [S3] three stepped feathers a side, flat, across the view
eagle = [(ty + a, ZT - 0.05 + 1.05 * z) for a, z in wing] + [(ty - a, ZT - 0.05 + 1.05 * z) for a, z in wing[::-1]]
S.slab("eagle", "w", tx - 0.09, -0.18, eagle, [tuple(range(len(eagle)))], EAGLE)
S.box("eagle_body", ty - 0.13, ty + 0.13, tx - 0.18, tx + 0.18, ZT - 0.15, ZT + 0.62, EAGLE)
beam("lamp_arm", (tx, ty - 0.2, ZT - 0.8), (tx - 0.3, ty - 1.6, ZT - 0.25), 0.04, EAGLE)     # [S3] a street lamp on one pole
beam("lamp", (tx - 0.3, ty - 1.5, ZT - 0.25), (tx - 0.4, ty - 2.0, ZT - 0.1), 0.09, EAGLE)

# --- The walkway down from the park [S2] footway way/53619549: 3 m stone treads, 1 m long, each level
# with the highest ground under it (so steps appear where the slope drops), railing on the north side (S3: on the left, going down)
path = [(-6.8, -7.9), (-2.2, -7.3), (11.6, -7.4), (16.1, -6.8), (21.4, -6.1), (32.0, -0.6), (38.4, -0.4)]
segs = []
for (x0, y0), (x1, y1) in zip(path, path[1:]):
    L = math.hypot(x1 - x0, y1 - y0)
    for k in range(math.ceil(L)):
        segs.append(((x0, y0), ((x1 - x0) / L, (y1 - y0) / L), k, min(k + 1.0, L)))
steps = []
for (x0, y0), (dx, dy), t0, t1 in segs:
    nx, ny = -dy, dx                        # left of travel = north side
    corners = [(x0 + dx * t + nx * o, y0 + dy * t + ny * o) for t, o in ((t0, -1.5), (t1 + 0.05, -1.5), (t1 + 0.05, 1.5), (t0, 1.5))]
    steps.append((corners, ztop(corners) + 0.15, (x0 + dx * t0 + nx * 1.7, y0 + dy * t0 + ny * 1.7)))
for i, (corners, h, _) in enumerate(steps):
    lowest = min(lowest, h - 1.5)
    shows = [True] * 4                      # a riser that the next tread stands against is left out
    for k, j in ((1, i + 1), (3, i - 1)):
        shows[k] = not 0 <= j < len(steps) or steps[j][1] < h or segs[j][1] != segs[i][1]
    S.mesh(f"tread_{i:03d}", [q(x, y, z) for z in (h - 1.5, h) for x, y in corners], [(4, 5, 6, 7)] + [(k, (k + 1) % 4, 4 + (k + 1) % 4, 4 + k) for k in range(4) if shows[k]], PAVING)
posts = steps[::2]
for i, (_, h, (px, py)) in enumerate(posts):
    _, h1, (px1, py1) = posts[min(i + 1, len(posts) - 1)]
    fence(f"walk_{i:03d}", (px, py, h - 0.1), None if i + 1 == len(posts) else (px1, py1, h1 - 0.1))

# --- Benguet pines across the park [S1, S3], clear of the deck and the walkway (jittered 12 m grid)


def inside_park(px, py):
    hit = False
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        if (y0 > py) != (y1 > py) and px < x0 + (py - y0) * (x1 - x0) / (y1 - y0):
            hit = not hit
    return hit


def near_path(px, py, gap):
    for (x0, y0), (x1, y1) in zip(path, path[1:]):
        L2 = (x1 - x0) ** 2 + (y1 - y0) ** 2
        t = max(0.0, min(1.0, ((px - x0) * (x1 - x0) + (py - y0) * (y1 - y0)) / L2))
        if math.hypot(px - x0 - t * (x1 - x0), py - y0 - t * (y1 - y0)) < gap:
            return True
    return False


trees = 0
for gx in np.arange(-60, 70, 12.0):
    for gy in np.arange(-20, 40, 12.0):
        px, py = gx + rng.uniform(-3, 3), gy + rng.uniform(-3, 3)
        if not inside_park(px, py) or near_path(px, py, 6.0) or math.hypot(px - cx, py - cy) < 16:
            continue
        z = zlow([(px, py)]) - 0.3
        lowest = min(lowest, z)
        lm.place(coll, f"tree_{trees:02d}", PINES[trees], px, py, z, rng.uniform(0, 360), rng.uniform(0.85, 1.15))
        trees += 1

for ob in coll.all_objects:                 # the stairs stay square: rounding them costs more bytes than the rest together
    if "platform" in ob.name:
        lm.finish(ob, 0.06, segments=1)
lm.human_reference(coll, cx + 3.5, cy - 3.5)
print("DECK", round(zd, 2), "m vs the centroid's ground; rock base to", round(zbot, 2), "; trees", trees)
depth = -lowest
lm.detail(coll, fp, blocks=[CURB])   # shared sub-detail pass (lm_common.detail)
lm.report(SLUG, coll, depth)
lm.context_instance(SLUG, fp)
bpy.ops.wm.save_mainfile()
