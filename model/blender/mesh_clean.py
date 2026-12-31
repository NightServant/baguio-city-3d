"""Clean a landmark's meshes, called by lm_common.report() at the end of every build (masterplan Phase 2):
corners that lie together become one, loose points and empty faces go, flat neighbours of one material and colour join,
closed solids face outward and their materials draw one side only. Shapes, positions and heights don't change."""
import math
import re

import bmesh
import bpy
import numpy as np
from mathutils import kdtree

WELD_M, MIN_AREA, FLAT_RAD = 1e-3, 1e-6, math.radians(0.1)


def _parts(coll):
    """Every mesh object but the shared tree meshes (lm_common.flora_mesh)."""
    return [ob for ob in coll.all_objects if ob.type == "MESH" and not ob.data.name.startswith("FLORA_")]


def _corner_colours(me):
    """Colours held by a point move to its face corners, so welding two differently painted faces mixes nothing."""
    for name in [a.name for a in me.color_attributes if a.domain == "POINT"]:
        old = me.color_attributes[name]
        col = np.zeros(len(me.vertices) * 4, np.float32)
        old.data.foreach_get("color", col)
        at = np.zeros(len(me.loops), np.int32)
        me.loops.foreach_get("vertex_index", at)
        me.color_attributes.remove(old)
        me.color_attributes.new(name, "BYTE_COLOR", "CORNER").data.foreach_set("color", col.reshape(-1, 4)[at].ravel())


def _crowded(bm):
    return [e for e in bm.edges if len(e.link_faces) > 2]


def _islands(bm):
    """The mesh's connected parts, each a list of vertices."""
    seen = set()
    for v in bm.verts:
        if v in seen:
            continue
        part, stack = [], [v]
        seen.add(v)
        while stack:
            a = stack.pop()
            part.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b not in seen:
                    seen.add(b)
                    stack.append(b)
        yield part


def _weld(bm, dist):
    """Merge the vertices that lie together, except where that would tie separate solids to each other: there each solid
    is merged on its own. Returns (the mesh, how many vertices went, whether some were left)."""
    before, crowded, faces = len(bm.verts), len(_crowded(bm)), len(bm.faces)

    def spoilt(m):
        return len(_crowded(m)) > crowded or len(m.faces) < faces      # a face goes when its twin has the same corners

    trial = bm.copy()
    bmesh.ops.remove_doubles(trial, verts=trial.verts[:], dist=dist)
    if not spoilt(trial):
        bm.free()
        return trial, before - len(trial.verts), False
    keep = [v.co.copy() for e in _crowded(trial) for v in e.verts]
    trial.free()
    twins = {}
    for f in bm.faces:
        twins.setdefault(frozenset(tuple(round(c / dist) for c in v.co) for v in f.verts), []).append(f)
    keep += [v.co.copy() for fs in twins.values() if len(fs) > 1 for f in fs for v in f.verts]
    tree = kdtree.KDTree(len(keep))
    for i, co in enumerate(keep):
        tree.insert(co, i)
    tree.balance()
    near = lambda v: bool(keep) and tree.find(v.co)[2] <= 2 * dist
    trial = bm.copy()
    bmesh.ops.remove_doubles(trial, verts=[v for v in trial.verts if not near(v)], dist=dist)
    if spoilt(trial):
        trial.free()
        return bm, 0, True
    bm.free()
    bm = trial
    trial = bm.copy()
    for part in list(_islands(trial)):
        rest = [v for v in part if near(v)]
        if len(rest) > 1:
            bmesh.ops.remove_doubles(trial, verts=rest, dist=dist)
    if spoilt(trial):
        trial.free()
        return bm, before - len(bm.verts), True
    bm.free()
    return trial, before - len(trial.verts), False


