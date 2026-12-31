# Baguio 3D Model, Phase 2: Clean Meshes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans, inline. No subagents (owner, 2026-10-05). Steps use checkbox (`- [ ]`) syntax.

**Status:** done 2026-12-31. **Needs:** [Phase 1](2026-12-30-baguio-3d-model-phase-1-light-and-air.md). **Next:** [Phase 3](2026-12-30-baguio-3d-model-phase-3-one-scene.md).

**Goal:** tidy the 67 landmark and district models so they draw in fewer steps and can take shadows and bevels later. The map should look the same.

**Architecture:** cleaning, single-siding and merging all happen in one place, just before export, so the 29 modelling scripts stay as they are. The audit from Phase 0 becomes a gate.

**Tech stack:** Blender 4.5.2 headless (bmesh), gltfpack 1.3.0, Python 3.13 through `uv run`.

**Spec:** [masterplan](2026-12-30-baguio-3d-model-masterplan.md), requests 4, 5 and part of 1.

## Global constraints

- The rules in masterplan section 11 apply. One Blender job on `baguio.blend` at a time.
- Landmark file ≤ 150 KiB; tier-1 geometry ≤ 60 KiB (contract C6).
- Running a build twice gives byte-identical files (contract C7).
- Positions and heights don't move: the 1 m placement tests stay green.
- **A new model file means a new web address, so the `landmarks` table needs a migration. It is written here and applied only when the owner says so.** The map itself reads `index.json`, so it doesn't wait for that.

## Two corrections to the masterplan

- **Repeating patterns can't share one atlas.** Corrugated roofs and block walls repeat every 1 or 2 m, and a texture inside an atlas can't repeat. So each pattern stays its own small texture, and one material per pattern is shared by every colour, tinted by vertex colour. Only pictures that don't repeat (signs, facades) go into an atlas.
- **Welding needs no special care for UV seams.** Blender stores UVs per face corner, so merging vertices keeps them.

## Review focus

1. **Two solids that touch** (a box on a box): welding must not fuse them into edges shared by four faces. Task 1.
2. **Open sheets** (road decks, flags, lawns): they must stay visible from both sides. Task 2.
3. **A material that is glossy today** (glass, water): it must stay glossy after merging. Task 3.
4. **Signs:** still readable at their real distance. Task 4.
5. **A landmark that got worse for one reason:** it must be possible to roll back one file. Task 5 commits in groups.

---

### Task 1: `clean()`

**Files:** modify `model/blender/lm_common.py`, `model/blender/export_landmark.py`; create `model/blender/test_clean.py`.

**Produces:** `clean(coll) -> dict` with counts `{welded, loose, zero_area, dissolved, turned, skipped}`. `export_landmark.py` calls it before exporting and prints `CLEAN {json}`.

Per object, in this order:
1. Weld vertices within 0.001 m. If that adds any edge shared by more than 2 faces, undo it for that object and count it in `skipped`.
2. Delete loose vertices and edges, and faces under 1e-6 m².
3. Dissolve edges between faces within 0.1° of flat, with `delimit={'MATERIAL', 'UV'}`.
4. For each connected part that is **closed** (every edge has exactly 2 faces), turn its faces outward. Open parts are left alone.

- [ ] **Step 1: Write the failing test**, run with `Blender -b --factory-startup --python model/blender/test_clean.py`. It builds, in code:
  - a cube made of 6 separate faces, one of them inside out → after: 8 vertices, 6 faces, positive volume;
  - a loose vertex and a zero-area face → both gone;
  - two cubes that share an edge line → no edge with 4 faces;
  - a flat 4 × 4 grid with two materials → 2 faces, and the border between materials kept;
  - an open sheet facing down → unchanged.
- [ ] **Step 2:** Implement, run, commit.

### Task 2: One-sided where it's safe

**Files:** modify `lm_common.py` (`clean`), `test_clean.py`.

