# Baguio 3D Model, Phase 5: Night Glow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans, inline. No subagents (owner, 2026-10-05). Steps use checkbox (`- [ ]`) syntax.

**Status:** done 2026-12-31. **Needs:** [Phase 3](2026-12-30-baguio-3d-model-phase-3-one-scene.md). **Next:** [Phase 7](2026-12-30-baguio-3d-model-phase-7-release.md), once Phases 4 and 6 are done too.

**Goal:** make the night map look like a city at night: lit windows and street lamps, with a soft glow round them and nowhere else.

**Architecture:** lit parts are chosen in the existing shaders, from colours and random values already there, so nothing new is downloaded. A small glow pass of our own runs only at night and only on the full profile.

**Tech stack:** GLSL, WebGL2 framebuffers through three 0.186.

**Spec:** [masterplan](2026-12-30-baguio-3d-model-masterplan.md), request 8.

## Global constraints

- The rules in masterplan section 11 apply, and Phase 3's street limits.
- 3D runtime ≤ 180 KiB gzipped. The glow pass may use 2.5 KiB. three's composer, bloom and output passes are not used: about 4.0 KB before the shaders they import.
- **No chromatic aberration and no photo mode** (owner, 2026-12-30).
- Place names stay sharp. The day map costs nothing extra.

## Review focus

1. **Switching theme with the map open:** lights go on and off at once, with nothing left glowing by day. Tasks 1 and 3.
2. **Panning at night:** a window that is lit stays lit; it doesn't flicker. Task 1.
3. **A bright white wall by moonlight:** it doesn't glow. Task 3.
4. **Resizing the window, or a context loss, at night:** the glow comes back at the right size. Task 3.
5. **Zoomed far out:** thousands of windows become a soft warmth, not noise. Task 1.

---

### Task 1: Lit windows

**Files:** modify `components/map/layers/ModelLayer.ts`; create `tests/e2e/night-lights.spec.ts`.

**Produces:** one shared uniform, `uNight` (0 or 1), set in `render()` from the theme.

| Where | Which windows | Share lit (ESTIMATE) |
|---|---|---|
| City massing | the shader's own per-window random `hw` | 35% |
| Districts | glass-dark pixels of the facade picture, one random value per bay and storey | 45% |
| Landmarks | glass (`rgb(40, 48, 58)`) in the `_gloss` material | 60% |

- Colours: 70% `#FFC46B`, 20% `#FFE3B0`, 10% `#CFE2FF`.
- Light is added to `totalEmissiveRadiance`, so tone mapping applies but the moon doesn't.
- Past the distance where a window is smaller than a pixel, use the average: share × colour, faded in by the same `fade` that hides the grid.
- The random value comes from the building's own position (`vPosL`), so panning can't change it.

- [ ] **Step 1: Failing e2e** on `/map?quality=light`, dark theme, Session Road: count canvas pixels within 40 of `#FFC46B`. More than 200 at night, fewer than 20 by day.
- [ ] **Step 2:** Implement. Run it. Run `reference_views.mjs p5-windows`. Calls unchanged.
- [ ] **Step 3:** Commit.

### Task 2: Lamps, signals and signs

**Files:** modify `ModelLayer.ts` (road and landmark shaders).

The road tiles already colour these parts, so the shader finds them the way it finds asphalt (`isColour`):

| Part | Colour in `build_roads.py` | At night |
|---|---|---|
| Lamp heads | `LAMP`, 252, 240, 200 | `#FFD9A0`, strength 3 |
| Signals | `SIGNALS`, red, amber, green | their own colour, strength 2 |
| Hotel and shop signs | `_atlas` material | the picture itself, strength 1.2 |

- [ ] **Step 1:** Add them, and a pool of light on the road: warm, 6 m wide, painted by Phase 3's shadow picture code from the lamps' positions. Skip the pools if they need new data; say so in the ledger.
- [ ] **Step 2:** Owner sees Session Road at night. Commit.

### Task 3: The glow

**First a test build.** Lit pixels write 0.5 into the canvas's alpha channel, everything else 1. The pass reads that mark, then sets alpha back to 1.

**Rule:** if the mark survives MapLibre's blending and antialiasing, use it. If not, draw only the lit parts a second time into the half-size picture, at a cost of ≤ 12 calls.

**Files:** create `components/map/layers/glow.ts`; modify `ModelLayer.ts`; extend `night-lights.spec.ts`.

**Produces:** `createGlow(gl): { run(width: number, height: number): void; dispose(): void }`, called at the end of the model layer's `render()` when `uNight` is 1 and the profile is full.

Steps inside `run`: copy the lit pixels at half size; blur across, then down; blur once more at quarter size; add the result at strength 0.6 (ESTIMATE).

- [ ] **Step 1: Failing e2e** on `?quality=full`, dark: pixels 6 px from a lamp are brighter with glow than with `?glow=off`; the label "Session Road" looks the same in both, within 2 of 255 per pixel, away from lights; by day the two pictures are identical.
- [ ] **Step 2:** Implement. Rebuild its pictures on resize and after a context loss.
- [ ] **Step 3:** Measure. Expected: ≤ 2 ms a frame on the Mac at 1280 × 800, and 0 by day. Runtime test passes.
- [ ] **Step 4:** Remove the `?glow=off` switch, keeping the day and label checks. Commit.

### Task 4: Close the phase

- [ ] Six night views to the owner; tune strength and share, two rounds at most.
- [ ] Speed readings, full gate, ledger entry, masterplan phase table.
- [ ] Ask the owner before merging.

**Done when:** the owner approves the night captures, labels stay sharp, and day frame time is unchanged.