def _one_colour(bm, face):
    """A face's colour if every corner has the same, else None (and the face stays as it is)."""
    layers = [*bm.loops.layers.color.values(), *bm.loops.layers.float_color.values()]
    cols = {tuple(tuple(l[c]) for c in layers) for l in face.loops}
    return cols.pop() if len(cols) == 1 else None


def _clean_mesh(me, scale, out):
    bm = bmesh.new()
    bm.from_mesh(me)
    bm, welded, left = _weld(bm, WELD_M / scale)
    out["welded"] += welded
    out["skipped"] += left

    out["loose"] += sum(not v.link_faces for v in bm.verts)
    empty = [f for f in bm.faces if f.calc_area() * scale * scale < MIN_AREA]
    out["zero_area"] += len(empty)
    bmesh.ops.delete(bm, geom=empty, context="FACES_ONLY")
    bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context="EDGES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.split_edges(bm, edges=_crowded(bm))   # walls of a pinched outline sharing one edge

    colour = {f: _one_colour(bm, f) for f in bm.faces}
    flat = [e for e in bm.edges if len(e.link_faces) == 2 and e.is_contiguous
            and colour[e.link_faces[0]] is not None and colour[e.link_faces[0]] == colour[e.link_faces[1]]]
    n = len(bm.faces)
    # verts=[]: joining faces is safe, dropping corners in the middle of an edge would open cracks beside a neighbour
    bmesh.ops.dissolve_limit(bm, angle_limit=FLAT_RAD, use_dissolve_boundaries=False, verts=[], edges=flat, delimit={"MATERIAL", "UV"})
    out["dissolved"] += n - len(bm.faces)

    solid, sheet = set(), set()                      # material slots used by closed parts, and by open ones
    for part in _islands(bm):
        faces = list({f for v in part for f in v.link_faces})
        if not faces:
            continue
        closed = all(len(e.link_faces) == 2 for v in part for e in v.link_edges)
        (solid if closed else sheet).update(f.material_index for f in faces)
        if closed:
            was = {f: f.normal.copy() for f in faces}
            bmesh.ops.recalc_face_normals(bm, faces=faces)
            for f in faces:
                f.normal_update()
            if sum(f.calc_center_median().dot(f.normal) * f.calc_area() for f in faces) < 0:   # 3 x the signed volume
                bmesh.ops.reverse_faces(bm, faces=faces)
            out["turned"] += sum(f.normal.dot(was[f]) < 0 for f in faces)
    bm.to_mesh(me)
    bm.free()
    me.update()
    return [{me.materials[i] for i in s if i < len(me.materials) and me.materials[i]} for s in (solid, sheet)]


def clean(coll):
    out = dict.fromkeys(("welded", "loose", "zero_area", "dissolved", "turned", "skipped"), 0)
    meshes = {}
    for ob in _parts(coll):
        meshes.setdefault(ob.data.name, (ob.data, max(abs(s) for s in ob.matrix_world.to_scale())))
    solids, sheets = set(), set()
    for me, scale in meshes.values():
        _corner_colours(me)
        a, b = _clean_mesh(me, scale, out)
        solids |= a
        sheets |= b
    for m in solids | sheets:
        m.use_backface_culling = m not in sheets
    return out


# As isGroundMaterial in components/map/layers/imageryAtlas.ts: these show the satellite photograph in the app.
GROUND = re.compile(r"^MAT_.*_(lawn|garden|paved|plaza|playground|grass|pave|field|pitch|track|roof_photo)$"
                    r"|^MAT_(burnham|baguio_athletic_bowl|burnham_park_\w+)_wood$")


def _painted(mat):
    """Does the colour come straight from the vertices?"""
    b = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    return any(l.from_node.type == "VERTEX_COLOR" and l.from_node.layer_name == "Col" for l in b.inputs["Base Color"].links)


