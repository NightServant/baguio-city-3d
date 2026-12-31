"""baguio-city-hall: Baguio City Hall: the white two-storey building on its OSM outline with dark-green window
bands, a green canopy between the floors and dark-green hip roofs with gablets, the tall four-column portico with
its lettered pediment and front stair, the white stepped clock tower and the flagpole; trees round it (ready-made CC0 Kenney).
Dimensions: model/landmarks/baguio-city-hall.md ([S2] OSM outline; heights are ESTIMATEs from [S3]).
Run: /Applications/Blender.app/Contents/MacOS/Blender -b model/data/blend/baguio.blend --python model/blender/landmarks/baguio_city_hall.py"""
import math
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import lm_common as lm  # noqa: E402

SLUG = "baguio-city-hall"
coll, fp = lm.begin(SLUG)
srgb = lm.srgb
rng = np.random.default_rng(1909)             # seeded; the city's charter year


def facade(sill):
    """White wall (3.6 m tile = one storey): a dark-green band at the floor line and one 2.2 x 2.0 m window with
    a dark-green frame and mullions per tile; `sill` sets where the window's foot falls (mod 3.6 m)."""
    Y, X, grain = lm._grid()
    v, u = (Y * 3.6 - sill) % 3.6, X * 3.6
    out = np.array((0.94, 0.94, 0.92)) * (1 + 0.01 * grain)
    band = (v > 3.25) & (v < 3.45)
    win = (np.abs(u - 1.8) < 1.1) & (v > 0.6) & (v < 2.6)
    frame = win & ((np.abs(u - 1.8) > 1.0) | (v < 0.7) | (v > 2.5) | (np.abs(u - 1.8) < 0.04) | (np.abs(v - 1.9) < 0.04))
    out = np.where(win[..., None], np.array((0.20, 0.24, 0.26)), out)
    out = np.where((frame | band)[..., None], np.array((0.12, 0.30, 0.22)), out)
    return out


ROOF = lm.material("MAT_cityhall_roof", srgb(40, 84, 62), 0.6)          # [S3] dark-green roofs
WHITE = lm.material("MAT_cityhall_white", srgb(240, 240, 236), 0.7)
STEP = lm.material("MAT_cityhall_steps", srgb(200, 196, 188), 0.9)
CLOCK = lm.material("MAT_cityhall_clock", srgb(36, 40, 44), 0.5)
SHADE = lm.material("MAT_cityhall_shade", srgb(168, 170, 168), 0.8)       # the loggia's wall, which the app can't shade
FACE = lm.material("MAT_cityhall_face", srgb(236, 232, 214), 0.7)
PLANT = lm.material("MAT_cityhall_plant", srgb(70, 112, 52), 0.95)
PINES = lm.FloraMix("park")   # mixed species (owner 2026-10-07: "not just pine trees"), model/flora.json
# [S2] the outline's sides run at 45 / 135 deg: a along the building (north-east), w across; the portico's
# projection is on the -w side, so the front faces north-west
B = lm.Shapes(coll, 45.0, {}, pitch_deg=20.0)   # [S3] low hips
ring = fp["rings"][0]
z_hi = max(lm.rel_ground(fp, ring))
z_lo = min(lm.rel_ground(fp, ring, low=True))
z0 = z_hi + 0.3                               # ground floor (ESTIMATE): clear of the map terrain everywhere
zl = z_lo - 1.0
EAVE = z0 + 7.2                               # two 3.6 m storeys
WALL = lm.textured("MAT_cityhall_wall", lm.pattern_image("TEX_cityhall_wall", facade(z0 % 3.6)), srgb(232, 232, 228), 0.8)
B.tile[WALL.name] = 3.6
# [S2] the outline without its 6 x 4.5 m bump, which is the stair; [S3] the 14 m projection behind it is the portico,
# open between its end walls: the wall stands back 2.6 m there
PA0, PA1, PW, BACK = 1.5, 15.9, -14.8, -12.2
IN0, IN1 = PA0 + 1.5, PA1 - 1.5
body = [q for q in (B.xy(x, y, 0)[:2] for x, y in ring) if q[1] > -14.6 or not 1.0 < q[0] < 16.4]
k = next(i for i, q in enumerate(body) if 15 < q[0] < 17 and abs(q[1] + 9.6) < 0.3)
hall = body[:k + 1] + [(PA1, PW), (IN1, PW), (IN1, BACK), (IN0, BACK), (IN0, PW), (PA0, PW)] + body[k + 1:]
B.prism("walls", hall, zl, EAVE, WALL, tessellate=True)
# canopy and eaves run along the walls and die into the portico's sides
B.sweep("canopy", body, [(-0.1, z0 + 3.95), (0.9, z0 + 3.45), (0.9, z0 + 3.3), (-0.1, z0 + 3.3)], ROOF)   # [S3] the green canopy between the floors
B.sweep("eaves", body, [(-0.1, EAVE - 0.45), (0.45, EAVE - 0.45), (0.45, EAVE - 0.05), (-0.1, EAVE - 0.05)], WHITE)
# Hip roofs over the outline's rectangles (a0, a1, w0, w1), read off S2 in this frame
for i, r in enumerate(((-19.1, 38.5, -9.6, 13.9), (38.5, 59.7, -19.2, 20.0), (-62.0, -19.0, -19.0, 5.5), (-69.2, -62.0, -7.0, 4.0),
                       (-37.3, -19.0, 5.5, 20.3), (1.6, 15.9, 13.9, 20.3))):
    a0, a1, w0, w1 = r
    B.hip(f"roof_{i}", a0 - 0.9, a1 + 0.9, w0 - 0.9, w1 + 0.9, EAVE, ROOF)
