"""The Baguio parts kit: small building parts, each modelled once and drawn as copies across the city, like the trees
(masterplan request 3). Illustrative: which house gets which part is build_kit.py's rule, never a survey.
Every part: x along the wall, y out from it, z up, its lowest corner at 0,0,0; sizes in steps of 0.1 m (bay 3.4 m,
storey 3.2 m); closed solids. Vertex alpha 255 marks what the copy's own colour tints, 0 what keeps its colour.
Output: model/data/kit/parts.npz and the review render model/data/renders/kit.png.
Run: /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python model/blender/kit.py"""
import math
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from flora import ROOT, block, flatten, part

OUT = ROOT / "model" / "data" / "kit" / "parts.npz"
CAPS = {"door": 20, "balcony": 90, "parapet_cap": 12, "awning": 24, "gutter": 16, "ridge_cap": 8, "water_tank": 110,
        "utility_pole": 90}                                                          # triangles, at most
WHITE, STEEL, DARK, WOOD, CONCRETE = (255, 255, 255), (150, 152, 156), (52, 54, 58), (104, 82, 62), (176, 174, 166)


def prism(profile, x0, x1):
    """A closed bar along x with this (y, z) outline, counter-clockwise seen from +x."""
    def make(bm):
        a, b = ([bm.verts.new((x, y, z)) for y, z in profile] for x in (x0, x1))
        bm.faces.new(b)
        bm.faces.new(a[::-1])
        for i in range(len(profile)):
            j = (i + 1) % len(profile)
            bm.faces.new((a[i], a[j], b[j], b[i]))
    return make


def drum(c, r, z0, z1, n=8, tip=0.0):
    """A closed upright cylinder, with a cone of height `tip` on top."""
    def make(bm):
        ring = lambda z: [bm.verts.new((c[0] + r * math.cos(2 * math.pi * i / n), c[1] + r * math.sin(2 * math.pi * i / n), z)) for i in range(n)]
        lo, hi = ring(z0), ring(z1)
        bm.faces.new(lo[::-1])
        for i in range(n):
            bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
        if tip:
            top = bm.verts.new((*c, z1 + tip))
            for i in range(n):
                bm.faces.new((hi[i], hi[(i + 1) % n], top))
        else:
            bm.faces.new(hi)
    return make


def parts():
    p = {
        "door": [part(block(0, 1.0, 0, 0.1, 0, 2.2), WOOD, 0)],
        "balcony": [part(block(0, 3.4, 0, 1.0, 0, 0.2), CONCRETE, 0),                     # the slab, then its parapet
                    part(block(0, 3.4, 0.9, 1.0, 0.2, 1.0), WHITE, 255),
                    part(block(0, 0.1, 0, 0.9, 0.2, 1.0), WHITE, 255, 0.92), part(block(3.3, 3.4, 0, 0.9, 0.2, 1.0), WHITE, 255, 0.92),
                    part(block(0, 3.4, 0.9, 1.0, 1.0, 1.1), DARK, 0)],
        "parapet_cap": [part(block(0, 3.4, 0, 0.3, 0, 0.2), WHITE, 255)],
        "awning": [part(prism([(0, 0.4), (1.2, 0), (1.2, 0.1), (0, 0.5)], 0, 3.4), WHITE, 255)],
        "gutter": [part(prism([(0, 0), (0.2, 0), (0.2, 0.2), (0, 0.2)], 0, 3.4), STEEL, 0)],
        "ridge_cap": [part(prism([(0, 0), (0.4, 0), (0.2, 0.2)], 0, 3.4), WHITE, 255)],
        "water_tank": [part(block(0, 1.4, 0, 1.4, 0.8, 0.9), STEEL, 0)]
        + [part(block(x, x + 0.1, y, y + 0.1, 0, 0.8), STEEL, 0) for x in (0, 1.3) for y in (0, 1.3)]
        + [part(drum((0.7, 0.7), 0.6, 0.9, 2.0, 8, 0.2), WHITE, 255)],
        "utility_pole": [part(drum((1.0, 0.15), 0.15, 0, 9.0, 6), CONCRETE, 0), part(block(0, 2.0, 0.1, 0.2, 8.2, 8.4), DARK, 0),
                         part(block(0.7, 1.3, 0, 0.3, 6.6, 7.4), STEEL, 0)],
    }
    return {k: flatten(v) for k, v in p.items()}


def sheet(made):
    """All the parts in a row, for the review render."""
    scene = bpy.context.scene
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    lin = lambda c: (c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    x = 0.0
    for name, (pos, col, idx) in made.items():
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in pos], [], [tuple(t) for t in idx])
        attr = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for i, c in enumerate(col):
            tint = (0.45, 0.62, 0.78) if c[3] else (1, 1, 1)
            attr.data[i].color = (*(lin(v / 255 * t) for v, t in zip(c[:3], tint)), 1)
        ob = bpy.data.objects.new(name, me)
        ob.location, ob.rotation_euler = (x + pos[:, 0].max(), 0, 0), (0, 0, math.pi)          # its outer side to the camera
        scene.collection.objects.link(ob)
        x += pos[:, 0].max() + 1.2
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type, cam.data.ortho_scale = "ORTHO", x + 2
    cam.location, cam.rotation_euler = (x / 2 - 0.6, -60, 32), (math.radians(65), 0, 0)
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.engine = "BLENDER_WORKBENCH"
    sh = scene.display.shading
    sh.light, sh.color_type, sh.show_shadows, sh.show_cavity = "STUDIO", "VERTEX", True, True
    scene.render.resolution_x, scene.render.resolution_y = 1800, 760
    scene.render.filepath = str(ROOT / "model" / "data" / "renders" / "kit.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    made = parts()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(OUT, **{f"{k}_{a}": v for k, (p, c, i) in made.items() for a, v in (("pos", p), ("col", c), ("idx", i))})
    for k, (p, c, i) in made.items():
        print(f"KIT {k}: {len(i)} triangles, {len(p)} vertices")
    sheet(made)
