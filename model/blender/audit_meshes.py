"""Mesh audit: what is untidy in the landmark models, per landmark and in all.
Run: Blender -b model/data/blend/baguio.blend --python model/blender/audit_meshes.py -- [slug ...] [--strict]
Prints one row per LM_ collection and a total, and writes model/out/mesh-audit.json (the landmarks named, or all).
--strict exits 1 when anything is loose, zero-area or non-manifold, or a texture is too soft or too fine for its class
(SHARP below; masterplan Phase 2).

Per mesh, a mesh counted once for each object that uses it:
  tri, quad, ngon  faces by corner count
  loose            vertices with no face
  zero_area        faces under 1e-6 m2
  nonmanifold      edges with more than 2 faces
  flipped          edges with 2 faces wound opposite ways
  doubles          vertices within 1 mm of another of the same mesh
  px_per_m         per image: 5th, 50th and 95th percentile of sqrt(UV area x image pixels / face area), faces over 0.05 m2"""
import json
import math
import re
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
COUNTS = ("objects", "verts", "faces", "tri", "quad", "ngon", "loose", "zero_area", "nonmanifold", "flipped", "doubles")
STRICT = ("loose", "zero_area", "nonmanifold")
MIN_AREA, MIN_UV_FACE = 1e-6, 0.05
# Median pixels per metre by image name, first match. The closest view shows about 28 px a metre at zoom 20 and 56 at 21;
# beyond 128 is wasted. colormap: a palette of single colours. roof_logo: painted across a whole 43 m roof.
SHARP = (("colormap|roof_logo", 0, math.inf), ("sign", 24, math.inf), ("field|grass|parking|beds|flowers|rock", 24, 128), ("", 60, 160))


def image_of(mat):
    """The image a material's base colour reads, if any."""
    if not mat or not mat.use_nodes:
        return None
    return next((n.image for n in mat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image), None)


def uv_area(face, uv):
    """The face's area in UV space (a fan of triangles)."""
    p = [l[uv].uv for l in face.loops]
    return abs(sum((p[i] - p[0]).cross(p[i + 1] - p[0]) for i in range(1, len(p) - 1))) / 2


def audit_object(ob, density):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.transform(ob.matrix_world)
    row = dict.fromkeys(COUNTS, 0)
    row.update(objects=1, verts=len(bm.verts), faces=len(bm.faces))
    uv = bm.loops.layers.uv.active
    images = [image_of(s.material) for s in ob.material_slots]
    for f in bm.faces:
        n = len(f.verts)
        row["tri" if n == 3 else "quad" if n == 4 else "ngon"] += 1
        area = f.calc_area()
        row["zero_area"] += area < MIN_AREA
        im = images[f.material_index] if f.material_index < len(images) else None
        if uv and im and area > MIN_UV_FACE:
            density.setdefault(im.name, []).append(math.sqrt(uv_area(f, uv) * im.size[0] * im.size[1] / area))
    row["loose"] = sum(not v.link_faces for v in bm.verts)
    for e in bm.edges:
        k = len(e.link_faces)
        row["nonmanifold"] += k > 2
        row["flipped"] += k == 2 and not e.is_contiguous
    row["doubles"] = len(bmesh.ops.find_doubles(bm, verts=bm.verts[:], dist=0.001)["targetmap"])
    bm.free()
    return row


def audit_collection(coll):
    row, density = dict.fromkeys(COUNTS, 0), {}
    for ob in coll.all_objects:
        if ob.type == "MESH":
            for k, v in audit_object(ob, density).items():
                row[k] += v
    row["px_per_m"] = {k: [round(float(q)) for q in np.percentile(v, (5, 50, 95))] for k, v in sorted(density.items())}
    return row


def main(argv):
    slugs = [a for a in argv if not a.startswith("--")]
    colls = [c for c in bpy.data.collections if c.name.startswith("LM_") and (not slugs or c.name[3:] in slugs)]
    missing = set(slugs) - {c.name[3:] for c in colls}
    assert not missing, f"no such landmark: {', '.join(sorted(missing))}"
    rows = {c.name[3:]: audit_collection(c) for c in sorted(colls, key=lambda c: c.name)}
    total = {k: sum(r[k] for r in rows.values()) for k in COUNTS}
    print("AUDIT " + f"{'landmark':34}" + " ".join(f"{k:>11}" for k in COUNTS))
    for name, r in [*rows.items(), ("TOTAL", total)]:
        print("AUDIT " + f"{name:34}" + " ".join(f"{r[k]:>11,}" for k in COUNTS))
    out = ROOT / "model" / "out" / "mesh-audit.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    if not slugs:
        out.write_text(json.dumps({"total": total, "landmarks": rows}, indent=1, sort_keys=True) + "\n")
    bad = {k: total[k] for k in STRICT if total[k]}
    for name, r in rows.items():
        for im, (_, mid, _) in r["px_per_m"].items():
            _, lo, hi = next(c for c in SHARP if re.search(c[0], im))
            if not lo <= mid <= hi:
                bad[f"{name} {im} px/m, wanted {lo} to {hi}"] = mid
    if bad:
        print("AUDIT not clean:", bad)
    return 1 if bad and "--strict" in argv else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []))
