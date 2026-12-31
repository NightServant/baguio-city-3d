"""the-mansion: the Mansion House (1908), the President's summer residence: the white H plan with
one-storey flat-roofed wings, the arcade of nine round arches between them with its balustrade, the low upper floor
under a green gable roof, the front lawn with its lettering, flower beds and flagpole; and the wrought-iron main gate on its
stone-and-brick piers, 180 m up the axis toward Wright Park. Pines round the lawn (ready-made CC0 Kenney).
Dimensions: model/landmarks/the-mansion.md ([S2] OSM outline and gate markers; heights are ESTIMATEs).
Run: /Applications/Blender.app/Contents/MacOS/Blender -b model/data/blend/baguio.blend --python model/blender/landmarks/the_mansion.py"""
import math
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import lm_common as lm  # noqa: E402

SLUG = "the-mansion"
coll, fp = lm.begin(SLUG)
srgb = lm.srgb
rng = np.random.default_rng(1908)             # seeded; built 1908 [S1]

WALL = lm.textured("MAT_mansion_wall", lm.pattern_image("TEX_mansion_wall", lm.wall_blocks((0.95, 0.95, 0.93))), srgb(240, 240, 236), 0.8)
ROOF = lm.material("MAT_mansion_roof", srgb(70, 150, 112), 0.6)          # [S3] green roof
DARK = lm.material("MAT_mansion_dark", srgb(44, 48, 52), 0.5)            # windows and the arcade's shade
TRIM = lm.material("MAT_mansion_trim", srgb(210, 208, 200), 0.8)
LAWN = lm.material("MAT_mansion_lawn", srgb(104, 146, 66), 0.95)
FLOWER = lm.material("MAT_mansion_flower", srgb(164, 58, 48), 0.95)      # [S3] red flower beds
PIER = lm.material("MAT_mansion_pier", srgb(132, 70, 58), 0.9)           # [S3] the gate's brick-and-stone piers
SHADE = lm.material("MAT_mansion_shade", srgb(150, 152, 150), 0.8)
FLAT = lm.material("MAT_mansion_flat", srgb(150, 150, 144), 0.95)        # the wings' flat roofs (ESTIMATE)
HEDGE = lm.material("MAT_mansion_hedge", srgb(62, 104, 46), 0.95)
IRON = lm.material("MAT_mansion_iron", srgb(26, 28, 30), 0.5)            # [S3] black wrought iron
PINES = lm.FloraMix("forest")   # mixed species (owner 2026-10-07: "not just pine trees"), model/flora.json
# [S2] the outline's sides run at 49 / 139 deg: a runs north-east along the facade, w south-east (to the back)
H = lm.Shapes(coll, 49.0, {WALL.name: 2.0}, pitch_deg=24.0)
lowest = 0.0


def top(pts_aw):
    return max(lm.rel_ground(fp, [H.P(a, w, 0)[:2] for a, w in pts_aw]))


def low(pts_aw):
    return min(lm.rel_ground(fp, [H.P(a, w, 0)[:2] for a, w in pts_aw], low=True))


# [S2] the H in its own frame (metres): two wings and the central block between them; the front (north-west,
# toward Wright Park and the gate) is at w = -12.4 for the centre, -17.1 for the wings
WINGS = [(-22.4, -13.9, -17.1, 20.0), (13.5, 22.2, -16.9, 20.1)]
CENTRE = (-13.9, 13.5, -12.4, 9.0)
parts = WINGS + [CENTRE]
corners = [(a, w) for a0, a1, w0, w1 in parts for a in (a0, a1) for w in (w0, w1)]
z0 = top(corners) + 0.4                       # one floor level for the house, clear of the ground (ESTIMATE)
zl = low(corners) - 1.0
lowest = min(lowest, zl)
# [S3] the wings have one storey, under a cornice and a parapet; the centre an arcade of nine round arches with a
# balustrade on top, and behind it a low upper floor under a green gable roof. Heights are ESTIMATEs from S3.
WTOP = z0 + 4.4                               # the wings' and the arcade's cornice line


def cornice(name, box, z):
    a0, a1, w0, w1 = box
    H.sweep(name, [(a0, w0), (a1, w0), (a1, w1), (a0, w1)], [(-0.1, z - 0.45), (0.12, z - 0.45), (0.38, z - 0.12), (0.38, z + 0.05), (-0.1, z + 0.05)], TRIM)


