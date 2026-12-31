# Baguio 3D Model, Phase 4: Surfaces, Parts Kit, Hero Landmarks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans, inline. No subagents (owner, 2026-10-05). Steps use checkbox (`- [ ]`) syntax.

**Status:** paused by the owner 2026-12-31. Done: Tasks 1 to 6, and Task 7 for five of the six heroes. Left: Burnham Park (Task 7), then Tasks 8 to 10. **Needs:** [Phase 3](2026-12-30-baguio-3d-model-phase-3-one-scene.md). **Next:** [Phase 7](2026-12-30-baguio-3d-model-phase-7-release.md), once Phases 5 and 6 are done too.

**Goal:** give the city worn, varied surfaces, real balconies and water tanks, and six landmarks good enough to look at closely.

**Architecture:** surfaces are computed in the shader, so they add no download. Parts are one small file plus compact placement records, drawn as copies like the trees. Only the six heroes get bevels and shipped normals.

**Tech stack:** GLSL in three 0.186, Blender 4.5.2 modifiers, Python through `uv run`.

**Spec:** [masterplan](2026-12-30-baguio-3d-model-masterplan.md), requests 1, 2, 3 and 6.

This is the largest phase. Its four parts (4a surfaces, 4b kit, 4c heroes, 4d trees and water) are independent and can each go live alone.

## Global constraints

- The rules in masterplan section 11 apply, and Phase 3's street limits: ≤ 200 calls and ≤ 500,000 triangles on full, ≤ 120 and ≤ 300,000 on light.
- Landmark file ≤ 150 KiB; tier-1 geometry ≤ 60 KiB; 3D runtime ≤ 180 KiB gzipped.
- Session ≤ 10 MiB. A cathedral visit uses 8,449,588 bytes today, so about 2.0 MB is free. The kit may use 0.5 MB of it.
- Blender 4.5.2 has no Musgrave node; its Noise node has the same fractal types. Blender shader nodes don't survive export, so the map's version is GLSL.
- Parts on ordinary houses are illustrative, and `/about` says so.

## Review focus

1. **Zooming out:** fine patterns fade before they shimmer. Tasks 2 and 3.
2. **Walking the view across an origin change:** rust and grime stay where they are. Task 2.
3. **A part on a building it doesn't suit**, like an awning on a church. Task 5.
4. **Hero landmarks at the medium level:** no sudden change of shading. Task 6.
5. **Someone reading a balcony as a survey:** the text on `/about`. Task 5.

---

## 4a. Surfaces

### Task 1: One window width

The massing shader spaces windows every 3.0 m; the districts and `lm.detail()` use 3.4 m. **Decision: 3.4 m everywhere**, because only one constant changes and no model needs rebuilding.

- [ ] Change `u / 3.0` in `massingMaterial` and `BAY_M` in `build_massing.py` to 3.4. Check `session-road` for walls with half a window at the corner. Commit.

### Task 2: World-fixed noise

**Files:** create `components/map/layers/surfaceNoise.ts`; modify `ModelLayer.ts`.

**Produces:** one GLSL string, `NOISE_PARS`, with
- `float fbm(vec3 p, float cell)`: four layers of value noise;
- `vec2 voronoi(vec3 p, float cell)`: distance to the nearest edge, and a random number per cell.

Both repeat every 816 m, the wrap the road scans already use (`WORLD_WRAP_M`). So `cell` must divide 816: use 0.5, 2, 8 or 16 m. Each fades with `clamp(2.0 - 4.0 * fwidth(p / cell), 0.0, 1.0)`, like the windows do today.

- [ ] **Step 1:** Implement with a debug switch that shows raw noise in grey. Pan 1.2 km across an origin change at zoom 18, and compare a wall before and after: identical.
- [ ] **Step 2:** Check for a seam at 816 m. Remove the switch. Commit.

### Task 3: Wear, by surface

