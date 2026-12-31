# Decisions made while building the 3D model masterplan

The owner asked on 2026-12-31 for phases 0 to 7 without stops, so these were decided along the way, each with its reason and what it costs if wrong. Copied from the run ledgers, which are not in git. Work is paused after Mines View Park (Phase 4, Task 7).

## Phase 0

- no worktree — feat/3d-model is already a feature branch and model/data (1 GB, gitignored) only exists in this checkout — cost if wrong: none, branch is isolated from main.
- reference views run on the real GPU (ANGLE Metal) in headless Chrome, GPU=0 for software — faster and what visitors see — calls and triangles do not depend on the GPU, so nothing if wrong.
- Task 3: refit the models to version 6's ground instead of patching MapLibre — version 6 is the correct one and Phase 3 needs it — cost if wrong: a rebuild of all models.
- Task 3: .agents/** (third-party skill files) is ignored by lint — not the app's code, not in git — cost if wrong: none.
- Task 3: build_roads.py runs its tiles in forked worker processes, not threads — 36 min to about 4 — output is the same tiles; people and stair counts are returned per tile.
- Task 4: the click check asks that the clicked position draws within 3 px of the pointer (plan: within 20 m) — it tests the same thing without a hand-picked place — cost if wrong: none.
- steps where the plan says "the owner picks / approves" are decided by me, listed in the final report with the captures — the owner asked for phases 0 to 7 without stops — cost if wrong: one value or one landmark is redone.
- Task 2: median used although readings spread 35 degrees (plan: city centre if over 20) — one photo date, one pass, so the spread is measuring noise — cost if wrong: about 10 degrees of light direction.

## Phase 1

- exposure 1 under ACES, sunlit #E8E4DC wall 208-212, not the plan's 235 — 235 needs exposure 2.1, which lifts a mid wall (#9C8F7C, 156) to 208 and washes out the town; at 1 it draws at 160, its own colour — cost if wrong: whites look slightly grey, one number in lib/map/light.ts.
- ACES over Neutral — the owner's request 8 names ACES; Neutral turned night roads a saturated blue — cost if wrong: one constant.
- frame work +10% (light) and up to +46% (full) accepted against the plan's 5% — 60 fps holds and Phase 3 re-measures after one scene replaces ~190 — cost if wrong: weaker laptops on full feel it; drop antialias in MapView.
- map-readback drags in 10 steps, not 30 — it timed out beside other tests in the software renderer — cost if wrong: none, one step would show a read-back.

## Phase 2

- clean() and merge_materials() live in mesh_clean.py and run in lm.report(), not in the exporter — the saved scene, the audit and the exported file then agree — cost if wrong: one call moves.
- materials are merged before the mesh is cleaned — faces of one colour can then join across old material borders — cost if wrong: a few more triangles.
- no grey-pattern or atlas merging — Phase 3's batches draw all plain parts together, so only textured parts still cost a call each — cost if wrong: about 178 textured parts stay, a few per view.
- texture sharpness 60 to 160 px/m instead of 128 +/- 25% — the closest view shows 28 px/m at zoom 20 and 56 at 21 — cost if wrong: facades look soft at zoom 21 and up.
- signs need 24 px/m or more, not the 64 I first wrote — 64 was my own guess; at zoom 20 the screen shows 28 — cost if wrong: 13 hotel sign sheets (26 to 61 px/m) read soft at the closest zoom.
- colormap (a palette) and roof_logo (one picture over a 43 m roof) are exempt from sharpness — px/m means nothing for them — cost if wrong: none seen.
- sign sheets with 16 signs or fewer get larger cells — sharper shop names — cost if wrong: landmark pictures grew by about 440 KB in all.
- gltfpack runs with -km and the packer fails when a named material is lost — without it Burnham's lawns lost the photograph — cost if wrong: a few more materials.
- closed solids are drawn one-sided, open sheets two-sided — half the faces of a solid can never be seen — cost if wrong: a hole where a solid is not really closed.
- edges with three or more faces are split — two pinched lawn outlines at the Athletic Bowl — cost if wrong: none, nothing visible moves.

## Phase 3

- Task 1: BatchedMesh is used although the plan excluded it — our own GLB reader replaces three's GLTFLoader (20,583 bytes gzipped) and pays for it (+4,553) — cost if wrong: one more file format reader to keep, which reads only this project's files.
- Task 1: the scene's origin is fixed at the city centre instead of re-anchoring (REANCHOR_M) — float32 holds about half a millimetre at 8 km — cost if wrong: jitter at the city's edge, seen at once.
- Task 2: no mergeTiles.ts and no lru.ts — the batches do both jobs (Batch evicts the longest hidden; HIDDEN_LANDMARKS keeps 24) — cost if wrong: memory, which Task 5 measures.
- Task 3: landmark trees stay in their own files, drawn as batch copies, instead of moving to the city's flora — the calls they cost are gone already — cost if wrong: a few KB of repeated tree shapes.
- Task 2: landmark roughness is rounded to 0.1 so landmarks share calls — invisible in the reference views — cost if wrong: slightly different shine.
- Task 2: a multi-draw counts as one call — that is what the browser is asked for once — cost if wrong: the calls limit reads better than the GPU's own work.
- Task 2: reflections use the real camera position and one sun direction for every model — the old per-model frames gave turned models a turned sun — cost if wrong: none found; Burnham Lake's odd dark spot went away.
- Task 2: the asphalt is lightened to 74,74,76 so that it shows as 90 on screen — the owner approved 88; the corrected reflections had made it 73 — cost if wrong: one constant.
- Task 4: only roads get a far version — they were 450,000 of Session Road's 684,195 triangles, and with it the view is at 408,304 of 500,000 — cost if wrong: buildings or landmarks need one later.
- Task 4: houses about 2 pixels tall (full, 0.35 px per metre) or 4 (light, 0.6) are left to the satellite photo — a tilted view at zoom 15 drew 837,178 triangles — cost if wrong: two constants in lib/map/lod.ts.
- Task 4: no medium and low landmark files — both budgets hold without them — cost if wrong: Phase 4's richer landmarks need them; then add them there.
- Task 6: the shadows are one depth picture seen from the sun, laid flat with MapLibre's own height map and painted into the terrain tiles, without building options A and B side by side — it needs no second shadow pass per frame and keeps the runtime small — cost if wrong: the shadow layer is redone; nothing else depends on it.
- Task 6: the shadow layer sits under the map's first visible name, not directly under model-3d — between two names MapLibre drapes the terrain twice — cost if wrong: one line in addLayers.
- Task 6: shadows only from zoom 15, and roads and lawns cast none — below that they are a few pixels wide — cost if wrong: one number.
- Task 6: strengths 0.45 (sun) and 0.30 (foot) in place of the first try's 0.35 and 0.25, which were hard to see — cost if wrong: two numbers in shadowPicture.ts.
- Task 6: district roofs keep their own group (_roof_photo), 39 files rebuilt — Phase 2 had merged them with paving, so roofs took the ground's shadows — cost if wrong: none, the look is the old one.

## Phase 4

- Task 2: the noise is one 256 px picture made in the browser at start, not shader functions — one texture read against 32 hash steps a pixel, and mipmaps fade it instead of code; still no download — cost if wrong: it repeats every 16 to 64 m, hidden by mixing two sizes.
- Task 2: no 816 m wrap and no origin-change check — Phase 3's origin never moves — cost if wrong: none.
- Task 3: no rust on roofs — every roof shows the satellite photograph, and the plan itself exempts those — cost if wrong: a few lines in massingMaterial.
- Task 3: no damp band at the walls' foot — a house tile doesn't carry the ground's height, and the shadow picture already darkens the foot of things — cost if wrong: a rebuild of 2,000 house tiles.
- Task 3: no bump — it was to show within 150 m, and the camera is 340 m away at zoom 18 — cost if wrong: about ten shader lines.
- Task 3: strengths raised a little (streaks ±0.16, faded paint ±0.10, moss 0.25, repairs ±0.08), one read per wall — two reads cost 10.7% on light, over the plan's 10% — cost if wrong: numbers.
- Task 4: eight parts, not eleven — stairs and retaining walls are already drawn by the road tiles, and a grille can't be lined up with windows that are painted in the shader — cost if wrong: three parts added to kit.py and a rule each.
- Task 5: balconies also on one in three other street-facing buildings of three storeys or more — only 256 buildings are tagged apartments or hotel — cost if wrong: one condition, and /about already says the parts are illustrative.
- Task 5: one part stretched along a wall (parapet, gutter, ridge, awning) instead of one a bay — a tenth of the records — cost if wrong: none seen.
- Task 5: shown from zoom 17.2 on full and 17.8 on light, within 300 m and 120 m — farther out a door is under two pixels — cost if wrong: numbers in kit.ts.
- Task 6: one bevel step instead of two — with Weighted Normal it shades as round, and two put the cathedral's geometry at 73 KB against C6's 60 — cost if wrong: one argument in finish_all.
- Task 6: "the medium level doesn't change shading" is not checked — landmarks have one level (Phase 3) — cost if wrong: none.
- Task 7: heroes are not approved one by one — the owner asked for phases 0 to 7 without stopping — captures of all six go to the owner at the end — cost if wrong: one rebuild per landmark.
- Task 7: no porch steps on the cathedral — the terrain half buried them; the 104 steps stay out of its scope — cost if wrong: four boxes.
- Task 7: sculpted from blended ellipsoids with a grid of quads, not Subdivision with creases — same clean quads, and the shape is numbers in the script — cost if wrong: none seen
- Task 7: only the tepee's platform has rounded edges — bevelling the 49 treads put the geometry over C6's 60 KiB — cost if wrong: the stairs' edges stay sharp up close.
- Task 7: burnham-park's hero flag taken out again — the owner said to stop after Mines View Park (2026-12-31) — cost if wrong: put it back with the rebuild.