for i, (a0, a1, w0, w1) in enumerate(WINGS):
    H.box(f"wing_{i}", a0, a1, w0, w1, zl, WTOP, WALL)
    H.box(f"wing_{i}_plinth", a0 - 0.12, a1 + 0.12, w0 - 0.12, w1 + 0.12, zl, z0 + 0.1, TRIM)
    cornice(f"wing_{i}_cornice", (a0, a1, w0, w1), WTOP)
    H.sweep(f"wing_{i}_parapet", [(a0, w0), (a1, w0), (a1, w1), (a0, w1)], [(-0.3, WTOP), (0.0, WTOP), (0.0, WTOP + 0.8), (0.1, WTOP + 0.8), (0.1, WTOP + 0.95), (-0.4, WTOP + 0.95), (-0.4, WTOP + 0.8), (-0.3, WTOP + 0.8)], TRIM)
    H.box(f"wing_{i}_roof", a0 + 0.3, a1 - 0.3, w0 + 0.3, w1 - 0.3, WTOP - 0.1, WTOP + 0.12, FLAT)
    for ua in (a0 + 0.2, a1 - 0.2):            # [S3] urns on the parapet corners at the front
        H.cone(f"wing_{i}_urn_{ua:.0f}", ua, w0 + 0.2, 0.32, WTOP + 1.75, WTOP + 0.95, TRIM, seg=8)
    mid = (a0 + a1) / 2
    for k, ua in enumerate((mid - 0.85, mid + 0.85)):                    # a pair of tall windows on the front, one more at the back
        H.window(f"wing_{i}_front_{k}", "w", w0, -1, ua, 1.2, z0 + 0.9, z0 + 3.1, DARK, TRIM)
        H.window(f"wing_{i}_back_{k}", "w", w1, 1, ua, 1.2, z0 + 0.9, z0 + 3.1, DARK, TRIM)
    side, o = (a0, -1) if i == 0 else (a1, 1)   # windows along the wing's outer face
    for k, uw in enumerate(np.linspace(w0 + 3.0, w1 - 3.0, 8)):
        H.window(f"wing_{i}_side_{k}", "a", side, o, uw, 1.2, z0 + 0.9, z0 + 3.1, DARK, TRIM, lights=(1, 2))
a0, a1, w0, w1 = CENTRE
IN = w0 + 3.4                                  # the loggia's depth behind the arches (ESTIMATE)
EAVE = z0 + 7.3
H.box("centre", a0, a1, IN, w1, zl, EAVE, WALL)
H.box("loggia_wall", a0, a1, IN - 0.1, IN, z0, WTOP - 0.3, SHADE)     # in the arcade's shade, which the app can't draw
H.box("terrace", a0, a1, w0 - 2.4, IN, zl, z0, TRIM)                  # the floor of the loggia, and steps down to the drive
risers = math.ceil((z0 - top([(-3.0, w0 - 5.0), (3.0, w0 - 5.0)])) / 0.2)
for k in range(risers):
    H.box(f"terrace_step_{k}", -5.0, 4.6, w0 - 2.4 - 0.3 * (k + 1), w0 - 2.4 - 0.3 * k, zl, z0 - 0.2 * (k + 1), TRIM)
H.arcade("arcade", "w", w0, a0, a1, 9, 2.15, z0, z0 + 3.3, WTOP, 0.5, WALL, seg=6)
bay = (a1 - a0) / 9
for k in range(9):                             # a moulding round each arch, dark doors behind
    c = a0 + bay * (k + 0.5)
    arc = [(math.cos(math.pi * i / 6), math.sin(math.pi * i / 6)) for i in range(7)]
    pts = [(c + r * x, z0 + 3.3 - 1.075 + r * z) for r in (1.075, 1.27) for x, z in arc]
    H.slab(f"arch_{k}", "w", w0, -0.1, pts, [(i, i + 1, i + 8, i + 7) for i in range(6)], TRIM)
    H.slab(f"loggia_door_{k}", "w", IN - 0.1, -0.05, [(c - 0.7, z0), (c + 0.7, z0), (c + 0.7, z0 + 2.6), (c - 0.7, z0 + 2.6)], [(0, 1, 2, 3)], DARK)
H.box("loggia_roof", a0, a1, w0, IN, WTOP - 0.3, WTOP + 0.05, TRIM)
H.box("arcade_cornice", a0, a1, w0 - 0.35, w0, WTOP - 0.15, WTOP + 0.05, TRIM)
H.box("balustrade_foot", a0, a1, w0 - 0.05, w0 + 0.25, WTOP + 0.05, WTOP + 0.2, TRIM)
H.box("balustrade_rail", a0, a1, w0 - 0.1, w0 + 0.3, WTOP + 0.85, WTOP + 1.0, TRIM)
for k in range(10):
    H.box(f"balustrade_post_{k}", max(a0, a0 + bay * k - 0.22), min(a1, a0 + bay * k + 0.22), w0 - 0.08, w0 + 0.28, WTOP + 0.05, WTOP + 1.0, TRIM)
    for d in range(1, 5) if k < 9 else ():
        c = a0 + bay * (k + d / 5)
        H.box(f"baluster_{k}_{d}", c - 0.07, c + 0.07, w0 + 0.03, w0 + 0.17, WTOP + 0.2, WTOP + 0.85, TRIM)
