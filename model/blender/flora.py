"""The landscape's archetypes (owner 2026-10-07: "Baguio City must be filled with different kinds of trees, not just pine
trees"): the trees and the shrub (trees.py), and here, modelled low-poly in Blender, a pedestrian (owner 2026-10-08: "add
people") and a rock. Each is one mesh at a reference height; an instance scales it to its species' height and tints it
(model/flora.json): vertex colour alpha 255 marks the tinted parts, alpha 0 the parts that keep their own colour.
Output: model/data/flora/archetypes.npz (per archetype: positions in metres, x east, y north, z up; RGBA colours; triangles;
the trees also normals, places in the leaf picture and card corners).
Run: /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python model/blender/flora.py"""
import json
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from trees import trees  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
FLORA = json.loads((ROOT / "model" / "flora.json").read_text())
OUT = ROOT / "model" / "data" / "flora" / "archetypes.npz"
SKIN, HAIR, JEANS = (172, 124, 92), (30, 26, 24), (54, 62, 84)    # a pedestrian's fixed parts (ESTIMATEs)


def part(make, rgb, alpha, shade=1.0):
    """One coloured part: `make(bm)` adds geometry to a fresh bmesh; returns (triangles [n, 3, 3], rgba)."""
    bm = bmesh.new()
    make(bm)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    tris = np.array([[tuple(v.co) for v in f.verts] for f in bm.faces], np.float32)
    bm.free()
    c = tuple(round(min(255, k * shade)) for k in rgb)
    return tris, (*c, alpha)


def jitter(bm, rng, amount, keep_z=False):
    for v in bm.verts:
        d = rng.uniform(-amount, amount, 3)
        v.co += Vector((d[0], d[1], 0.0 if keep_z else d[2]))


def block(x0, x1, y0, y1, z0, z1):
    """A box, x across the body, y forward."""
    def make(bm):
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.transform(bm, matrix=Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
                            @ Matrix.Diagonal((x1 - x0, y1 - y0, z1 - z0, 1)), verts=bm.verts)
    return make


def ico(c, r, squash=1.0, sub=1, rng=None, jit=0.0):
    def make(bm):
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
        if rng is not None and jit:
            jitter(bm, rng, jit)
        bmesh.ops.transform(bm, matrix=Matrix.Translation(c) @ Matrix.Diagonal((1, 1, squash, 1)), verts=bm.verts)
    return make


def archetypes():
    rng = np.random.default_rng(1909)
    W = (255, 255, 255)
    out = {}
    # Person [flora.json S5]: legs in jeans, a jacket and its sleeves (tinted), a head with its top faces in hair; 1.63 m,
    # 80 triangles
    head, _ = part(ico((0, 0.01, 1.525), 0.11, 1.1, 0), SKIN, 0)
    nz = np.cross(head[:, 1] - head[:, 0], head[:, 2] - head[:, 0])
    hair = (nz[:, 2] / np.linalg.norm(nz, axis=1) > 0.2) | (nz[:, 1] / np.linalg.norm(nz, axis=1) < -0.5)   # crown and back
    out["person"] = [part(block(-0.16, -0.03, -0.07, 0.07, 0.0, 0.84), JEANS, 0), part(block(0.03, 0.16, -0.07, 0.07, 0.0, 0.84), JEANS, 0),
                     part(block(-0.2, 0.2, -0.11, 0.11, 0.8, 1.4), W, 255, 0.95),
                     part(block(-0.28, -0.2, -0.07, 0.07, 0.84, 1.37), W, 255, 0.82), part(block(0.2, 0.28, -0.07, 0.07, 0.84, 1.37), W, 255, 0.82),
                     (head[~hair], (*SKIN, 0)), (head[hair], (*HAIR, 0))]
    # Rock: a jittered, flattened boulder sunk a third into the ground
    out["rock"] = [part(ico((0, 0, 0.25), 0.9, 0.62, 1, rng, 0.22), W, 255, 1.0)]
    return out


def flatten(parts):
    """Triangles -> indexed (position, colour) vertices, shared within a part."""
    pos, col, idx = [], [], []
    for tris, rgba in parts:
        if len(tris) == 0:
            continue
        flat = tris.reshape(-1, 3)
        keys, inv = np.unique(np.round(flat, 4), axis=0, return_inverse=True)
        idx.append(inv.reshape(-1, 3) + sum(len(p) for p in pos))
        pos.append(keys.astype(np.float32))
        col.append(np.tile(np.array(rgba, np.uint8), (len(keys), 1)))
    return np.vstack(pos), np.vstack(col), np.vstack(idx).astype(np.uint32)


def main():
    solid = {k: dict(zip(("pos", "col", "idx"), flatten(v))) for k, v in archetypes().items()}
    grown = {f"{k}{level}": a for k, levels in trees().items() for level, a in levels.items()}
    everything = {**grown, **solid}
    assert set(FLORA["archetypes"]) <= set(everything), "flora.json names an archetype nothing builds"
    OUT.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(OUT, **{f"{k}_{a}": v for k, m in everything.items() for a, v in m.items()})
    for k, m in everything.items():
        print(f"FLORA {k}: {len(m['idx'])} triangles, {len(m['pos'])} vertices, height {m['pos'][:, 2].max():.1f} m")


if __name__ == "__main__":
    main()
