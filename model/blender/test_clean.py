"""Tests for mesh_clean.py. Run: Blender -b --factory-startup --python-exit-code 1 --python model/blender/test_clean.py"""
import json
import math
import struct
import sys
import tempfile
from pathlib import Path

import bmesh
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lm_common  # noqa: E402
from export_landmark import export_landmark_glb  # noqa: E402
from mesh_clean import clean, merge_materials  # noqa: E402

CUBE = [(x, y, z) for z in (0, 1) for y in (0, 1) for x in (0, 1)]
SIDES = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]   # outward


def scene(name, faces, mats=("matte",), extra=(), at=(0, 0, 0)):
    """A collection of one object: faces are (corner list, material index), each with its own vertices."""
    coll = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(coll)
    verts, polys = [], []
    for corners, _ in faces:
        polys.append(range(len(verts), len(verts) + len(corners)))
        verts += corners
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(a + b for a, b in zip(v, at)) for v in [*verts, *extra]], [], [tuple(p) for p in polys])
    for m in mats:
        me.materials.append(bpy.data.materials.new(f"{name}_{m}"))
    for p, (_, mi) in zip(me.polygons, faces):
        p.material_index = mi
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return coll, ob


def cube(dx=0.0, dy=0.0, flip=()):
    return [([(CUBE[i][0] + dx, CUBE[i][1] + dy, CUBE[i][2]) for i in (reversed(s) if k in flip else s)], 0) for k, s in enumerate(SIDES)]


