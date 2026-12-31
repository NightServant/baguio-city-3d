# Baguio 3D Model Improvement: Masterplan

> **Status: approved by the owner on 2026-12-30. Phases 0 to 6 are done (2026-12-31); going live, Phase 7, waits for the owner.** Each phase has its own plan file, listed in section 4. Work runs inline, with no subagents (owner rule, 2026-10-05).

**Goal:** make the 3D city look closer to Google Earth (the owner's direction, 2026-10-07): grounded, lit by a believable sun, with depth, richer surfaces and living details, while staying smooth on an ordinary laptop or tablet.

**Owner's answers, 2026-12-30:** phones get a flat 2D map and no 3D at all, because of the frame drops (built the same day, `lib/map/flat.ts`); no 3D-printable files. So this plan is for larger screens only. Approach B and the phase order are approved, MapLibre 6 comes in Phase 0, and there is no photo mode, so no chromatic aberration.

**Covers:** the owner's 10 requests of 2026-12-30, each mapped to a phase in section 3.

**Builds on:** the contract `2026-10-01-baguio-3d-model-contract.md` (C1 to C10). Section 7 lists the contract lines this plan would change.

---

## 1. Where the model stands today

Measured 2026-12-30 on `9fb5ae6`, read-only. The source is in the last column.

| Finding | Number | How measured |
|---|---|---|
| Street views are heavy | Session Road, zoom 16.5: 433 draw calls, 819,656 triangles. Burnham, zoom 17: 469 calls, 830,691 triangles | `map_shot.mjs` on the dev server, 1280 × 800 |
| The default view is light | 19 calls, 117,660 triangles | same |
| Landmarks and districts make most of the calls | Session Road: 331 of 506 loaded meshes. Roads 91, massing 69, flora 15 | meshes per category, before off-screen ones are skipped |
| Roads and massing make most of the triangles | Session Road: roads 393,510, massing 246,393, of 916,159 loaded | same |
| Every model is its own scene | 190 scenes drawn one after another at Session Road, each with its own two lights | same; `ModelLayer.ts:412-418` |
| Meshes are mostly sound | 2 non-manifold edges, and no neighbouring faces wound opposite ways, in 186,157 faces. Whether closed solids face outward was not tested | headless Blender over all 68 landmark collections |
| But untidy | 206,521 vertices within 1 mm of another (of 413,919), 4,398 loose, 17 zero-area faces, 1,203 n-gons | same |
| Topology mix | 55% quads, 44% triangles, 1% n-gons | same |
| No modifiers in use | 0 on 4,963 objects | same |
| Texel density varies | roofs 215 to 256 px/m, walls 64 to 128, hotel facades about 78, fields 25 to 32, many signs 16 to 45 | same |
| Materials are colour only | 178 colour textures; no normal, roughness, occlusion or emissive maps | all 67 landmark GLBs |
| 478 of 482 materials are double-sided | twice the surface to shade, and trouble for shadows | same |
| 3D runtime is almost full | 174.7 of 180 KiB (178,859 bytes gzipped, 696,640 decoded) | `gzip -9` on the 2026-12-30 production build |
| Phones no longer draw it | the Realme 10 4G dropped frames, so phones moved to a flat map on 2026-12-30 | owner; `lib/map/flat.ts` |
| Laptop speed is measured, tablet speed is not | 60 fps while dragging at the default view, Session Road and the cathedral (Apple M4, 2026-12-31); no tablet or older laptop was at hand | `model/scripts/frame_time.mjs` |

What the screenshots show, in order of how much they hurt:

1. **Nothing casts a shadow**, so buildings and trees look pasted onto the photograph.
2. **The sun is on the wrong side.** Shadows in the satellite photo around SM fall to the northwest, so its sun is in the southeast. The models' sun is in the west-southwest (`ModelLayer.ts:417`).
3. **Both lights are plain white**, so sunlit and shaded walls differ only in brightness.
4. **Models get no haze.** MapLibre fogs the ground at steep pitch, but the models stay crisp to the horizon.
5. **Edges are jagged.** `antialias: true` at `ModelLayer.ts:344` does nothing, because MapLibre created the canvas without it.
6. **Trees read as paper shards**: 14 to 68 triangles each, with bright orange and pink blossom.
7. **Burnham Lake is a flat blue slab.**
8. **Every ordinary wall has the same window grid.**

## 2. Approaches considered

| | A. Every effect, everywhere | **B. Two quality levels (approved)** | C. Buy photoreal tiles |
|---|---|---|---|
| What | All 10 requests at full strength for everyone | Cheap improvements on every 3D screen; costly ones only on capable devices, near the camera | Google Photorealistic 3D Tiles or similar |
| Look | Best on a gaming PC | Close to A on a laptop, clearly better than today on a weak one | Best overall |
| Cost | Tablets and older laptops get slow | More care per feature: each has an off switch | An API key, billing and terms; most of the Blender work is retired |
| Verdict | Rejected: fails the speed gate | **Chosen by the owner, 2026-12-30** | Rejected: the owner has not taken a keyed service (2026-10-07) |

Three kinds of device follow: phones (2D, no model), **light** (tablets and weak laptops) and **full**. Phones are split off already, in `lib/map/flat.ts`. The light and full split has to be built again: the old one only caught phones, so it was removed with them.

**One conflict to know about.** Some requests come from product-viewer work (studio lighting, chromatic aberration, hover ripples), while this map aims at Google Earth. The plan gives the *city* natural daylight, and saves the *studio* look for the landmark a visitor has opened.

## 3. The 10 requests

| # | Request | What exists | What the plan does | Phase |
|---|---|---|---|---|
| 1 | Quad topology | 55% quads, nearly manifold | Quads and closed solids become the rule for hero landmarks, the only meshes that get bevelled or subdivided. Draped ground and roofs stay triangulated: GPUs draw triangles, so visitors would see no change | 2, 4 |
| 2 | Modifier stacks | none | `lm.finish()` adds Bevel, Subdivision (organic shapes only), then Weighted Normal last | 4 |
| 3 | Modular parts | box, gable, hip and arch helpers; balconies and tanks are baked into each building | One shared Baguio parts kit, corner pivots, 0.1 m grid, instanced across the city like the trees | 4 |
| 4 | Mesh cleanup | the packer welds and compresses | `lm.clean()` before every export, and an audit script that fails the build | 2 |
| 5 | UVs and texel density | box-mapped at fixed scales; 10× spread | One density per surface class, checked by the audit | 2 |
| 6 | Procedural PBR shaders | shader windows, roof ribs, five road scans; no roughness or bump | World-anchored noise in GLSL for roughness, bump, grime, rust and edge wear. Ships no textures | 4 |
| 7 | Three-point light and fog | two white lights, ground-only fog | Warm sun key matched to the photo, cool sky fill, soft rim, matching haze; the studio version for the opened landmark | 1, 3 |
| 8 | Post-processing | none | ACES on the lit models; selective glow for the night city. No chromatic aberration (owner, 2026-12-30) | 1, 5 |
| 9 | Vertex displacement | none | Wind in trees, ripples on Burnham Lake, flags, a lift on the opened landmark | 6 |
| 10 | LOD variants | near and far for massing and trees; one level for roads and landmarks | High, medium and low for landmarks, near and far for roads, swapped by size on screen | 3 |

**What became of each (2026-12-31):**

| # | Request | Outcome |
|---|---|---|
| 1 | Quad topology | Done where it shows: the six hero landmarks are built from clean quads, and the audit fails the build on loose or broken faces |
| 2 | Modifier stacks | Done: bevel and weighted normals on the heroes. Subdivision was not needed, as the lion and the trees are built smooth |
| 3 | Modular parts | Done: eight shared parts on ordinary houses, not eleven |
| 4 | Mesh cleanup | Done for every landmark |
| 5 | UVs and texel density | Done: one sharpness for the whole city, checked by the audit |
| 6 | Procedural shaders | Changed: weathered walls, patched asphalt and moss. No bump, roof rust or damp band: the first can't be seen from the map's distance, roofs show the photograph, and shadows already darken the foot of walls |
| 7 | Three-point light and fog | Done: the photograph's own sun, sky and rim, and haze on the models |
| 8 | Post-processing | Done: ACES and a selective night glow. Chromatic aberration dropped by the owner |
| 9 | Vertex displacement | Done: wind, ripples, flags, and a lift on the opened landmark |
| 10 | LOD variants | Changed: trees, houses and roads have them. Landmarks have one level, because the street limits hold without more |

## 4. Phases

Each phase ends in something that can ship. The biggest visible gains for the least work come first. The plan files hold the tasks, tests and exact values; where one differs from the summary below, the plan file is right.

| Phase | Plan file | Size | Status |
|---|---|---|---|
| 0 | [Baseline](2026-12-30-baguio-3d-model-phase-0-baseline.md) | small | done 2026-12-31 |
| 1 | [Light and air](2026-12-30-baguio-3d-model-phase-1-light-and-air.md) | small | done 2026-12-31 |
| 2 | [Clean meshes](2026-12-30-baguio-3d-model-phase-2-clean-meshes.md) | medium | done 2026-12-31 |
| 3 | [One scene, detail levels, shadows](2026-12-30-baguio-3d-model-phase-3-one-scene.md) | large | done 2026-12-31 |
| 4 | [Surfaces, parts kit, heroes](2026-12-30-baguio-3d-model-phase-4-surfaces-and-heroes.md) | large | done 2026-12-31 |
| 5 | [Night glow](2026-12-30-baguio-3d-model-phase-5-glow.md) | medium | done 2026-12-31 |
| 6 | [Motion](2026-12-30-baguio-3d-model-phase-6-motion.md) | medium | done 2026-12-31 |
| 7 | [Release](2026-12-30-baguio-3d-model-phase-7-release.md) | small | measured and reviewed 2026-12-31; going live waits for the owner |

```
0 Baseline ─> 1 Light and air ─> 2 Clean meshes ─> 3 One scene, LOD, shadows ─┬─> 4 Surfaces, kit, heroes ─┐
                                                                             ├─> 5 Night glow ────────────┼─> 7 Release
                                                                             └─> 6 Motion ────────────────┘
```

### Phase 0. Baseline (small)

- **Speed reading:** run `model/scripts/fps-probe.js` on a laptop, and on a tablet if the owner has one, at the default view, Session Road and the cathedral. Without it, "faster" or "slower" is a guess.
- **Light and full:** decide the split from those readings.
- **Reference views:** six fixed cameras, day and night, with a screenshot, draw calls and triangles for each. Every phase is compared against these.
- **Audit script:** today's one-off mesh audit becomes `model/blender/audit_meshes.py`.
- **MapLibre 5.24 → 6 (approved):** version 6.4.1 or later, because 6.0.0 to 6.4.0 have the same critical flaw that 5.24.1 fixed. Phases 1, 3 and 5 depend on MapLibre internals, so upgrading later means checking them twice, and Phase 3's ground shadows need a feature added in 6.13.
- **Re-measure the 3D runtime** on a production build.

**Done when:** all readings are in the ledger, and the full test run passes on MapLibre 6.

### Phase 1. Light and air (small; requests 7 and part of 8)

No model is rebuilt. This is the best value in the plan.

- **Sun:** measure its direction and height from photo shadows at several places across the city, since the mosaic may mix dates. Set the model sun to match.
- **Three lights, adapted for outdoors:**
  - key: the sun, warm;
  - fill: the sky, cool from above, with a green-brown bounce from below;
  - rim: a faint light from behind the view, to separate roofs from the ground.
- **Haze:** models use MapLibre's own ground-fog formula and the colours in `applySky`, so buildings and ground fade together. MapLibre starts fog above 60° pitch, and the models follow it.
- **ACES Filmic:** applied to lit surfaces only. Roofs and lawns that show the satellite photo skip it, or they would stop matching the ground. Exposure is set so a white wall stays white. ACES is compared side by side with three's Neutral curve, which shifts colours less, and the owner picks.
- **Smooth edges:** request antialiasing when MapLibre creates the canvas, on the full profile only.
- **Night:** a cool moon key and a dim blue fill replace today's "same light at 45%".

**Done when:** the owner prefers the new day and night captures, draw calls are unchanged, and the speed reading is no worse than Phase 0's.

### Phase 2. Clean meshes, fewer materials (medium; requests 4, 5, part of 1)

This phase should look identical. It makes phases 3 and 4 possible.

- **`lm.clean()`** before every export:
  - weld vertices within 1 mm, per object and material, keeping UV seams;
  - delete loose and zero-area geometry;
  - turn faces outward;
  - dissolve needless edges on flat faces, never across a UV seam or material border.
- **Expect small byte savings from welding.** The packer already merges identical vertices. The real gain is geometry that can be bevelled, simplified and shadowed.
- **Single-sided materials** where a solid is closed.
- **Merged materials:** untextured parts of a landmark share one or two vertex-coloured materials. Repeating patterns stay separate small textures, tinted by vertex colour, because a texture inside an atlas can't repeat. Signs and facades share one atlas.
  - ESTIMATE from the files: 583 draw calls across all landmarks fall to between 250 and 300. The range depends on keeping the photo-ground materials separate.
  - 116 of those are trees and props, which Phase 3 removes.
- **Texel density by class.** At zoom 20 a 2× screen shows about 28 px/m, and at zoom 21 about 56, so more than 128 px/m is wasted.

| Class | Target (px/m) | Today |
|---|---|---|
| Walls, roofs, facades | 128 | 64 to 256 |
| Paving, stone | 64 to 128 | 36 to 128 |
| Fields, lawns, car parks | 32 | 25 to 64 |
| Signs people read | at least 64 | 16 to 67 |

- **Island margins:** at least 4 px in the atlases, so colours don't bleed at a distance.

**Done when:** the audit reports 0 loose, 0 zero-area and 0 non-manifold; every GLB validates; densities are within 25% of target; and the six views match Phase 1's.

### Phase 3. One scene, LOD, real shadows (large; request 10)

- **One scene:** draw everything in metres around a point near the view centre, as the trees already do. This replaces 190 scenes with one set of lights, and it is what makes shadows possible.
- **Fewer, larger tiles:** merge road and massing tiles after loading, with a small function of our own. Three's `BatchedMesh` does this too, but it is about 4.9 KB minified and compressed, and only about 5 KiB of budget is left.
- **Shared trees and props:** landmark trees join the city's tree instances.
- **Landmark levels.** A first test with `gltfpack` on five landmarks:

| Landmark | High (today) | Medium (`-si 0.5`) | Low (`-si 0.2 -sa`) |
|---|---|---|---|
| Cathedral | 3,255 triangles, 34.7 KB | 2,047, 30.5 KB | 1,120, 23.3 KB |
| Burnham Park | 8,133, 54.2 KB | 4,180, 46.6 KB | 1,896, 36.9 KB |
| SM City | 12,030, 82.5 KB | 6,546, 71.7 KB | 2,113, 51.8 KB |
| Session Road buildings 2 | 5,531, 113.8 KB | 2,901, 105.0 KB | 1,189, 94.1 KB |
| Lion's Head | 992, 17.9 KB | 722, 16.9 KB | 614, 15.6 KB |

  - Triangles fall 38 to 82% at the low level, but bytes only 13 to 37%. So the low level also drops textures and keeps average colours.
  - How the low level looks has not been judged yet. `-sa` ignores quality, so each one is reviewed at its real distance.
- **Road levels:** near stays as it is; far keeps asphalt and sidewalks, and drops markings, poles and signs.
- **City massing:** the high level is today's near tiles plus Phase 4's kit parts, medium is today's near tiles, and low is today's far tiles.
- **Swapping:** by size on screen, not raw distance, with a 15% buffer so models don't flicker between levels. The low level loads first, so a slow link shows something sooner.
- **Memory:** drop the least recently used models (flagged at `ModelLayer.ts:611-612`).
- **Shadows, full profile:**
  - one sun shadow map around the view, redrawn only when the content changes, since the sun is fixed;
  - soft and partly transparent, because the photograph already contains real shadows.
- **Shadows, every device:** soft darkening where walls meet the ground, kept in the same shadow picture. This replaces the earlier idea of baking it into every building, so no tile is rebuilt.

**How shadows reach the ground:** MapLibre draws the terrain, not three.js. Since 6.13 a custom layer can paint into the terrain's own tiles (`renderToTerrainTile`, still marked experimental). A short test build compares a flat shadow picture painted that way with three's shadow map before either is built properly.

**Done when:** street views meet the targets in section 5, no level swap is noticeable along a recorded camera path, and context-loss recovery still passes.

### Phase 4. Surfaces, parts kit, hero landmarks (large; requests 6, 3, 2, 1)

**4a. Procedural surfaces.** Multi-scale noise (Voronoi and layered fractal noise) in the existing shaders, fixed to world position so nothing swims:
- rust and faded paint on metal roofs, streaks under windows, damp at wall bases, patched asphalt, moss on stone;
- roughness variation, so glass, metal and plaster catch the sun differently;
- fine bump up close, fading out before it can shimmer;
- edge wear on landmarks, from a mask baked into vertex colours.

Two facts shape this:
- Blender 4.5.2 has no Musgrave node. Its Noise node now offers the same fractal types.
- Blender shader nodes don't survive glTF export, so the map version is written in GLSL. Blender's version is only for baking and stills.

**4b. The Baguio parts kit** (`model/blender/kit.py`):
- *Parts:* window with grille, door, balcony, parapet cap, awning, gutter, ridge cap, water tank, stair flight, retaining-wall panel, utility pole.
- *Rules:* pivot at the lower-left back corner, 0.1 m grid, and one 3.2 m storey. The bay is 3.0 m in the massing shader but 3.4 m in the districts, so one value is chosen first.
- *Delivery:* one small file of parts plus compact placement records, the format the trees use. Thousands of parts cost about one draw call per part type.
- *Honesty:* parts on ordinary houses are illustrative. `/about` already calls the massing plausible, not measured, and gains a line saying so for details.

**4c. Hero landmarks.** Cathedral, The Mansion, City Hall, Lion's Head, Burnham Lake and its boats, and the Mines View deck:
- *Hard surfaces:* Bevel (by angle), then Weighted Normal.
- *Organic shapes* (Lion's Head, statues, swan boats): support loops or creases, Subdivision, then Weighted Normal. Weighted Normal always goes last, because later modifiers undo it.
- *Bevels only where they show:* one CSS pixel is 14 cm at zoom 19 and 7 cm at zoom 20. Bevels under about 15 cm are skipped.
- *Normals ship for heroes only.* The exporter strips them today (`export_landmark.py:15`), which would throw the bevel shading away. They took the cathedral from 27.2 to 41.4 KB when measured on 2 October, inside the 60 KiB geometry cap.

**4d. Trees and water:**
- near trees at roughly 120 to 250 triangles, with softer blossom colours;
- a proper shoreline and water surface for the lake.

**Done when:** the owner approves each hero against its reference photos, byte caps hold, and street views still meet section 5.

### Phase 5. Night glow (medium; request 8)

- **Night city:** some windows light up, chosen by the per-window random value the shader already has, along with street lamps, signals and hotel signs. No extra bytes.
- **Selective glow:** only those parts bloom, at half resolution. The first method to test marks glowing pixels in the canvas's alpha channel, which avoids drawing the city twice.
- **Our own small pass.** Three's composer, bloom and output passes are about 4.0 KB minified and compressed. That alone would use up most of the runtime's last 5 KiB, before the shaders they import and everything else in this plan.
- **Chromatic aberration:** not built (owner, 2026-12-30). It smears place names.
- **Light profile:** lit windows and lamps, no bloom.

**Done when:** the owner approves the night captures, labels stay sharp, and day frame time is unchanged.

### Phase 6. Motion (medium; request 9)

- **Wind:** trees sway from a cheap 3D noise in the vertex shader, more at the top, each with its own phase.
- **Water:** ripples on Burnham Lake, with normals computed from the same wave function.
- **Flags:** at City Hall and the PMA.
- **Opened landmark:** a brief lift and rim light when its sheet opens.
- **Lighting stays correct** on flat-shaded models, because their normals already come from the displaced surface, per pixel.

**The cost to respect:** MapLibre draws only when something changes. Any motion forces the whole map to redraw every frame, terrain included. So motion:
- runs only on the full profile, at zoom 17 or closer, in a visible tab;
- is capped at 30 fps and stops about 20 seconds after the last interaction (ESTIMATE);
- never runs under `prefers-reduced-motion`.

**Done when:** an idle map uses no GPU after the pause, and the reduced-motion test passes.

### Phase 7. Release (small)

- Full unit, e2e and GLB validation runs, and the speed reading again.
- Contract, ledger and `/about` updated.
- The mesh-URL migration and the merge, each on the owner's word.

## 5. Budgets and targets

Every C6 budget stays as it is. This plan adds targets for street views, which have none today.

| | Today | Full profile | Light profile (tablets, weak laptops) |
|---|---|---|---|
| Street view draw calls | 433 to 469 | ≤ 200 | ≤ 120 |
| Street view triangles | about 820,000 to 831,000 | ≤ 500,000 | ≤ 300,000 |
| Default view | 19 calls, 117,660 triangles | ≤ 100 calls, ≤ 500,000 (C6) | same |
| 3D runtime | 174.7 KiB | ≤ 180 KiB (C6) | same |
| Session download | 8.79 MB for a cathedral visit | ≤ 10 MiB (C6) | same |
| Frame rate | 60 fps (Apple M4), tablets unmeasured | 60 fps on a laptop | ≥ 30 fps |

The street targets are ESTIMATES until Phase 0's speed reading. Phones draw none of this.

**Tightest limit: the runtime's last 5 KiB.** If the effects don't fit, they move to a separate file that only the full profile loads. That would still need the owner's yes, because C6 counts all 3D code.

## 6. What each device gets

Phones: the flat 2D map, with places, routes and fares. None of the features below.

| Feature | Light (tablets, weak laptops) | Full |
|---|---|---|
| Matched sun, warm and cool light, haze, ACES | yes | yes |
| Soft darkening round buildings | yes | yes |
| Clean meshes, LOD, one scene | yes, swapping sooner | yes |
| Parts kit | nearest buildings only | yes |
| Procedural surfaces | colour variation only | with roughness and bump |
| Lit windows and lamps at night | yes | yes |
| Antialiasing, sun shadows, bloom, motion | no | yes |

A `?quality=` switch for comparing the two comes back with the split; the old one went with the phone profile.

## 7. Contract changes to approve

- **C2:** hero landmarks may ship normals.
- **C2, C4:** landmarks may have up to three files, one per level, and the index lists them.
- **C5:** one shared scene around a moving origin replaces a matrix per model.
- **C6:** the street-view targets in section 5 are added. The "≥ 30 fps on a Galaxy A51-class phone" line no longer applies, since phones draw no 3D; it becomes ≥ 30 fps on the light profile. No other budget changes.

## 8. Out of scope

- An all-quad rebuild of the whole city, which visitors would not see.
- New landmarks, new data sources or keyed map services.
- A separate studio-viewer page.
- 3D on phones, 3D-printable files, a photo mode and chromatic aberration (owner, 2026-12-30).

## 9. Risks

| Risk | Answer |
|---|---|
| Tablets and older laptops get slower | Phase 0's reading is the gate for every phase; costly effects are full profile only |
| Our shadows clash with the photo's own | The sun is matched first, and shadows stay soft |
| Rebuilding drifts the look or position of approved landmarks | Six-view comparison each phase; the 1 m placement tests stay |
| Rebuilds are slow (the roads alone take about 36 minutes) | Changes are batched per phase, one Blender job at a time |
| Repository growth from new GLBs | 84 MB in `public/models` today; if it passes about 150 MB (ESTIMATE), move to Vercel Blob, as C4 allows |

## 10. Decisions by the owner

All answered on 2026-12-30:

| Question | Answer |
|---|---|
| 3D on phones | No: a flat 2D map only, so no Realme 10 reading is needed |
| 3D-printable files | No |
| Direction and phase order | Approach B, in the order above |
| MapLibre 6 | Yes, in Phase 0 |
| Photo mode with chromatic aberration | No |

Starting a phase, applying a migration, and merging to `main` each still need the owner's word.

## 11. Rules every phase follows

**Working**
- Inline, no subagents. One Blender job on `baguio.blend` at a time. A build expected to pass 2 minutes runs in the background.
- Read the matching guide in `node_modules/next/dist/docs/` before writing Next.js code. `next dev` rewrites `AGENTS.md`: restore it with `git checkout -- AGENTS.md`.
- No new npm dependency. Three's extra modules count against the runtime budget.
- Before starting a phase, read the ledger entry of the one before and correct this phase's numbers.

**Truth**
- Every number is measured, cited or labelled ESTIMATE.
- Budgets (contract C6) change only on the owner's word. A missed limit is reported, not moved.
- Text with "3D" in it goes through `components/site/Text3D.tsx`. Phones stay flat.

**The full gate**, on a production build; every part must exit 0. First, side by side:

```bash
npx tsc --noEmit
```
```bash
npm run lint
```
```bash
npx vitest run
```
```bash
NEXT_DIST_DIR=.next-e2e NEXT_PUBLIC_CONTACT_EMAIL=hello@example.test NEXT_PUBLIC_SITE_URL=http://localhost:3100 npm run build
```

Then serve that build and run both browser suites at the same time:

```bash
NEXT_DIST_DIR=.next-e2e npx next start -p 3100
```
```bash
E2E_BASE_URL=http://localhost:3100 npx playwright test --project=desktop --output=test-results/desktop
```
```bash
E2E_BASE_URL=http://localhost:3100 npx playwright test --project=mobile --output=test-results/mobile
```

**Committing**
- Branch `feat/3d-model`. Stage exact paths, and look at `git status --short` first.
- `main` is live: a push there deploys. `vercel.json` turns off previews of `feat/3d-model`, so a push to the branch builds nothing; check the production deployment.
- No secrets, and no personal email address, in any file, commit or request.
- The ledger is `2026-09-24-ledger.md`.
