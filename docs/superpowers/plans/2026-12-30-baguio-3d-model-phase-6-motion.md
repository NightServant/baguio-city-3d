# Baguio 3D Model, Phase 6: Motion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans, inline. No subagents (owner, 2026-10-05). Steps use checkbox (`- [ ]`) syntax.

**Status:** done 2026-12-31. **Needs:** [Phase 3](2026-12-30-baguio-3d-model-phase-3-one-scene.md). Water and flags also need [Phase 4](2026-12-30-baguio-3d-model-phase-4-surfaces-and-heroes.md)'s lake grid and City Hall flagpole. **Next:** [Phase 7](2026-12-30-baguio-3d-model-phase-7-release.md).

**Goal:** trees sway, the lake ripples and flags move, up close and only while someone is looking.

**Architecture:** one small module decides *whether* anything moves. The vertex shaders decide *how*, from one shared clock. When the module says no, the map goes back to drawing nothing.

**Tech stack:** GLSL vertex shaders in three 0.186, MapLibre GL 6 `triggerRepaint`.

**Spec:** [masterplan](2026-12-30-baguio-3d-model-masterplan.md), request 9.

## Global constraints

- The rules in masterplan section 11 apply, and Phase 3's street limits.
- MapLibre redraws only when something changes. Any motion makes it redraw everything, terrain included, so stopping matters as much as moving.
- Motion runs only when **all** of these hold: full profile, zoom 17 or closer, tab visible, no `prefers-reduced-motion`, and under 20 seconds since the last input.
- At most 30 frames a second.

## Review focus

1. **Turning on "reduce motion" while the map is open:** it stops at once, with no reload. Task 1.
2. **Leaving the tab open overnight:** no drawing, no battery drain. Task 1.
3. **Motion stopping:** trees come to rest gently, not with a jerk. Task 2.
4. **A swaying tree's shadow:** it stays still, and nobody should notice. Task 2.
5. **Opening one landmark right after another:** the first settles back. Task 4.

---

### Task 1: When to move

**Files:** create `lib/map/motion.ts`, `tests/unit/motion.test.ts`, `tests/e2e/motion.spec.ts`; modify `ModelLayer.ts`.

**Produces:**

```ts
export const MOTION = { minZoom: 17, idleMs: 20_000, fps: 30, settleMs: 1_500 };
export function shouldMove(s: { quality: Quality; zoom: number; hidden: boolean; reducedMotion: boolean; idleMs: number }): boolean;
export function amplitude(sinceStopMs: number | null): number; // 1 while moving, easing to 0 over settleMs
export function startMotion(map: MapLibreMap, uTime: { value: number }, uSway: { value: number }): () => void; // returns stop
```

- [ ] **Step 1: Failing unit test:** each of the five conditions alone turns `shouldMove` off; 19,999 ms idle moves and 20,000 doesn't; `amplitude(null)` is 1, `amplitude(1500)` is 0.
- [ ] **Step 2: Failing e2e** on `?quality=full`, zoom 18, counting the map's `render` events:
  - in the first 5 seconds after a drag: between 60 and 160;
  - from 23 to 28 seconds after it: 0;
  - with `reducedMotion: "reduce"`: 0 once the map is idle;
  - on `?quality=light`: 0 once idle.
- [ ] **Step 3:** Implement with a timer that calls `triggerRepaint()`, not a constant animation loop. Listen for `visibilitychange` and for the media query's `change`. Commit.

### Task 2: Wind in the trees

**Files:** modify `ModelLayer.ts` (`floraMaterial`).

- Sway = height² × `uSway` × (slow gust + fast flutter): 0.25 m at the top of a 16 m pine, 0.02 m of flutter (ESTIMATES).
- The gust is noise moving across the city at 3 m/s, so neighbours move together but not in step. Each tree's own delay comes from its position.
- Trunks at ground level don't move. People and rocks don't move: they get weight 0 by archetype.
- Shading needs no change: flat shading takes its direction from the moved surface.

- [ ] **Step 1:** Implement. Record 3 seconds at Burnham Park. Check that roots are still and people don't sway.
- [ ] **Step 2:** Measure frame time in `burnham` with motion on. Expected: 30 fps held on the Mac, with under 1 ms added.
- [ ] **Step 3:** Commit.

### Task 3: Water and flags

**Files:** modify `ModelLayer.ts` (water, and a new flag material), `model/blender/landmarks/philippine_military_academy.py` and `baguio_city_hall.py` if a flag is missing.

- **Water:** three crossing waves, 1.5 to 4 m long and up to 3 cm high. The surface direction comes from the same formula, worked out exactly rather than sampled, so glints move with the waves.
- **Flags:** a cloth of 12 × 6 squares, 1.8 × 0.9 m (ESTIMATE). The hoist edge is fixed and the wave grows toward the free edge. The flag is the Philippine flag, blue side up.

- [ ] **Step 1:** Check whether the two sites have a flag model today; add one where it's missing. City Hall gets its pole in Phase 4.
- [ ] **Step 2:** Implement both. Boats rise and fall with the water, by the same formula, at most 3 cm.
- [ ] **Step 3:** Record 3 seconds of each for the owner. Commit.

### Task 4: The opened landmark

**Files:** modify `ModelLayer.ts`; extend `motion.spec.ts`.

When a visitor opens a landmark's sheet, it rises 1 m and settles over 600 ms, and its rim light goes from 0.35 to 1.2 until the sheet closes.

- With reduced motion, or on light: the rim light only, with no lift.
- The lift needs about 18 frames even when nothing else moves, then the map goes still.

- [ ] **Step 1: Failing e2e:** opening the cathedral's sheet draws for under 1 second and then stops; its height afterwards equals its height before.
- [ ] **Step 2:** Implement and commit.

### Task 5: Close the phase

- [ ] Confirm by hand in Chrome's task manager that a map left alone for 30 seconds uses about 0% GPU.
- [ ] Twelve views: with motion settled, they match the phase before. Speed readings, full gate, ledger entry, masterplan phase table.
- [ ] Ask the owner before merging.

**Done when:** an idle map draws nothing after the pause, and the reduced-motion test passes.