- [ ] **Step 1: Failing test:** a material used only by closed parts ends with `use_backface_culling = True`; one also used by an open sheet stays `False`.
- [ ] **Step 2:** Implement. The exporter writes `doubleSided` from that flag.
- [ ] **Step 3:** Rebuild `baguio-cathedral`, `burnham-park` and `session-road-buildings-2`. Compare each from four sides in the browser: no holes. Commit.

### Task 3: Fewer materials

**Files:** modify `lm_common.py` (new `merge_materials(coll)`, called after `clean`), `components/map/layers/ModelLayer.ts` only if a material name it matches changes.

**Produces:** at most these materials per model, in this order:

| Material | Holds |
|---|---|
| `MAT_<slug>_matte` | untextured parts with roughness of 0.5 or more, colour in the vertices |
| `MAT_<slug>_gloss` | untextured parts below 0.5 (glass, metal) |
| `MAT_<slug>_<pattern>` | one per repeating pattern, tinted by vertex colour over a grey version of the pattern |
| `MAT_<slug>_atlas` | signs and facades, one image of 512 × 512 or less, 4 px margins |
| names matching `isGroundMaterial` | photo ground, untouched: the app finds these by name |

- [ ] **Step 1: Failing test** in `test_clean.py`: three matte colours and one glass become 2 materials; each face keeps its colour within 1 of 255; a `_lawn` material keeps its name.
- [ ] **Step 2:** Implement. Colour goes into the `Col` attribute, wired as `flora_material()` does, so the exporter's `export_vertex_color="MATERIAL"` picks it up.
- [ ] **Step 3:** Count drawn parts across all 67 files. Today: **583**. Target: **300 or fewer** (ESTIMATE). Trees and props, 116 of today's, leave in Phase 3. If it lands above 350, list which materials are left before going on.
- [ ] **Step 4:** Commit.

### Task 4: Even texture sharpness

**Files:** modify the UV scale constants in `lm_common.py` and `model/scripts/district_textures.py`; `audit_meshes.py` gains the class table.

At zoom 20 a 2× screen shows about 28 px per metre, and at zoom 21 about 56. More than 128 is wasted.

| Class (by material name) | Target px/m | Today |
|---|---|---|
| walls, roofs, facades | 128 | 64 to 256 |
| paving, stone | 64 to 128 | 36 to 128 |
| fields, lawns, car parks | 32 | 25 to 64 |
| signs people read | at least 64 | 16 to 67 |

- [ ] **Step 1:** `audit_meshes.py --strict` also fails when a class's median is more than 25% off target. Run it. Expected: exit 1, with the offenders listed.
- [ ] **Step 2:** Fix the scales and image sizes until it passes. A sign that can't reach 64 px/m inside the file's 150 KiB is listed in the ledger with its reason.
- [ ] **Step 3:** Commit.

### Task 5: Rebuild everything and compare

- [ ] **Step 1:** Build three models twice and compare hashes: `baguio-cathedral`, `burnham-park`, `session-road-buildings-2`. They must match.
- [ ] **Step 2:** Time one build, multiply by 67, and tell the owner the estimate. Then run `model/scripts/rebuild_landmarks.sh` in the background.
- [ ] **Step 3:** Run together: `audit_meshes.py -- --strict` (exit 0), `node model/scripts/validate_glbs.mjs` (all valid), and `npx vitest run tests/unit/model-budgets.test.ts tests/unit/model-transform.test.ts` (PASS).
- [ ] **Step 4:** Run `reference_views.mjs p2`. Compare with Phase 1's twelve: no visible change, and `calls` lower in every street view.
- [ ] **Step 5:** `uv run model/scripts/landmarks_sql.py` writes the migration. Don't apply it.
- [ ] **Step 6:** Commit in three groups, each with its own index update: landmarks, districts, hotels.

### Task 6: Close the phase

- [ ] Full gate, ledger entry (before and after: parts, bytes, triangles, audit totals), masterplan phase table.
- [ ] Ask the owner about the migration and the merge, as two separate questions.

**Done when:** the audit reports 0 loose, 0 zero-area and 0 non-manifold, texture sharpness is within 25% of target, every file validates, and the twelve views match Phase 1's.
