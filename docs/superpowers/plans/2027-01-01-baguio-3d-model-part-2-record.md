# Baguio 3D Model, Part 2: Record

What was built of the [masterplan](2027-01-01-baguio-3d-model-part-2-masterplan.md), what it measured, and what was decided on the way. The owner approved it on 2027-01-01: Phase 2 first, because laptops lagged, then the others one after another. So the phases share this one record instead of a plan file each.

Frame times compare the live site with the new build in turns in one browser, on an Apple M4. The chip's speed drifts from hour to hour, so only the two numbers of one row compare.

## Phase 2. Lighter frames (2027-01-01)

**Why laptops lagged.** The quality rule looked only at processor cores and memory, so a laptop with weak built-in graphics got "full", and "light" was hardly lighter. Each stop of the map also repainted the whole ground twice and sent up to 46 MB of roof pictures to the graphics chip again.

| Full, 1280 × 800 at 2 pixels a point | Before | After | Draw calls |
|---|---|---|---|
| Session Road, day | 13.0 ms | 8.5 ms (35% less) | 118 → 67 |
| Session Road, night | 16.8 ms | 9.5 ms (43% less) | 119 → 68 |
| Close up (zoom 17.8), day | 12.4 ms | 7.4 ms (40% less) | 95 → 64 |
| Zoom 15.35, day | 14.0 ms | 8.8 ms (37% less) | 134 → 69 |

On light (1536 × 864 at 1.25): Session Road by day 7.5 → 6.6 ms, 128 → 72 calls. Moving, with the processor slowed to a quarter: 37 frames a second on live full, 46 on the new light. Pauses after a stop: 757 → 106 to 237 ms.

**What changed**
- Ground grid of 64 squares a tile, not 128 (`lib/map/sources.ts`; `pace.spec.ts` fails if MapLibre renames the setting).
- Landmarks' small pictures are pages of one texture and equal pictures are kept once: 112 of 178 are different (`pictureStack.ts`).
- Edges are smoothed only on full and below 1.5 pixels a point. On sharp screens smoothing took 30% of a day frame and 39% of a night one, and the difference can't be seen at normal size. This is also where most of the night's extra cost was.
- New shaders are compiled beside the drawing. Meant for Windows, where each can freeze the map; this Mac can't show the gain.
- Weak graphics chips start on light, and a map that moves slowly steps itself down: light, then fewer pixels (`quality.ts`, `pace.ts`).
- One ground repaint a stop; roof pictures are sent once; light uses the plain photo.
- Light leaves out houses under 0.7 pixels a metre (was 0.6): 303,565 → 275,242 triangles at zoom 15.35, inside the limit of 300,000, which `street-budget.spec.ts` now checks.

**Look:** on full, 0.05 to 0.6% of pixels differ visibly from live, day and night. On light one far patch of houses gives way to the photo.

**Limits:** 3D code 176,963 of 184,320 bytes gzipped. Unit 206, desktop browser 134 passed and 1 skipped, phone 25.

**Not measured:** a real weak laptop, and Windows.
