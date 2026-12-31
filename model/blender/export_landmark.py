"""Landmark procedure step D: export LM_<slug> to model/data/out/<slug>.raw.glb.
Run: /Applications/Blender.app/Contents/MacOS/Blender -b model/data/blend/baguio.blend --python model/blender/export_landmark.py -- <slug>"""
import hashlib
import json
import os
import struct
import sys
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from mesh_clean import GROUND  # noqa: E402


def export_landmark_glb(collection_name, out_path, normals=False, image_format="WEBP", image_quality=80):
    """Verified on Blender 4.5.2 (research §1d). normals: only for a hero, whose edges are rounded (lm_common.finish).
    The rest are faceted solids, which the app shades flat without them, a third smaller (session-road, 2026-10-02)."""
    scene_colls = {c.name for c in bpy.context.scene.collection.children_recursive}
    assert collection_name in scene_colls, f"collection {collection_name!r} is not linked into the scene"
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    result = bpy.ops.export_scene.gltf(
        filepath=out_path, check_existing=False, will_save_settings=False,
        export_format="GLB", collection=collection_name,
        use_visible=True, use_renderable=True, use_selection=False,
        export_yup=True, export_apply=True, export_gn_mesh=False,
        export_cameras=False, export_lights=False, export_animations=False, export_skins=False, export_morph=False,
        export_materials="EXPORT", export_image_format=image_format, export_image_quality=image_quality,
        export_texcoords=True, export_normals=normals, export_tangents=False,
        export_vertex_color="MATERIAL", export_attributes=False, export_extras=False,
        export_draco_mesh_compression_enable=False, export_use_gltfpack=False,
    )
    assert result == {"FINISHED"}, result
    data = open(out_path, "rb").read()
    jlen = struct.unpack_from("<I", data, 12)[0]
    j = json.loads(data[20:20 + jlen])
    tris = 0
    for m in j.get("meshes", []):
        for p in m["primitives"]:
            n = j["accessors"][p["indices"]]["count"] if "indices" in p else j["accessors"][p["attributes"]["POSITION"]]["count"]
            tris += n // 3
    assert j.get("nodes"), f"empty GLB for {collection_name!r}: no visible objects?"
    if normals:                                        # only rounded parts use them; gltfpack drops what is left unused
        plain = {i for i, m in enumerate(j["materials"]) if GROUND.match(m["name"]) or m["name"] == "MAT_flora" or m["name"].endswith("_water")}
        for m in j["meshes"]:
            for p in m["primitives"]:
                if p.get("material") in plain:
                    p["attributes"].pop("NORMAL", None)
        text = json.dumps(j, separators=(",", ":")).encode()
        text += b" " * (-len(text) % 4)
        data = struct.pack("<4sII", b"glTF", 2, 20 + len(text) + len(data) - 20 - jlen) + struct.pack("<I4s", len(text), b"JSON") + text + data[20 + jlen:]
        Path(out_path).write_bytes(data)
    return {"bytes": len(data), "triangles": tris, "nodes": len(j["nodes"]), "sha256": hashlib.sha256(data).hexdigest()}


def main(slug):
    hero = json.loads((ROOT / "model" / "landmarks.json").read_text())[slug].get("hero", False)
    # Keep only this landmark in memory (the .blend is not saved): for each object, the exporter's Object.users_collection
    # scans every object of every collection, which took minutes; this takes under a second.
    own = set(bpy.data.collections[f"LM_{slug}"].all_objects)
    bpy.data.batch_remove([o for o in bpy.data.objects if o not in own])
    print("EXPORT", json.dumps(export_landmark_glb(f"LM_{slug}", str(ROOT / "model" / "data" / "out" / f"{slug}.raw.glb"), hero)))


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1])