def read(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    return bm


def test_loose_faces_become_one_solid_facing_out():
    coll, ob = scene("six", cube(flip=(1,)))
    got = clean(coll)
    bm = read(ob)
    assert (len(bm.verts), len(bm.faces)) == (8, 6), (len(bm.verts), len(bm.faces))
    assert abs(bm.calc_volume(signed=True) - 1) < 1e-6, bm.calc_volume(signed=True)
    assert got["welded"] == 16 and got["turned"] == 1, got


def test_an_inside_out_solid_is_turned():
    coll, ob = scene("inside_out", cube(flip=range(6)))
    assert clean(coll)["turned"] == 6
    bm = read(ob)
    assert bm.calc_volume(signed=True) > 0


def test_rubbish_goes():
    coll, ob = scene("rubbish", [*cube(), ([(5, 0, 0), (6, 0, 0), (7, 0, 0)], 0)], extra=[(9, 9, 9)])
    got = clean(coll)
    assert (got["loose"], got["zero_area"]) == (1, 1), got
    assert len(ob.data.vertices) == 8, len(ob.data.vertices)


def test_two_solids_that_touch_stay_two():
    coll, ob = scene("touching", cube() + cube(1, 1))   # they share one upright edge
    clean(coll)
    bm = read(ob)
    assert max(len(e.link_faces) for e in bm.edges) == 2
    assert len(bm.faces) == 12 and len(bm.verts) <= 20, len(bm.verts)   # the rest of each cube is welded


def test_three_faces_on_one_edge_come_apart():
    """A drawing with a pinched outline gives its skirt walls one shared edge: nothing to see, but not a sound surface."""
    coll, ob = scene("LM_pinch", [])
    ob.data.from_pydata([(0, 0, 0), (0, 0, 1), (1, 0, 1), (1, 0, 0), (0, 1, 1), (0, 1, 0), (-1, -1, 1), (-1, -1, 0)], [],
                        [(0, 1, 2, 3), (0, 1, 4, 5), (0, 1, 6, 7)])
    clean(coll)
    bm = read(ob)
    assert max(len(e.link_faces) for e in bm.edges) == 1 and len(bm.faces) == 3


def test_flat_faces_join_but_not_across_materials_or_colours():
    grid = [([(x, y, 0), (x + 1, y, 0), (x + 1, y + 1, 0), (x, y + 1, 0)], int(x > 1)) for y in range(4) for x in range(4)]
    coll, ob = scene("grid", grid, mats=("a", "b"))
    clean(coll)
    assert sorted(p.material_index for p in ob.data.polygons) == [0, 1]

    coll, ob = scene("tinted", grid, mats=("a", "a2"))
    for p in ob.data.polygons:
        p.material_index = 0
    col = ob.data.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    for p in ob.data.polygons:
        for li in p.loop_indices:
            col.data[li].color = (1, 0, 0, 1) if p.index % 4 > 1 else (0, 0, 1, 1)
    clean(coll)
    assert len(ob.data.polygons) == 2, len(ob.data.polygons)


def test_open_sheets_are_left_facing_as_they_were():
    coll, ob = scene("sheet", [([(0, 0, 0), (0, 1, 0), (1, 1, 0), (1, 0, 0)], 0)])
    assert ob.data.polygons[0].normal.z < 0
    assert clean(coll)["turned"] == 0
    assert ob.data.polygons[0].normal.z < 0


def test_only_materials_of_closed_solids_are_drawn_one_sided():
    faces = [(c, 0) for c, _ in cube()] + [(c, 1) for c, _ in cube(3)] + [([(0, 5, 0), (1, 5, 0), (1, 6, 0), (0, 6, 0)], 1)]
    coll, ob = scene("sided", faces, mats=("solid", "both"))
    clean(coll)
    assert [m.use_backface_culling for m in ob.data.materials] == [True, False]


def test_a_shared_mesh_is_cleaned_once():
    coll, ob = scene("shared", cube())
    coll.objects.link(bpy.data.objects.new("twin", ob.data))
    assert clean(coll)["welded"] == 16


def paint(mat, rgb, roughness=0.9, image=None):
    mat.use_nodes = True
    b = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = roughness
    if image:
        t = mat.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = image
        mat.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
    return mat


def from_vertices(mat):
    mat.use_nodes = True
    nt = mat.node_tree
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    nt.links.new(vc.outputs["Color"], next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"])


def square(x, i):
    return ([(x, 0, 0), (x + 1, 0, 0), (x + 1, 1, 0), (x, 1, 0)], i)


def test_plain_colours_share_one_material_and_keep_their_colour():
    coll, ob = scene("LM_hut", [square(i * 2, i) for i in range(4)], mats=("red", "green", "blue", "glass"))
    rgb = [(0.5, 0.02, 0.1), (0.1, 0.6, 0.2), (0.03, 0.03, 0.9), (0.2, 0.3, 0.4)]
    for m, c, r in zip(ob.data.materials, rgb, (0.9, 0.8, 0.7, 0.1)):
        paint(m, c, r)
    merge_materials(coll)
    names = [ob.data.materials[p.material_index].name for p in ob.data.polygons]
    assert names == ["MAT_hut_matte"] * 3 + ["MAT_hut_gloss"], names
    col = ob.data.color_attributes["Col"].data
    srgb = lambda c: 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055
    for p, want in zip(ob.data.polygons, rgb):
        for li in p.loop_indices:
            assert all(abs(srgb(a) - srgb(b)) * 255 <= 1 for a, b in zip(col[li].color, want)), (tuple(col[li].color), want)


def test_textured_metal_and_photo_ground_materials_stay():
    coll, ob = scene("LM_yard", [square(i * 2, i) for i in range(5)], mats=("sign", "rail", "a_lawn", "b_plaza", "wall"))
    sign, rail, lawn, plaza, wall = ob.data.materials
    paint(sign, (1, 1, 1), image=bpy.data.images.new("sign", 8, 8))
    paint(rail, (0.5, 0.5, 0.5), 0.3).node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = 1
    for m, n, c in ((lawn, "MAT_yard_lawn", (0, 0.4, 0)), (plaza, "MAT_yard_plaza", (0.4, 0.4, 0.4)), (wall, "MAT_yard_wall", (1, 0.9, 0.8))):
        m.name = n
        paint(m, c)
    merge_materials(coll)
    names = [ob.data.materials[p.material_index].name for p in ob.data.polygons]
    assert names[:2] == [sign.name, rail.name], names
    assert names[2:] == ["MAT_yard_paved", "MAT_yard_paved", "MAT_yard_matte"], names   # both show the photograph


def test_photo_roofs_stay_apart_from_photo_ground():
    coll, ob = scene("LM_block", [square(0, 0), square(2, 1)], mats=("yard", "roof"))
    for m, n in zip(ob.data.materials, ("MAT_block_plaza", "MAT_block_roof_photo")):
        m.name = n
        paint(m, (0.5, 0.5, 0.5))
    merge_materials(coll)
    names = [ob.data.materials[p.material_index].name for p in ob.data.polygons]
    assert names == ["MAT_block_paved", "MAT_block_roof_photo"], names   # shadows fall on the ground, not on roofs


def test_water_keeps_its_name():
    coll, ob = scene("LM_lake", [square(0, 0), square(2, 1)], mats=("water", "stone"))
    ob.data.materials[0].name = "MAT_lake_water"
    for m in ob.data.materials:
        paint(m, (0, 0.2, 0.5))
    merge_materials(coll)
    assert [m.name for m in ob.data.materials] == ["MAT_lake_water", "MAT_lake_matte"], [m.name for m in ob.data.materials]


def test_a_plain_material_that_is_already_painted_joins_with_its_paint():
    coll, ob = scene("LM_row", [square(0, 0), square(2, 1)], mats=("painted", "grey"))
    painted, grey = ob.data.materials
    paint(grey, (0.5, 0.5, 0.5))
    paint(painted, (1, 1, 1))
    from_vertices(painted)
    ob.data.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    for d in ob.data.color_attributes["Col"].data:
        d.color = (1, 0, 0, 1)
    merge_materials(coll)
    assert [m.name for m in ob.data.materials] == ["MAT_row_matte"], [m.name for m in ob.data.materials]
    col = ob.data.color_attributes["Col"].data
    assert [round(col[p.loop_indices[0]].color[1], 1) for p in ob.data.polygons] == [0.0, 0.5]


def test_a_mesh_shared_with_another_landmark_is_not_repainted():
    coll, ob = scene("LM_one", [square(0, 0)])
    other = bpy.data.collections.new("LM_two")
    twin = bpy.data.objects.new("twin", ob.data)
    other.objects.link(twin)
    own = ob.data.materials[0]
    paint(own, (0.5, 0, 0))
    merge_materials(coll)
    assert twin.data.materials[0] == own and ob.data.materials[0].name == "MAT_one_matte"


def test_painted_faces_that_touch_keep_their_own_paint():
    coll, ob = scene("LM_painted", [square(0, 0), square(1, 0)])      # side by side: two corners in the same place
    mat = ob.data.materials[0]
    from_vertices(mat)
    ob.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    for i, d in enumerate(ob.data.color_attributes["Col"].data):
        d.color = (1, 0, 0, 1) if i < 4 else (0, 0, 1, 1)
    merge_materials(coll)
    assert clean(coll)["welded"] == 2
    got = [{tuple(round(c, 2) for c in ob.data.color_attributes["Col"].data[li].color) for li in p.loop_indices} for p in ob.data.polygons]
    assert got == [{(1, 0, 0, 1)}, {(0, 0, 1, 1)}], got


def test_shared_tree_meshes_are_left_alone():
    coll, ob = scene("LM_grove", cube())
    ob.data.name = "FLORA_pine_9"
    assert clean(coll)["welded"] == 0


def test_a_part_with_no_uvs_is_mapped_at_the_tile_size():
    """Blender fills a new UV layer with one whole picture per face, which looks mapped and is not."""
    import lm_common as lm
    coll, ob = scene("LM_newuv", [square(0, 0)])
    while ob.data.uv_layers:
        ob.data.uv_layers.remove(ob.data.uv_layers[0])
    lm._face_uvs(ob, 4.0)
    uv = ob.data.uv_layers.active.data
    me, side = ob.data, lambda a, b: (a - b).length
    p = [me.vertices[me.loops[i].vertex_index].co for i in range(2)]
    assert abs(side(uv[0].uv, uv[1].uv) - side(p[0], p[1]) / 4.0) < 1e-5, (uv[0].uv, uv[1].uv)


def test_faces_never_mapped_get_uvs_and_mapped_ones_keep_theirs():
    import lm_common as lm
    coll, ob = scene("LM_uv", [square(0, 0), square(2, 0)])
    uv = ob.data.uv_layers.active or ob.data.uv_layers.new(name="UVMap")
    for li in range(8):
        uv.data[li].uv = (li, li * 2) if li < 4 else (0, 0)
    lm._face_uvs(ob, 2.0)
    assert [tuple(uv.data[li].uv) for li in range(4)] == [(li, li * 2) for li in range(4)]
    assert len({tuple(uv.data[li].uv) for li in range(4, 8)}) == 4


def test_a_finished_part_has_rounded_edges_and_flat_faces():
    _, ob = scene("block", cube())
    ob.scale = (4, 4, 4)
    clean(ob.users_collection[0])
    lm_common.finish(ob, bevel=0.15)
    assert [m.type for m in ob.modifiers] == ["BEVEL", "WEIGHTED_NORMAL"], [m.type for m in ob.modifiers]
    bpy.context.view_layer.update()
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    big = [p for p in me.polygons if p.area > 0.5]
    assert len(big) == 6 and len(me.polygons) > 20, len(me.polygons)
    for p in big:                                     # the wide faces stay flat: only the edges catch the light
        for li in p.loop_indices:
            assert me.corner_normals[li].vector.dot(p.normal) > 0.999, me.corner_normals[li].vector.dot(p.normal)


def test_an_organic_part_is_subdivided_instead():
    _, ob = scene("stone", cube())
    lm_common.finish(ob, subdivide=2)
    assert [m.type for m in ob.modifiers] == ["SUBSURF", "WEIGHTED_NORMAL"], [m.type for m in ob.modifiers]


def test_a_part_too_thin_for_its_bevel_is_left_alone():
    _, ob = scene("rail", cube())
    ob.scale = (4, 0.2, 0.2)
    lm_common.finish(ob, bevel=0.15)
    assert not ob.modifiers


def test_surrounds_are_closed_solids_standing_out_from_the_wall():
    for axis, out in (("a", -0.3), ("w", 0.3)):
        coll, _ = scene(f"LM_{axis}", cube())
        S = lm_common.Shapes(coll, 0.0)
        mat = bpy.data.materials.new("stone")
        for ob in (S.surround("arch", axis, 5.0, 2.0, 1.2, 4.0, 8.6, 0.2, out, mat), S.ring("rose", axis, 5.0, 2.0, 6.0, 1.1, 1.5, out, mat)):
            bm = read(ob)
            assert all(len(e.link_faces) == 2 for e in bm.edges) and bm.calc_volume(signed=True) > 0.05, ob.name
            along = [v.co.y if axis == "a" else v.co.x for v in bm.verts]        # bearing 0: a runs north, w east
            assert abs(min(along) - min(5.0, 5.0 + out)) < 1e-5 and abs(max(along) - max(5.0, 5.0 + out)) < 1e-5, (min(along), max(along))


def test_an_arcade_is_one_solid_with_open_arches():
    coll, _ = scene("LM_arcade", cube())
    S = lm_common.Shapes(coll, 0.0)
    bm = read(S.arcade("arcade", "w", 0.0, 0.0, 9.0, 3, 2.0, 0.0, 3.0, 4.0, 0.5, bpy.data.materials.new("lime")))
    assert all(len(e.link_faces) == 2 for e in bm.edges)
    hole = 2.0 * 2.0 + math.pi / 2                      # each arch: 2 m wide, 3 m high, its head a half circle
    want = 0.5 * (9.0 * 4.0 - 3 * hole)
    assert want < bm.calc_volume(signed=True) < want * 1.03, (bm.calc_volume(signed=True), want)


def test_a_moulding_runs_round_an_outline_with_square_corners():
    coll, _ = scene("LM_cornice", cube())
    S = lm_common.Shapes(coll, 0.0)
    for ring in ([(0, 0), (10, 0), (10, 6), (0, 6)], [(0, 0), (0, 6), (10, 6), (10, 0)]):      # either way round
        bm = read(S.sweep("cornice", ring, [(0.0, 3.0), (0.5, 3.0), (0.5, 3.2), (0.0, 3.2)], bpy.data.materials.new("lime")))
        assert all(len(e.link_faces) == 2 for e in bm.edges)
        assert abs(bm.calc_volume(signed=True) - 0.2 * (11 * 7 - 10 * 6)) < 1e-4, bm.calc_volume(signed=True)


def test_only_a_hero_ships_normals():
    coll, ob = scene("LM_normals", cube())
    lm_common.finish(ob, bevel=0.1)
    with tempfile.TemporaryDirectory() as d:
        for hero in (True, False):
            export_landmark_glb(coll.name, f"{d}/x.glb", normals=hero)
            data = open(f"{d}/x.glb", "rb").read()
            j = json.loads(data[20:20 + struct.unpack_from("<I", data, 12)[0]])
            assert all(("NORMAL" in p["attributes"]) == hero for m in j["meshes"] for p in m["primitives"]), hero


for name, fn in list(globals().items()):
    if name.startswith("test_"):
        fn()
        print("ok", name)
print("all passed")
