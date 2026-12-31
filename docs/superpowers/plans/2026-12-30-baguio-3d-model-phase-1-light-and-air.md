# Baguio 3D Model, Phase 1: Light and Air Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans, inline. No subagents (owner, 2026-10-05). Steps use checkbox (`- [ ]`) syntax.

**Status:** done 2026-12-31. **Needs:** [Phase 0](2026-12-30-baguio-3d-model-phase-0-baseline.md). **Next:** [Phase 2](2026-12-30-baguio-3d-model-phase-2-clean-meshes.md).

**Goal:** make the models look lit by the same sun, and standing in the same air, as the satellite photo under them.

**Architecture:** no model is rebuilt. Two small pure modules hold the light and haze numbers. One function in `ModelLayer.ts` adds haze and tone mapping to every material as it loads.

**Tech stack:** MapLibre GL 6, three 0.186, GLSL, vitest, Playwright.

**Spec:** [masterplan](2026-12-30-baguio-3d-model-masterplan.md), requests 7 and part of 8.

## Global constraints

- The rules in masterplan section 11 apply.
- Draw calls and triangles stay exactly as Phase 0 recorded them.
- 3D runtime ≤ 180 KiB gzipped. Phase 0 starts with about 5 KiB spare.
- Surfaces that show the satellite photo keep its colours: no light, no tone mapping. They do get haze, like the ground.

## Review focus

1. **Switching the theme while the map is open:** lights, haze and exposure all change at once, with no reload. Task 2.
2. **A pitch below 60°:** there is no haze at all, because MapLibre draws none there either. Task 3.
3. **A roof showing the photo beside bare ground:** the same colour on both, day and night. Task 4.
4. **`?quality=` with a nonsense value:** ignored, not an error. Task 1.
5. **Rotating the map:** the rim light follows the view, but the sun doesn't. Task 2.

---

### Task 1: Light and full

**Files:** create `lib/map/quality.ts`, `tests/unit/quality.test.ts`, `tests/e2e/quality.spec.ts`; modify `components/map/MapView.tsx`.

**Produces:**

```ts
export type Quality = "light" | "full";
export function pickQuality(d: { override: string | null; coarse: boolean; cores: number; memoryGb?: number; softwareGl: boolean }): Quality;
export function mapQuality(): Quality; // reads the browser and ?quality= once, then remembers
```

- [ ] **Step 1: Write the failing unit test**, using the rule Phase 0 settled (starting values shown):
  - `{ override: "full", coarse: true, cores: 2, softwareGl: true }` → `full`, and `override: "light"` on a strong machine → `light`;
  - `override: "banana"` behaves like `null`;
  - `coarse: true` → `light`; `cores: 4` → `light`; `memoryGb: 4` → `light`; `softwareGl: true` → `light`;
  - `{ override: null, coarse: false, cores: 8, softwareGl: false }` with no memory reported (Safari and Firefox) → `full`.
- [ ] **Step 2:** Implement it, then pass `canvasContextAttributes: { antialias: mapQuality() === "full" }` to the map. Remove the ineffective `antialias: true` at `ModelLayer.ts:344`.
- [ ] **Step 3: E2E:** on `/map?quality=full`, `canvas.getContext("webgl2").getContextAttributes().antialias` is `true`; on `?quality=light` it is `false`. The test browser uses software WebGL, so without the switch it is always `light`.
- [ ] **Step 4:** Commit.

### Task 2: One sun, three lights

**Files:** create `lib/map/light.ts`, `tests/unit/light.test.ts`; modify `components/map/layers/ModelLayer.ts` (constants at line 125, `present()`, `render()`).

**Produces:**

```ts
export const SUN: { azimuthDeg: number; altitudeDeg: number };
export function toModel(azimuthDeg: number, altitudeDeg: number): [number, number, number]; // +X east, +Y up, -Z north
export function rimDirection(bearingDeg: number): [number, number, number];                  // far side of the view, 25° up
export interface Lighting { key: { color: string; intensity: number }; sky: { color: string; ground: string; intensity: number }; rim: { color: string; intensity: number }; exposure: number }
export const DAY: Lighting;
export const NIGHT: Lighting;
```

- [ ] **Step 1: Measure the photo's sun.** At eight places across the city, pick a building or pole of known height, and measure its shadow's direction and length on the z18 or sharper imagery. Azimuth is the shadow's direction plus 180°. Altitude is atan(height ÷ length).
  - Table the eight readings in the ledger with coordinates.
  - Use the median. If readings differ by more than 20°, the photo mixes dates: use the centre of the city, where most landmarks are.
  - Expected: the southeast, azimuth roughly 135°.