| Surface | Effect | Noise | Strength | Light profile |
|---|---|---|---|---|
| Pitched metal roofs | rust and faded paint | fbm 8 m × voronoi 2 m | up to 0.35 toward `#8A4B2E` | yes |
| Walls | dark streaks under windows | fbm 0.5 m, stretched 6× downward | 0.18 | yes |
| Walls, lowest 0.8 m | damp | fbm 2 m | 0.22 | yes |
| Asphalt | patched repairs | voronoi 8 m, one cell in six | ± 0.08 | yes |
| Stone and old concrete | moss on faces turned up | fbm 2 m | 0.25 toward `#4F5B3A` | yes |
| Glass, metal, plaster | roughness ± 0.15 | fbm 2 m | – | no |
| Walls and roofs within 150 m | fine bump | fbm 0.5 m | 2 cm deep | no |

All values are ESTIMATES to tune by eye. Roofs that show the photo get none: the photo has its own wear.

- [ ] **Step 1:** Add the colour effects. Run `reference_views.mjs p4a`. Expected: calls and triangles unchanged.
- [ ] **Step 2:** Add roughness and bump behind the full profile, in a separate shader variant so light never pays for them.
- [ ] **Step 3:** Measure `session-road` frame time. Expected: no more than 10% slower on either profile. If it is, drop the bump first.
- [ ] **Step 4:** Runtime test passes. Owner sees before and after. Commit.

---

## 4b. The Baguio parts kit

### Task 4: The parts

**Files:** create `model/blender/kit.py`, `model/blender/test_kit.py`.

**Produces:** `public/models/kit/parts.<hash8>.glb`, one mesh per part, vertex colours, no textures.

**Rules:** pivot at the lower-left back corner; every size a multiple of 0.1 m; storey 3.2 m, bay 3.4 m; closed solids, so one-sided.

| Part | Size (m) | Triangles, at most |
|---|---|---|
| `window_grille` | 1.2 × 0.2 × 1.4 | 60 |
| `door` | 1.0 × 0.1 × 2.2 | 20 |
| `balcony` | 3.4 × 1.0 × 1.1 | 90 |
| `parapet_cap` | 3.4 × 0.3 × 0.2 | 12 |
| `awning` | 3.4 × 1.2 × 0.5 | 24 |
| `gutter` | 3.4 × 0.2 × 0.2 | 16 |
| `ridge_cap` | 3.4 × 0.4 × 0.2 | 8 |
| `water_tank` | 1.4 × 1.4 × 2.2 | 110 |
| `stair_flight` | 1.2 × 3.0 × 1.6 | 80 |
| `wall_panel` | 3.4 × 0.4 × 3.0 | 24 |
| `utility_pole` | 2.0 × 0.3 × 9.0 | 90 |

- [ ] **Step 1: Failing test:** each part exists, its lowest corner is at 0,0,0, its size is a multiple of 0.1, it is closed, and it is within its triangle cap. The whole file is ≤ 20 KiB.
- [ ] **Step 2:** Model, render a contact sheet, show the owner. Commit.

### Task 5: Where they go

**Files:** create `model/scripts/build_kit.py`, `components/map/layers/kit.ts`; modify `ModelLayer.ts`, `tests/unit/model-budgets.test.ts`, `app/about/page.tsx`.