G = lm.Shapes(coll, 45.0, {}, pitch_deg=32.0)     # [S3] small gablets along the front eaves
for i, (ga, gw) in enumerate(((-14.5, -9.6), (-8.5, -9.6), (-2.5, -9.6), (21.0, -9.6), (27.0, -9.6), (33.0, -9.6), (49.0, -19.2), (-50.0, -19.0), (-40.0, -19.0), (-30.0, -19.0))):
    _, gz = G.gable_along_w(f"gablet_{i}", ga - 1.6, ga + 1.6, gw - 0.95, gw + 3.4, EAVE + 0.1, ROOF)
    G.slab(f"gablet_{i}_front", "w", gw - 0.95, -0.06, [(ga - 1.25, EAVE + 0.2), (ga + 1.25, EAVE + 0.2), (ga, gz - 0.12)], [(0, 1, 2)], WHITE)
    G.slab(f"gablet_{i}_vent", "w", gw - 1.0, -0.06, [(ga - 0.55, EAVE + 0.3), (ga + 0.55, EAVE + 0.3), (ga, gz - 0.4)], [(0, 1, 2)], CLOCK)

# The portico [S3]: end walls, four tall square columns between them, an entablature lettered CITY HALL BAGUIO, a deep
# pediment with raking mouldings, and the stair down over the outline's bump
TA, TOP, FLOOR = (PA0 + PA1) / 2, EAVE + 1.3, z0 + 1.2                       # ESTIMATES from S3
P = lm.Shapes(coll, 135.0, {}, pitch_deg=22.0)  # a turned frame: its a is B's w, its w is B's -a
B.box("portico_floor", PA0, PA1, PW - 0.6, BACK + 0.1, zl, FLOOR, STEP)
B.box("loggia_wall", IN0, IN1, BACK - 0.12, BACK + 0.1, FLOOR, EAVE + 0.4, SHADE)       # in the columns' shade
for a0, a1 in ((PA0 - 0.1, IN0), (IN1, PA1 + 0.1)):
    B.box(f"anta_{a0:.0f}", a0, a1, PW - 0.35, BACK + 0.2, FLOOR, TOP - 2.0, WHITE)
    B.box(f"anta_{a0:.0f}_foot", a0 - 0.1, a1 + 0.1, PW - 0.45, PW + 0.4, FLOOR, FLOOR + 0.5, WHITE)
    B.window(f"anta_{a0:.0f}_window", "w", PW - 0.35, -1, (a0 + a1) / 2, 0.6, FLOOR + 1.2, FLOOR + 2.7, CLOCK, WHITE, lights=(1, 2))
for k, ca in enumerate(np.linspace(IN0 + 1.55, IN1 - 1.55, 4)):
    B.box(f"column_{k}", ca - 0.42, ca + 0.42, PW - 0.3, PW + 0.54, FLOOR + 0.4, TOP - 2.4, WHITE)
    B.box(f"column_{k}_foot", ca - 0.55, ca + 0.55, PW - 0.43, PW + 0.67, FLOOR, FLOOR + 0.4, WHITE)
    B.box(f"column_{k}_head", ca - 0.58, ca + 0.58, PW - 0.46, PW + 0.7, TOP - 2.4, TOP - 2.0, WHITE)