for k, ua in enumerate(np.linspace(a0 + 2.4, a1 - 2.4, 7)):   # [S3] small wide windows on the upper floor, front and back
    H.window(f"upper_front_{k}", "w", IN, -1, ua, 1.7, z0 + 5.75, z0 + 6.6, DARK, TRIM, bar=0.1, out=0.12, lights=(3, 1))
    H.window(f"upper_back_{k}", "w", w1, 1, ua, 1.7, z0 + 5.75, z0 + 6.6, DARK, TRIM, bar=0.1, out=0.12, lights=(1, 1))
    H.window(f"lower_back_{k}", "w", w1, 1, ua, 1.2, z0 + 0.9, z0 + 3.1, DARK, TRIM, lights=(1, 2))
_, zr = H.gable_along_a("centre_roof", a0 + 0.35, a1 - 0.35, IN - 0.7, w1 + 0.7, EAVE, ROOF)
for i, (g0, g1) in enumerate(((a0, a0 + 0.4), (a1 - 0.4, a1))):   # [S3] white gable ends that stand above the roof
    H.slab(f"gable_{i}", "a", g0, 0.4, [(IN - 0.8, EAVE - 0.3), (w1 + 0.8, EAVE - 0.3), (w1 + 0.8, EAVE + 0.45), ((IN + w1) / 2, zr + 0.45), (IN - 0.8, EAVE + 0.45)], [(0, 1, 2, 3, 4)], WALL)

# Front lawn, flower beds and flagpole [S3]; the lawn lies on the ground, from between the wings to beyond the drive
lawn = [H.P(a, w, 0.0)[:2] for a, w in ((-24.0, -48.0), (24.0, -48.0), (24.0, -18.0), (-24.0, -18.0))]
lowest = min(lowest, lm.drape(lm.Shapes(coll, 0.0), fp, "lawn", lawn[::-1], LAWN, step=6.0, lift=0.1))
for side in (-1, 1):                           # [S3] red flower beds with a hedge behind, either side of the steps
    for k in range(3):                         # each lies on its own ground
        c0, c1 = sorted((side * (6.5 + 4.7 * k), side * (11.1 + 4.7 * k)))
        zt = top([(c0, -22.0), (c1, -22.0), (c1, -19.0), (c0, -19.0)])
        H.box(f"hedge_{side}_{k}", c0, c1, -22.3, -19.0, zt - 1.0, zt + 0.35, HEDGE)
        H.box(f"bed_{side}_{k}", c0 + 0.4, c1 - 0.4, -21.8, -19.5, zt, zt + 0.55, FLOWER)
zt = top([(-9.0, -40.0), (9.0, -40.0)])
H.letters("lettering", "THE MANSION", (0.0, -40.0, zt + 0.15), (-1, 0, 0), (0, 0.35, 0.94), 1.7, 0.2, TRIM)   # [S3] white letters on the lawn
zf = top([(0.0, -30.0)])
fx, fy, _ = H.P(0.0, -30.0, 0.0)
H.beam("flagpole", (fx, fy, zf - 0.5), (fx, fy, zf + 14.0), 0.07, TRIM)
lm.flag(coll, "flag", fx, fy, zf + 13.8, 49.0, 2.4)

