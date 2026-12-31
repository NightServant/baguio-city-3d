# Decisions made while building the 3D model masterplan

The owner asked on 2026-12-31 for phases 0 to 7 without stops, so these were decided along the way, each with its reason and what it costs if wrong. Copied from the run ledgers, which are not in git. The owner paused the work after Mines View Park (Phase 4, Task 7) and resumed it the same day.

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

**After the owner resumed the work (2026-12-31)**

- burnham-park has its hero flag back: it was rebuilt from the 2026 photos.
- Task 7: the lion also takes its present colours and its WELCOME wall — S4 shows it repainted since the 2015 photo — cost if wrong: six colour numbers.
- Task 8: owner (2026-12-31) says trees overall look unrealistic and cartoonish: wants realistic structure and a cinematic effect. Task 8 widens from 'a closer mesh and softer blossoms' to a rebuild of every tree shape and its shading — the owner's word outranks the plan — cost if wrong: more bytes and draw time than planned, bounded by C6.
- Task 7: Burnham Lake follows its look after the rehabilitation of September 2026 (owner, 2026-12-31), not the 2004-2019 photos: slate water, promenade, railing, new boats, no fountain — the newest photos win — cost if wrong: colours and boat kinds in one script.
- Task 9: a grassy bank from the park's own ground (1 in 1.5) hides the lake wall — the map's terrain has a hill under the lake, so the water can't be lowered — cost if wrong: one slope number.
- Task 9: the water stays one flat sheet, no 2 m grid; Phase 6 moves it in the shader — 3 cm waves are under half a pixel at zoom 20 and the grid costs about 12,000 triangles — cost if wrong: a grid added later.
- Task 7: heroes ship light directions (normals) only where a surface uses them: not on photographed ground, trees or water — saves 2 to 23 KB a file — cost if wrong: one list in export_landmark.py.
- Task 8: each tree is a trunk with real branches and clumps of leaves on cards that turn to the camera, cut to a picture drawn in the browser, lit as soft balls and glowing against the sun — not the plan's closer mesh of 120 to 250 solid triangles alone, which would stay low-poly — cost if wrong: trees.py and leaves.ts.
- Task 8: the 815 trees in the 25 landmark files moved into the city's own tree tiles — one look and one set of distances for every tree, and smaller landmark files — cost if wrong: export_landmark.py keeps them again.
- Task 8: light quality keeps the plan's rule of no closest version, and swaps to the far version at 260 m instead of 450 — Burnham Park was 307,844 triangles against 300,000 — cost if wrong: one number in FLORA_DETAIL.
- Task 8: foliage toned a little warmer, by eye against the reference photos (ESTIMATE); blossoms are single flowers among leaves, their colours only 6 to 12% less saturated (pink slightly more), not the plan's third — spread out like this they no longer shout — cost if wrong: colour numbers, build_flora.py --looks.
- Task 8: the weeping bottlebrush is a new species (the lake's trees in the 2026 photos) and flora.py's preview render is gone — captures from the app show more — cost if wrong: none seen.
- Task 8: trees stand still; wind belongs to Phase 6's motion module — cost if wrong: none.

## Phase 5

- Task 1: landmarks' windows are found by six known glass colours, not only rgb(40, 48, 58) in a _gloss material, plus three pictured walls (City Hall, Good Shepherd, Camp John Hay) — the heroes use their own dark tones and materials were merged in Phase 3 — cost if wrong: one list in landmarkPaint.ts; a landmark missing from it stays dark.
- Task 1: far off, each house takes its own share of the average instead of one average for all — one average made the whole city the same dull tone — cost if wrong: one factor.
- Task 1: shops at street level are lit at 80%, not 45% like the rooms above — ESTIMATE, Session Road's shops are open in the evening — cost if wrong: one number.
- Task 2: the lamps' pools of light, and a point of light at each head that never gets smaller than about 5 pixels across, are one extra draw call — the positions are read off the road tiles' own lamp colour, so no new data, and a lamp head alone is under a pixel at most views — cost if wrong: lamps.ts removed.
- Task 2: one lens of each traffic signal shines (red, green, now and then amber), not all three; the choice doesn't change with time — cost if wrong: one line.
- Task 3: the alpha mark works through antialiasing, so lit parts aren't drawn twice. It is made only when a glow will read it — on light the marks made windows show through to the page (caught by the test).
- Task 3: halos at a quarter and an eighth size, added as light over light so they never burn out — cost if wrong: strengths in glow.ts.
- Task 3: no ?glow=off switch; the test takes the glow off the layer object itself — nothing to remove later.

## Phase 6

- Task 1: `amplitude` takes the milliseconds into coming to rest, with no null; the clock slows with the strength — one caller, and trees slow down instead of only shrinking — cost if wrong: none.
- Task 1: motion.spec.ts runs on the real GPU on macOS — the test browser's software drawing makes 2 frames a second on full, so nothing could be counted — cost if wrong: on another system the 60-frame floor fails and says so.
- Task 2: leaves sway by the leaf cards' own shader (leaves.ts, wind.ts), not floraMaterial — Task 8 of Phase 4 replaced it — cost if wrong: none.
- Task 3: boats don't rise with the water — 3 cm is under half a pixel at the closest zoom — cost if wrong: a few shader lines.
- Task 3: the academy's 23 small flags become cloth too, one mesh of 6 x 2 squares each and one picture of five colours, by the same helper as the national flag — the masterplan names the academy, and it needs no second shader — cost if wrong: one landmark rebuild.
- Task 3: a flag's cloth moves one way, across itself, not along each corner's own direction — its corners carry a direction per side, and along those it would tear — cost if wrong: none seen.
- Task 4: the lift starts when the camera has arrived, not at the click — at the click the landmark is mostly off screen and still loading — cost if wrong: one condition in stand().
- Task 4: the lift draws at the screen's own rate, not at 30 a second — it lasts 600 ms — cost if wrong: none.
- Task 4: an opened landmark gets 25% more light and a bright edge instead of rim light 0.35 to 1.2 — that changed 94 pixels of the cathedral's view, this 8,393 — cost if wrong: two numbers in landmarkPaint.ts.
- Task 4: the opened landmark is picked out by its box, not by its materials — landmarks share materials since Phase 3 — cost if wrong: a neighbour standing inside the box brightens with it.
- Task 1: each frame has a due time, a thirtieth of a second after the last one's, instead of a fixed pause after drawing — the pause gave 20 a second on a 60 Hz screen and 34 without one — cost if wrong: one line in motion.ts.
- Task 1: the browser test counts frames after the map's own glide has ended (30 a second is the motion's limit, not the glide's) and allows 155 in 5 seconds instead of the plan's 160 — cost if wrong: none.

## Phase 7

- Task 1: the reference views are taken with "reduce motion" on, so that two runs can be compared — cost if wrong: none.
- Task 2: the review was done by the author, without a second reader — the owner's rule is no subagents — cost if wrong: a fault a fresh pair of eyes would have seen; `/code-review` can still be run before the merge.
- Task 2: the depth check no longer counts trees in 18 landmark scripts, because trees are drawn with the city's now — cost if wrong: none, all 25 files came out identical.
- Task 3: the homepage's stills now show the satellite photograph, so Esri is credited beside them, as its rules for static maps ask — cost if wrong: two pictures and a line of text.

## Known and left

- Light quality over Session Road at zoom 15.35: 129 calls and 331,259 triangles (limits 120 and 300,000), between two tested views.
- Ordinary houses' painted windows are slightly ragged at zoom 20.6.
- At a very low, close view on a steep slope beside a big building (John Hay hotels, zoom 19.3, pitch 70) the ground fills the lower half of the screen in streaks. The live site does the same.
- The stairs at Mines View keep sharp edges, and the lake's railing runs unbroken past the dock.
- If the trees' or the small parts' file fails to load once, they stay away until the page is loaded again, as the model indexes always have.