**Produces:** `public/models/kit/<tile>.<hash8>.bin`, 10 bytes a record: x, y (uint16, 1/80 m from the tile centre + 400 m), z (uint16, 1/20 m), part, heading (1/256 turn), width (1/20 of the part's own), colour index (uint8 each). Same tiles and centre rule as the trees.

| Part | Goes on |
|---|---|
| tanks | flat roofs of homes and apartments, one in three |
| balconies | upper street-side storeys of apartments and hotels, every second bay |
| awnings | ground floors tagged shop, retail or commercial |
| grilles, doors | street sides of houses within 60 m of a road |
| gutters, ridge caps, parapets | matching roof edges |
| wall panels, stairs | OSM retaining walls and steps |
| poles | residential and tertiary roads, every 35 m, clear of doors |

Never on a landmark, a church, a school or a government building. Each choice is seeded by the building's OSM id.

- [ ] **Step 1: Failing test:** every tile is whole records, ≤ 100 KiB, with valid part numbers; no record stands inside a landmark's exclusion ring; two runs give identical files.
- [ ] **Step 2:** Implement and build. Report totals per part.
- [ ] **Step 3:** Draw as instances, one call per part type: within 300 m of the view centre on full, 120 m on light (ESTIMATES).
- [ ] **Step 4:** Street limits still hold, and the cathedral visit grew by ≤ 0.5 MB.
- [ ] **Step 5:** Add to `/about`, after the massing sentence: "Balconies, tanks, awnings and other small parts on ordinary buildings are illustrative." Commit.

---

## 4c. Hero landmarks

### Task 6: `finish()` and shipped normals

**Files:** modify `lm_common.py`, `export_landmark.py`, `model/landmarks.json`, `test_clean.py`.

**Produces:** `finish(ob, bevel=0.15, segments=2, angle_deg=30, subdivide=0)`. It adds, in this order: Bevel (limited by angle) for hard shapes, or Subdivision for organic ones, then Weighted Normal **last**, because any modifier after it undoes it. `"hero": true` in the registry turns on normal export for that landmark, in place of the global `NORMALS = False`.

- [ ] **Step 1: Failing test:** a finished cube ends with Weighted Normal; a hero's GLB has `NORMAL`; a non-hero's doesn't.
- [ ] **Step 2:** Implement. Skip bevels under 0.15 m: a pixel is 14 cm at zoom 19 and 7 cm at zoom 20.
- [ ] **Step 3:** Try it on the cathedral. Normals alone took it from 27.2 to 41.4 KB on 2 October; geometry must stay ≤ 60 KiB. Check that switching to the medium level doesn't change its shading. Commit.

### Task 7: The six

One at a time, each approved by the owner before the next starts. References are in each `model/landmarks/<slug>.md`.

| Landmark | Main work |
|---|---|
| `baguio-cathedral` | bevelled towers, rose window depth, stair edges |
| `the-mansion` | gate and roof lines |
| `baguio-city-hall` | columns, steps, flagpole (used in Phase 6) |
| `lions-head-kennon-road` | quad retopology, Subdivision with creases on the mane |
| `burnham-park` | lake edge, swan and rowing boats |
| `mines-view-park` | deck, railings, stairs |

For each:
- [ ] Rebuild with quads and closed solids, then `finish()`.
- [ ] `audit_meshes.py -- <slug> --strict` exits 0; the file validates; budgets hold.
- [ ] Four captures beside the reference photos. The owner approves or lists changes.
- [ ] Commit that landmark alone.

---

## 4d. Trees and water

### Task 8: Trees that aren't paper

**Files:** modify `model/blender/flora.py`, `model/flora.json`, `ModelLayer.ts`.

- [ ] **Step 1:** Add a third, closest version of each tree with 120 to 250 triangles, used within 150 m on full only. Today's near trees stay for 150 to 450 m. Without that limit, 2,679 plants at Session Road would pass 500,000 triangles alone.
- [ ] **Step 2:** Soften the blossom colours in `flora.json`: saturation down by about a third, checked against photos of African tulip and pink shower.
- [ ] **Step 3:** Street limits hold. Owner sees before and after. Commit.

### Task 9: Burnham Lake

**Files:** modify `model/blender/landmarks/burnham_park.py`, `ModelLayer.ts`.

- [ ] **Step 1:** Give the lake a stone edge that meets the ground, and split the water into a 2 m grid so Phase 6 can move it.
- [ ] **Step 2:** Water shader for `MAT_burnham_water`: sky colour at low angles, darker green looking down, and a sun glint on full. Still water here.
- [ ] **Step 3:** Compare with the owner's photos. Commit.

---

### Task 10: Close the phase

- [ ] Twelve views, speed readings, full gate, ledger entry, contract C2 (heroes ship normals), masterplan phase table.
- [ ] Ask the owner about the migration and the merge, separately.

**Done when:** the owner has approved each hero against its photos, byte limits hold, and streets still meet Phase 3's limits.
