# Baguio 3D Model, Phase 3: One Scene, Detail Levels, Shadows Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans, inline. No subagents (owner, 2026-10-05). Steps use checkbox (`- [ ]`) syntax.

**Status:** done 2026-12-31. **Needs:** [Phase 2](2026-12-30-baguio-3d-model-phase-2-clean-meshes.md). **Next:** Phases [4](2026-12-30-baguio-3d-model-phase-4-surfaces-and-heroes.md), [5](2026-12-30-baguio-3d-model-phase-5-glow.md) and [6](2026-12-30-baguio-3d-model-phase-6-motion.md), in any order.

**Goal:** halve the work of drawing a street, and give buildings and trees shadows on the ground.

**Architecture:** today each of about 190 models is its own small scene with its own lights. This phase puts them in one scene, in metres around a point near the view. That allows merged tiles, detail levels, and one shared shadow picture that both the terrain and the roads read.

**Tech stack:** MapLibre GL 6 (`renderToTerrainTile`, experimental), three 0.186, gltfpack 1.3.0, Python through `uv run`.

**Spec:** [masterplan](2026-12-30-baguio-3d-model-masterplan.md), request 10 and part of 7; contract C2, C4, C5.

## Global constraints

- The rules in masterplan section 11 apply.
- Street views: ≤ 200 draw calls and ≤ 500,000 triangles on full; ≤ 120 and ≤ 300,000 on light (ESTIMATES until Phase 0's readings confirm them).
- 3D runtime ≤ 180 KiB gzipped. three's `BatchedMesh` is not used: it alone costs about 4.9 KB.
- Session download ≤ 10 MiB. Default view ≤ 1 MiB. Tile ≤ 100 KiB.
- Moving a model from its own scene to the shared one shifts it by less than 1 cm.

## What changed since the masterplan

The masterplan's biggest unknown was that MapLibre draws the ground, so our shadows couldn't fall on it. **MapLibre 6.13 added a way:** a custom layer with `renderToTerrainTile` paints into the terrain's own tiles, which MapLibre then keeps until told otherwise. Two details shape the design:
- That method is called *instead of* `render`, so shadows need a second layer of their own, under the models.
- Roads and parks are our own meshes lying on top of the ground, so they hide what is painted there. They must read the same shadow picture.

## Review focus

1. **Panning a long way** without reloading: models near the edge must not shake or drift. Task 1.
2. **A context loss** (the laptop sleeps): models and shadows both return. Tasks 1 and 6.
3. **Zooming slowly across a swap point:** no flicker between levels. Task 4.
4. **A slow connection:** the low level shows first, then sharpens. Task 4.
5. **Half an hour of exploring:** memory levels off. Task 5.

---

### Task 1: One scene

**Files:** modify `lib/map/modelTransform.ts`, `components/map/layers/ModelLayer.ts`, `components/map/layers/imageryAtlas.ts`; test `tests/unit/model-transform.test.ts`.

**Produces:**

```ts
export interface Origin { lng: number; lat: number }                          // height 0 = sea level
export function localMatrix(m: { lng: number; lat: number; altitudeM: number; rotationDeg: number; webMercator?: boolean }, groundM: number, origin: Origin): number[];
export function originMatrix(origin: Origin): number[];                       // scene metres → Mercator 0..1
export const REANCHOR_M = 1000;                                               // new origin when the view moves this far
```

- [ ] **Step 1: Write the failing test:** for points 100 m, 1 km and 3 km from the origin, `originMatrix × localMatrix × p` equals today's `modelMatrix × p` within 1 cm, for a landmark, a tile and a flora group.
- [ ] **Step 2:** Implement. `render()` draws one scene once, with `projection = mainMatrix × originMatrix`, still multiplied in JS doubles. Only landmarks ask for the ground height each frame.
- [ ] **Step 3:** Shaders: photo, road scans and noise use scene metres plus the origin's offset, so there is one set of uniforms per frame. The massing windows need the building's **own** position: pass it as `vPosL`, or windows would jump whenever the origin moves.
- [ ] **Step 4:** Run `reference_views.mjs p3-scene`: same picture and triangles as Phase 2. Run `model-context-loss` and `landmark-model`. Commit.

### Task 2: Merge tiles after loading

**Files:** create `lib/map/mergeTiles.ts`, `tests/unit/merge-tiles.test.ts`; modify `ModelLayer.ts`.

**Produces:** `mergeTiles(THREE, parts: { geometry: BufferGeometry; matrix: number[] }[]): BufferGeometry`, for parts with the same attributes. Tiles are grouped by kind and by quarter of the view, so what's off screen is still skipped.

- [ ] **Step 1: Failing test:** two 1-triangle tiles with compressed positions merge into 2 triangles at the right places, with colours kept.
- [ ] **Step 2:** Implement. Rebuild a group only when its set of tiles changes, one group per frame.
- [ ] **Step 3:** Measure in `session-road`: roads 91 → ≤ 4 calls, massing 69 → ≤ 4. Record the longest frame during a rebuild; over 12 ms on full means splitting it further. Commit.

### Task 3: Landmark trees join the city's trees

**Files:** modify `export_landmark.py`, `pack_landmark.py`, `ModelLayer.ts` (`refreshFlora`), `tests/unit/model-budgets.test.ts`.

**Produces:** objects placed by `lm.place` with a `FLORA_` mesh are left out of the GLB and written to `index.json` as `flora: [species, x, y, z, headingDeg, heightM][]`, in local metres rounded to 0.05.

- [ ] **Step 1: Failing test:** no landmark GLB contains a `MAT_flora` material, and every `flora` species index exists.
- [ ] **Step 2:** Implement, rebuild the landmarks that have trees, and count: 116 fewer parts. Check that Burnham Park's trees stand where they stood. Commit.

### Task 4: Detail levels

**Files:** create `lib/map/lod.ts`, `tests/unit/lod.test.ts`; modify `pack_landmark.py`, `build_roads.py`, `ModelLayer.ts`, `tests/unit/model-budgets.test.ts`.

**Produces:**

```ts
export type Level = 0 | 1 | 2;                                  // high, medium, low
export function screenPx(radiusM: number, distanceM: number, viewportH: number, fov: number): number;
export function pickLevel(px: number, current: Level | null, quality: Quality): Level;
```

`index.json` entries gain `radiusM` and `levels: { url, bytes, triangles }[]`, high first.

| Level | How it is made | Shown at (full) | Shown at (light) |
|---|---|---|---|
| High | today's file | ≥ 400 px tall on screen | ≥ 800 px |
| Medium | `gltfpack -si 0.5` | ≥ 120 px | ≥ 240 px |
| Low | `gltfpack -si 0.2 -sa`, textures replaced by their average colour | below | below |

The pixel values are ESTIMATES. Once shown, a level stays until the size is 15% past the line.

- [ ] **Step 1: Failing test:** 500 px → 0, 200 → 1, 50 → 2; from level 0, 350 px stays 0 and 330 becomes 1; `light` doubles the lines.
- [ ] **Step 2:** Make medium and low for five models: cathedral, Burnham Park, SM City, `session-road-buildings-2` and Lion's Head. Look at each **at its real distance**. `-sa` ignores quality, so a bad one gets a gentler ratio, noted in `model/landmarks.json` as `lod`.
- [ ] **Step 3:** Make them for all 67. The low level loads first, then the one that's wanted.
- [ ] **Step 4: Roads:** `build_roads.py` gains a far version, asphalt and sidewalks only, used past 400 m. **The build takes about 36 minutes:** test on three tiles first, and run the full build once, in the background.
- [ ] **Step 5:** Record a slow zoom from 15 to 19 over Session Road as 40 frames and look for popping. Commit.

### Task 5: Let go of old models

**Files:** create `lib/map/lru.ts`, `tests/unit/lru.test.ts`; modify `ModelLayer.ts` (the note at lines 611-612).

- [ ] **Step 1: Failing test** for `evict(cache: Map<string, T>, inUse: Set<string>, max: number): string[]`: oldest first, never one in use.
- [ ] **Step 2:** Cap the cache at 200 files (ESTIMATE; Session Road loads about 190 scenes), and call `dispose()` on what leaves.
- [ ] **Step 3:** Script a tour of all 22 destinations twice: `renderer.info.memory.geometries` after the second tour is no more than 10% above the first. Commit.

### Task 6: Shadows on the ground

**First a test build, thrown away afterwards.** In the `burnham` view, compare:

- **A. A flat shadow picture.** Draw every model squashed along the sun's direction onto the ground, seen from above, into one 2048 px picture around the view. A second layer paints it into the terrain with `renderToTerrainTile`; roads and parks read the same picture by position.
- **B. three's shadow map**, read by the terrain through `renderTerrainHeightMap`.

**Rule:** A wins unless B looks clearly better in the captures *and* costs under 2 ms more per frame. A is simpler, and MapLibre keeps the painted tiles, so it costs nothing while the map is still.

**Files (for A):** create `components/map/layers/shadowPicture.ts`, `components/map/layers/ShadowLayer.ts`, `tests/unit/shadow.test.ts`, `tests/e2e/shadows.spec.ts`; modify `ModelLayer.ts`, `MapLayers.tsx`.

**Produces:** `shadowMatrix(sun: { azimuthDeg: number; altitudeDeg: number }): number[]`, which moves a point at height *h* by *h ÷ tan(altitude)* away from the sun; and one shared texture with **red** = sun shadow and **green** = soft darkening around footprints.

- [ ] **Step 1: Failing test:** with the sun at azimuth 135° and altitude 45°, a point 10 m up lands 7.07 m west and 7.07 m north.
- [ ] **Step 2:** Build the picture from the medium levels, only when the shown models change. Overlaps don't add up: draw full strength, and fade when reading.
- [ ] **Step 3:** Strength 0.35 for the sun and 0.25 around footprints (ESTIMATES), 1 m soft edge, no sun shadow at night. The photo already holds real shadows, so ours stay faint.
- [ ] **Step 4:** Light profile: the green part only, at 1024 px. This replaces the masterplan's darkening baked into every building, so **no massing rebuild and no extra download**.
- [ ] **Step 5: E2E** on `/map?quality=full`: the shadow layer sits directly under `model-3d`; both survive a context loss and a theme switch; an idle map stops redrawing.
- [ ] **Step 6:** Captures to the owner. Commit.

`renderToTerrainTile` is experimental, so MapLibre's version is pinned exactly from this task on, and each update re-runs `shadows.spec.ts`.

### Task 7: A budget test for streets, then close

- [ ] Set `window.__renderInfo` in production too when the address has `?quality=`. Create `tests/e2e/street-budget.spec.ts`: Session Road and Burnham meet the limits above, on both profiles.
- [ ] Contract changes C2, C4, C5 and C6 as masterplan section 7 lists them, dated.
- [ ] Repeat the speed readings and the twelve views. Full gate, ledger entry, masterplan phase table.
- [ ] Ask the owner about the migration (new file addresses) and the merge, separately.

**Done when:** both streets meet their limits, no swap shows in the recording, shadows are approved, and context-loss recovery passes.