# --- The main gate [S2] OSM "Mansion House" nodes at the compound's entrance, about 180 m up the axis toward
# Wright Park; [S3] two brick-and-stone piers with white cornices and urns, the wrought-iron arch and leaves
GA, GW = -3.7, -183.4                           # [S2] the gate's (a, w), from OSM node/7692329151 and its neighbours (+-5 m)
zg = top([(GA - 5.0, GW), (GA + 5.0, GW)]) + 0.1
zgl = low([(GA - 5.0, GW), (GA + 5.0, GW)]) - 1.0
lowest = min(lowest, zgl)
for side in (-1, 1):
    pc = GA + side * 3.4
    H.box(f"gate_pier_{side}", pc - 0.75, pc + 0.75, GW - 0.75, GW + 0.75, zgl, zg + 5.2, PIER)
    H.box(f"gate_pier_cap_{side}", pc - 0.95, pc + 0.95, GW - 0.95, GW + 0.95, zg + 5.2, zg + 5.8, TRIM)
    H.box(f"gate_pier_neck_{side}", pc - 0.85, pc + 0.85, GW - 0.85, GW + 0.85, zg + 4.95, zg + 5.2, TRIM)
    H.box(f"gate_urn_foot_{side}", pc - 0.2, pc + 0.2, GW - 0.2, GW + 0.2, zg + 5.8, zg + 6.15, TRIM)
    H.hexa(f"gate_urn_{side}", [(pc + a * 0.18, GW + w * 0.18, zg + 6.1) for a, w in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
           [(pc + a * 0.48, GW + w * 0.48, zg + 6.95) for a, w in ((-1, -1), (1, -1), (1, 1), (-1, 1))], TRIM)
    H.box(f"gate_side_pier_{side}", GA + side * 7.4 - 0.5, GA + side * 7.4 + 0.5, GW - 0.5, GW + 0.5, zgl, zg + 3.6, PIER)
    H.box(f"gate_side_cap_{side}", GA + side * 7.4 - 0.65, GA + side * 7.4 + 0.65, GW - 0.65, GW + 0.65, zg + 3.6, zg + 4.0, TRIM)
for k in range(10):                             # the iron arch over the opening
    t0, t1 = math.pi * k / 10, math.pi * (k + 1) / 10
    H.beam(f"gate_arch_{k}", H.P(GA + 2.65 * math.cos(t0), GW, zg + 5.0 + 2.0 * math.sin(t0)), H.P(GA + 2.65 * math.cos(t1), GW, zg + 5.0 + 2.0 * math.sin(t1)), 0.07, IRON)
crest = [(-1.9, 6.35), (-1.15, 7.2), (-0.45, 7.5), (0.0, 8.5), (0.45, 7.5), (1.15, 7.2), (1.9, 6.35)]   # [S3] its crest, rising to a point
for k, ((x0, h0), (x1, h1)) in enumerate(zip(crest, crest[1:])):
    H.beam(f"gate_crest_{k}", H.P(GA + x0, GW, zg + h0), H.P(GA + x1, GW, zg + h1), 0.05, IRON)
for k, (x, h) in enumerate(crest[1:-1]):
    H.beam(f"gate_crest_bar_{k}", H.P(GA + x, GW, zg + 5.0 + 2.0 * math.sqrt(1 - (x / 2.65) ** 2)), H.P(GA + x, GW, zg + h), 0.035, IRON)
for k, ua in enumerate(GA + np.linspace(-2.5, 2.5, 13)):   # gate leaves: vertical bars, and the side screens
    H.beam(f"gate_bar_{k}", H.P(ua, GW, zg), H.P(ua, GW, zg + 4.6), 0.03, IRON)
for zz in (zg + 0.3, zg + 2.4, zg + 4.6):
    H.beam(f"gate_rail_{zz - zg:.1f}", H.P(GA - 2.6, GW, zz), H.P(GA + 2.6, GW, zz), 0.04, IRON)
    for side in (-1, 1):
        H.beam(f"gate_screen_{side}_{zz - zg:.1f}", H.P(GA + side * 4.2, GW, min(zz, zg + 3.4)), H.P(GA + side * 6.9, GW, min(zz, zg + 3.4)), 0.04, IRON)

n = 0
for wa, aa in ((-40.0, -34.0), (-40.0, 34.0), (-60.0, -30.0), (-60.0, 30.0), (-90.0, -26.0), (-90.0, 26.0), (-120.0, -24.0),
               (-120.0, 24.0), (-150.0, -22.0), (-150.0, 22.0), (10.0, -36.0), (12.0, 36.0), (30.0, 0.0)):
    x, y, _ = H.P(aa + rng.uniform(-3, 3), wa + rng.uniform(-3, 3), 0.0)
    z = lm.rel_ground(fp, [(x, y)], low=True)[0] - 0.3
    lowest = min(lowest, z)
    lm.place(coll, f"tree_{n:02d}", PINES[n], x, y, z, rng.uniform(0, 360), rng.uniform(0.85, 1.15))
    n += 1

lm.finish_all(coll, 0.12)
hx, hy, _ = H.P(0.0, -17.0, 0.0)
lm.human_reference(coll, hx, hy)
print("FLOOR", round(z0, 2), "GATE", round(zg, 2))
lm.detail(coll, fp, roofs=[ROOF], blocks=[PIER])   # shared sub-detail pass (lm_common.detail)
lm.report(SLUG, coll, -lowest)
lm.context_instance(SLUG, fp)
bpy.ops.wm.save_mainfile()