for k, ca in enumerate(np.linspace(IN0 + 1.9, IN1 - 1.9, 3)):
    B.window(f"loggia_door_{k}", "w", BACK - 0.12, -1, ca, 1.7, FLOOR, FLOOR + 2.9, CLOCK, WHITE, lights=(2, 1))
    B.window(f"loggia_window_{k}", "w", BACK - 0.12, -1, ca, 1.7, FLOOR + 3.9, FLOOR + 5.7, CLOCK, WHITE)
B.box("entablature", PA0 - 0.3, PA1 + 0.3, PW - 0.55, -9.6, TOP - 2.0, TOP - 0.3, WHITE)
B.box("cornice", PA0 - 0.75, PA1 + 0.75, PW - 1.5, -9.6, TOP - 0.3, TOP, WHITE)
for k, da in enumerate(np.linspace(PA0 - 0.2, PA1 + 0.2, 22)):
    B.box(f"dentil_{k}", da - 0.14, da + 0.14, PW - 0.85, PW - 0.5, TOP - 0.55, TOP - 0.3, WHITE)
_, zr = P.gable_along_a("portico_roof", PW - 1.1, -2.0, -PA1 - 0.9, -PA0 + 0.9, TOP + 0.12, ROOF)            # ridge front to back
half, rise = (PA1 - PA0) / 2 + 0.75, zr - TOP - 0.25
B.slab("pediment", "w", PW - 1.1, -0.06, [(TA - half, TOP), (TA + half, TOP), (TA, TOP + rise)], [(0, 1, 2)], WHITE)
inner = 1 - 0.62 / rise
B.slab("pediment_mouldings", "w", PW - 1.1, -0.4, [(TA - half, TOP), (TA, TOP + rise), (TA + half, TOP), (TA - half * inner + 0.5, TOP), (TA, TOP + rise * inner), (TA + half * inner - 0.5, TOP)],
       [(0, 1, 4, 3), (1, 2, 5, 4)], WHITE)
B.letters("lettering", "CITY HALL", (TA, PW - 0.6, TOP - 1.27), (-1, 0, 0), (0, 0, 1), 0.42, 0.12, CLOCK)
B.letters("lettering_2", "BAGUIO", (TA, PW - 0.6, TOP - 1.85), (-1, 0, 0), (0, 0, 1), 0.42, 0.12, CLOCK)
RISERS = 14                                     # [S2] the bump is 4.5 m deep: 14 treads of 0.36 m, 0.15 m risers (ESTIMATE)
for k in range(RISERS):
    B.box(f"stair_{k}", 4.6, 12.8, PW - 0.6 - 0.36 * (k + 1), PW - 0.6 - 0.36 * k, zl, FLOOR - 0.15 * (k + 1), STEP)
for a0, a1 in ((3.7, 4.6), (12.8, 13.7)):       # cheek walls that step down with it, with planting
    for k, (w0, w1, dz) in enumerate(((PW - 2.6, PW - 0.6, 0.35), (PW - 4.4, PW - 2.6, -0.45), (PW - 5.9, PW - 4.4, -1.2))):
        B.box(f"cheek_{a0:.0f}_{k}", a0, a1, w0, w1, zl, FLOOR + dz, WHITE)
        B.box(f"cheek_{a0:.0f}_{k}_green", a0 + 0.15, a1 - 0.15, w0 + 0.2, w1 - 0.2, FLOOR + dz, FLOOR + dz + 0.45, PLANT)

# The clock tower [S3]: a base with a balustrade and corner pinnacles, a tall stage with louvres and a clock on each
# face, two smaller stages, a cap and a spire
TW = -8.6


def stage(name, half, z_0, z_1, lip=0.18):
    B.box(name, TA - half, TA + half, TW - half, TW + half, z_0, z_1, WHITE)
    B.box(f"{name}_cornice", TA - half - lip, TA + half + lip, TW - half - lip, TW + half + lip, z_1, z_1 + 0.3, WHITE)
    return z_1 + 0.3