- [ ] **Step 2: Write the failing test:** `toModel(135, 45)` ≈ `[0.5, 0.7071, 0.5]`; `toModel(0, 0)` ≈ `[0, 0, -1]`; `rimDirection(0)` ≈ `[0, 0.4226, -0.9063]`; every result has length 1.
- [ ] **Step 3:** Implement. Starting values (ESTIMATES, tuned in Task 5):

| | Key | Sky / ground / strength | Rim |
|---|---|---|---|
| Day | `#FFF1DC`, 2.6 | `#CFE2FF` / `#6B6450` / 1.4 | `#E8F0FF`, 0.35 |
| Night (moon, same direction) | `#A9C1FF`, 0.5 | `#1B2A4A` / `#0E1118` / 0.6 | `#A9C1FF`, 0.2 |

- [ ] **Step 4:** In `present()`, build the three lights from `DAY`. In `render()`, set colour and strength from the current theme, and the rim's position from `map.getBearing()`. Delete `HEMI`, `SUN` and the 0.45 night factor.
- [ ] **Step 5:** Run `reference_views.mjs p1-light`. Expected: calls and triangles unchanged; sunlit walls face the same way as in the photo. Commit.

### Task 3: Haze that matches the ground

**Files:** create `lib/map/haze.ts`, `tests/unit/haze.test.ts`; modify `lib/map/sources.ts` (export the sky numbers as `SKY: { day; night }`), `components/map/layers/ModelLayer.ts`.

**Produces:**

```ts
export function hazeOpacity(pitch: number): number;                       // 0 below 60°, 1 from 70°
export function hazeRange(v: { fov: number; height: number; pitch: number; elevationM: number; pixelsPerMetre: number; farZ: number }): { near: number; far: number };
export function hazeDepth(w: number, near: number, far: number): number; // far·(w − near) ÷ ((far − near)·w)
```

This is MapLibre 6.23.1's own ground-fog formula (`mercator_camera_math.ts`, `fog.fragment.glsl`), rewritten for a model's pixel:
- centre distance `c = 0.5 ÷ tan(fov ÷ 2) × height`;
- `near = max(c ÷ 2, c + elevationM × pixelsPerMetre ÷ cos(pitch))`, and `far` is `options.farZ`;
- in the shader, `w = 1.0 / gl_FragCoord.w`;
- factor `f = clamp((d − groundBlend) ÷ (1 − groundBlend), 0, 1)`, and haze alpha = `f² × opacity`;
- haze colour = fog mixed toward horizon by `smoothstep(horizonBlend, 1, d)`, mixed in power-2.2 space.

- [ ] **Step 1: Write the failing test:** `hazeOpacity` of 59, 65 and 75 is 0, 0.5 and 1; `hazeDepth(near)` is 0 and `hazeDepth(far)` is 1; `hazeRange` with `fov: 0.6435011088932844, height: 800, elevationM: 0` has `near ≈ 1200`.
- [ ] **Step 2:** Implement, then add `finishMaterial(m: Material)` in `ModelLayer.ts`. It wraps any existing `onBeforeCompile`, replaces `#include <fog_fragment>` with the haze (after the colour-space step, as MapLibre blends), and extends `customProgramCacheKey`. Call it once on every material: massing, roads, flora, photo ground and plain.
- [ ] **Step 3:** Run `reference_views.mjs p1-haze`. In `horizon`, a distant roof must fade as much as the ground beside it. In `burnham` (pitch 55) nothing may change from `p1-light`. Commit.

### Task 4: Tone mapping for lit surfaces only

**Files:** modify `components/map/layers/ModelLayer.ts`, `components/map/layers/imageryAtlas.ts`.

- [ ] **Step 1:** Declare `float gPhoto = 0.0;` in `finishMaterial`'s shader header, and have `IMAGERY_APPLY` set `gPhoto = k`. Set `renderer.toneMapping`, and replace `#include <tonemapping_fragment>` with `gl_FragColor.rgb = mix(toneMapping(gl_FragColor.rgb), gl_FragColor.rgb, gPhoto);`.
- [ ] **Step 2:** Set `exposure` per curve so that a sunlit wall of colour `#E8E4DC` comes out at 235 or more of 255 in the `cathedral` day view.
- [ ] **Step 3:** Capture all twelve views under `ACESFilmicToneMapping`, then under `NeutralToneMapping`, and send the owner the pairs side by side. **The owner picks.** Remove the other curve.
- [ ] **Step 4:** Check a photo roof against the ground beside it in `session-road`, day and night: average colours within 6 of 255 per channel. Commit.

### Task 5: Tune, then close

- [ ] Tune the Task 2 and 4 values on the twelve views. Two rounds at most before showing the owner.
- [ ] Repeat Phase 0's speed readings. Expected: no view more than 5% slower on full or light.
- [ ] Full gate, ledger entry, masterplan phase table.
- [ ] Ask the owner before merging to `main`.

**Done when:** the owner prefers the new day and night captures, draw calls are unchanged, and the speed readings hold.