def _kind(mat):
    """Which shared material a plain-coloured one joins, or None: textures, metal, mixed colours and water (the app
    finds it by name) stay as they are."""
    nodes = mat.node_tree.nodes if mat.use_nodes else []
    b = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not b or any(n.type == "TEX_IMAGE" for n in nodes) or (b.inputs["Base Color"].is_linked and not _painted(mat)):
        return None
    if b.inputs["Metallic"].default_value > 0 or b.inputs["Alpha"].default_value < 1 or mat.name.endswith("_water"):
        return None
    if GROUND.match(mat.name) and not mat.name.startswith("MAT_sm_"):
        return "roof_photo" if mat.name.endswith("_roof_photo") else "paved"
    return "gloss" if b.inputs["Roughness"].default_value < 0.5 else "matte"


def _shared(name, roughness):
    """A material that takes its colour from the vertices."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out, b, vc = (nt.nodes.new(t) for t in ("ShaderNodeOutputMaterial", "ShaderNodeBsdfPrincipled", "ShaderNodeVertexColor"))
    vc.layer_name = "Col"
    b.inputs["Roughness"].default_value = roughness
    nt.links.new(vc.outputs["Color"], b.inputs["Base Color"])
    nt.links.new(b.outputs[0], out.inputs["Surface"])
    return mat


def merge_materials(coll):
    """One draw for all plain colours: they move into the vertices, and the parts share MAT_<slug>_matte, _gloss (glass)
    _paved (photo ground) and _roof_photo (a district's roofs, where no shadow of the ground falls). Returns (materials before, after)."""
    key = coll.name.removeprefix("LM_").replace("-", "_")
    obs = _parts(coll)
    for me in {ob.data for ob in obs}:                               # a mesh another landmark uses too: work on a copy
        own = [ob for ob in obs if ob.data == me]
        if me.users > len(own):
            twin = me.copy()
            for ob in own:
                ob.data = twin
    meshes = sorted({ob.data for ob in obs}, key=lambda m: m.name)
    used = {}                                                        # material -> area
    for me in meshes:
        for p in me.polygons:
            m = me.materials[p.material_index] if p.material_index < len(me.materials) else None
            if m:
                used[m] = used.get(m, 0.0) + p.area
    bsdf = lambda m: next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    groups = {}
    for m in sorted(used, key=lambda m: m.name):
        if (k := _kind(m)):
            groups.setdefault(k, []).append(m)
    into, colour = {}, {}
    for k, mats in groups.items():
        area = sum(used[m] for m in mats) or 1.0
        rough = sum(bsdf(m).inputs["Roughness"].default_value * used[m] for m in mats) / area
        colour.update({m: tuple(bsdf(m).inputs["Base Color"].default_value) for m in mats if not _painted(m)})
        into.update({m: (k, round(rough, 2)) for m in mats})
    shared = {k: _shared(f"MAT_{key}_{k}", next(r for kk, r in into.values() if kk == k)) for k in groups}
    for me in meshes:
        _corner_colours(me)
        old = list(me.materials)
        if not any(m in into for m in old):
            continue
        slot = np.zeros(len(me.polygons), np.int32)
        me.polygons.foreach_get("material_index", slot)
        attr = me.color_attributes.get("Col") or me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
        col = np.ones(len(me.loops) * 4, np.float32)
        attr.data.foreach_get("color", col)
        col = col.reshape(-1, 4)
        new = []
        for m in old:
            t = shared[into[m][0]] if m in into else m
            if t not in new:
                new.append(t)
        total = np.zeros(len(me.polygons), np.int32)
        me.polygons.foreach_get("loop_total", total)
        of_loop = np.repeat(slot, total)
        for i, m in enumerate(old):
            if m in colour:
                col[of_loop == i] = colour[m]
            slot[slot == i] = -1 - new.index(shared[into[m][0]] if m in into else m)
        attr.data.foreach_set("color", col.ravel())
        me.materials.clear()
        for m in new:
            me.materials.append(m)
        me.polygons.foreach_set("material_index", -1 - slot)
        me.update()
    return len(used), len({into[m][0] if m in into else m for m in used})