square = lambda h: [(TA - h, TW - h), (TA + h, TW - h), (TA + h, TW + h), (TA - h, TW + h)]
z1 = stage("tower_base", 2.9, EAVE, EAVE + 5.0)
B.sweep("tower_balustrade", square(2.75), [(-0.12, z1), (0.12, z1), (0.12, z1 + 0.9), (-0.12, z1 + 0.9)], WHITE)
for a, w in square(2.75):
    B.box(f"tower_post_{a:.0f}_{w:.0f}", a - 0.25, a + 0.25, w - 0.25, w + 0.25, z1, z1 + 1.2, WHITE)
    B.pyramid(f"tower_post_{a:.0f}_{w:.0f}_cap", a, w, 0.3, z1 + 1.2, z1 + 1.9, WHITE)
z2 = stage("tower_clock_stage", 1.9, z1, z1 + 5.2)
for axis, c, at in (("w", TA, TW), ("a", TW, TA)):
    for o in (-1, 1):
        f = at + 1.9 * o
        for d in (-0.95, 0.95):
            B.window(f"louvre_{axis}_{o}_{d:+.0f}", axis, f, o, c + d, 0.55, z1 + 1.1, z1 + 2.9, CLOCK, WHITE, bar=0.1, out=0.12, lights=(1, 4))
        B.disc(f"clock_{axis}_{o}", axis, f + (0.08 if o > 0 else 0.0), c, z1 + 4.1, 0.8, 0.08, FACE)
        B.ring(f"clock_{axis}_{o}_ring", axis, f, c, z1 + 4.1, 0.75, 0.9, 0.16 * o, CLOCK, seg=16)
        for h, (x0, x1, y0, y1) in enumerate(((-0.05, 0.05, 0.0, 0.62), (0.0, 0.42, -0.05, 0.05))):   # hands, at three o'clock
            B.slab(f"clock_{axis}_{o}_hand_{h}", axis, f + 0.08 * o, 0.05 * o, [(c + x0, z1 + 4.1 + y0), (c + x1, z1 + 4.1 + y0), (c + x1, z1 + 4.1 + y1), (c + x0, z1 + 4.1 + y1)], [(0, 1, 2, 3)], CLOCK)
z3 = stage("tower_niche_stage", 1.25, z2, z2 + 2.0, 0.14)
for axis, c, at in (("w", TA, TW), ("a", TW, TA)):
    for o in (-1, 1):
        B.arch_panel(f"niche_{axis}_{o}", axis, at + 1.25 * o + (0.05 if o > 0 else 0.0), c, 0.8, z2 + 0.4, z2 + 1.7, 0.05, CLOCK, round_top=True)
z4 = stage("tower_top_stage", 0.8, z3, z3 + 1.1, 0.1)
B.pyramid("tower_cap", TA, TW, 0.8, z4, z4 + 1.1, WHITE)
B.beam("finial", B.P(TA, TW, z4 + 0.9), B.P(TA, TW, z4 + 3.6), 0.06, CLOCK)

# [S3] the flagpole on the building's axis, at the foot of the stair; the flag's size is an ESTIMATE
px, py, _ = B.P(TA, PW - 8.0, 0.0)
pz = lm.rel_ground(fp, [(px, py)])[0]
B.beam("flagpole", (px, py, pz - 0.5), (px, py, pz + 16.0), 0.07, WHITE)
B.box("flagpole_foot", TA - 0.6, TA + 0.6, PW - 8.6, PW - 7.4, pz - 1.0, pz + 0.7, WHITE)
lm.flag(coll, "flag", px, py, pz + 15.8, 45.0, 2.7)

n = 0
for a, w in ((-30.0, -27.0), (-50.0, -27.0), (25.0, -18.0), (50.0, -27.0), (-10.0, 26.0), (25.0, 27.0), (-60.0, 14.0), (65.0, 0.0)):
    x, y, _ = B.P(a + rng.uniform(-2, 2), w + rng.uniform(-2, 2), 0.0)
    z = lm.rel_ground(fp, [(x, y)], low=True)[0] - 0.3
    lm.place(coll, f"tree_{n}", PINES[n], x, y, z, rng.uniform(0, 360), rng.uniform(0.85, 1.15))
    zl = min(zl, z)
    n += 1

lm.finish_all(coll, 0.12)
hx, hy, _ = B.P(TA, PW - 10.0, 0.0)
lm.human_reference(coll, hx, hy)
print("FLOOR", round(z0, 2), "EAVE", round(EAVE, 2), "terrain span", round(z_hi - z_lo, 2))
lm.detail(coll, fp, roofs=[ROOF], blocks=[STEP])   # shared sub-detail pass (lm_common.detail)
lm.report(SLUG, coll, -zl)
lm.context_instance(SLUG, fp)
bpy.ops.wm.save_mainfile()
