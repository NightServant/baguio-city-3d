# Baguio 3D Model, Phase 0: Baseline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans, inline. No subagents (owner, 2026-10-05). Steps use checkbox (`- [ ]`) syntax.

**Status:** done 2026-12-31. **Needs:** nothing. **Next:** [Phase 1](2026-12-30-baguio-3d-model-phase-1-light-and-air.md).

**Goal:** know how fast and how heavy the 3D map is today, and stand it on MapLibre 6, so every later phase can be compared with a number.

**Architecture:** measuring tools come first, on MapLibre 5, so the upgrade itself is the first thing they check. Then MapLibre 6, then the speed readings that decide which devices are "light".

**Tech stack:** Next.js 16.4.6 (Turbopack), MapLibre GL 5.24.2 → 6.23.1, three 0.186, Playwright, vitest, Blender 4.5.2 headless.

**Spec:** [masterplan](2026-12-30-baguio-3d-model-masterplan.md), Phase 0 and section 11.

## Global constraints

- The rules in masterplan section 11 apply, including the full gate and its commands.
- MapLibre must be **6.4.1 or later**: GHSA-jrc7-96c5-q579 affects 6.0.0 to 6.4.0 as well as versions below 5.24.1.
- Visitors should notice no change in this phase.
- Phones stay flat: `tests/e2e/flat-map.mobile.spec.ts` stays green, unchanged.

## Facts checked on 2026-12-30

| Fact | Where |
|---|---|
| 6.23.1 is npm's `latest`; it ships as ES modules only, with no default export | `npm view maplibre-gl dist-tags`; v5 to v6 guide |
| Bundlers must call `setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString())` once. Next.js 15 and later emits the worker as a hashed asset | MapLibre `docs/index.md`, Turbopack tab |
| `styleimagemissing` can no longer supply an image; `map.setMissingStyleImageResolver` does | migration guide |
| 6.6.0 finds the point under the cursor on the CPU, so the GPU read-back that `lib/map/profile.ts` avoids should be gone | changelog, #7640 |
| 6.13.0 added `renderToTerrainTile`, which Phase 3's ground shadows need. It is marked experimental | `maplibre-gl.d.ts` in 6.23.1 |
| The 3D runtime is **178,859 bytes gzipped** (174.7 of 180 KiB): 696,640 bytes decoded, a ratio of 3.9 | `gzip -9` on the three chunks of the 2026-12-30 build |
| The browser test assumes a ratio of 4.0, so it would pass a build about 5 KiB over budget | `tests/e2e/model-budgets.spec.ts` |

## Review focus

1. **The worker file fails to load** (wrong URL, or blocked by the content policy): the map must not sit blank. Task 3.
2. **A device without WebGL2:** it must see the existing map fallback, not an error page. Task 3.
3. **Icons the style names but doesn't have:** no console warnings, as today. Task 3.
4. **A click on a slope for fare picking:** it lands on the ground under the finger, as today. Task 4.
5. **A reference shot taken before the models arrive** would record a falsely light scene. Task 1.

---

### Task 1: Six fixed views

**Files:** create `model/scripts/reference_views.mjs`.

**Produces:** `node model/scripts/reference_views.mjs <label>` writes `model/data/renders/reference/<label>/<view>-<day|night>.png` and `views.json` (`{ view, theme, calls, triangles, errors }[]`), and prints a table. Every later phase runs it.

| View | Centre (lng, lat) | Zoom | Pitch | Bearing | Shows |
|---|---|---|---|---|---|
| `default` | 120.596, 16.4023 | 13.5 | 60 | -20 | what a visitor sees first |
| `session-road` | 120.5967, 16.4118 | 16.5 | 60 | 30 | the heaviest street |
| `cathedral` | 120.598528, 16.412729 | 17.8 | 60 | 300 | a landmark close up |
| `burnham` | 120.594665, 16.410741 | 17 | 55 | -25 | water, trees, boats |
| `mines-view` | 120.62745, 16.419638 | 17.5 | 65 | -60 | slopes and railings |
| `horizon` | 120.59, 16.405 | 14.6 | 76 | 20 | haze and distance |

- [ ] **Step 1:** Write it from `map_shot.mjs`: one browser, 1280 × 800, three pages at a time so twelve shots take about a minute. Before each shot, wait until `window.__renderInfo` has stayed the same for 2 seconds.
- [ ] **Step 2:** With `npm run dev` running, run it twice, labels `v5-a` and `v5-b`. Expected: `calls` identical, `triangles` within 1%, `errors` empty. A larger difference means a shot fired early: fix the wait.
- [ ] **Step 3:** Record the table in the ledger. These numbers replace the ones in masterplan section 1.
- [ ] **Step 4:** Commit.

### Task 2: Measure the runtime budget properly

**Files:** modify `tests/e2e/model-budgets.spec.ts`.

- [ ] **Step 1:** Store each 3D chunk's `gzipSync(body, { level: 9 }).length` from `node:zlib`, not its decoded length, and assert `sum(js) <= 180 * 1024`. Delete the ×4.0 comment.
- [ ] **Step 2:** Run `npx playwright test model-budgets --project=desktop`. Expected: PASS, with the log near 178,859 bytes.
- [ ] **Step 3:** Commit.

### Task 3: MapLibre 6

**Files:**
- Create: `lib/map/maplibre.ts`, `tests/e2e/map-worker.spec.ts`
- Modify: `package.json`, `package-lock.json`, `components/map/MapView.tsx`, `components/map/DeepLink.tsx`, `components/panels/VenueList.tsx`, `components/home/MapDemo.tsx`, `components/map/basemapTheme.ts`

**Produces:** `lib/map/maplibre.ts` calls `setWorkerUrl(…)` once, then `export * from "maplibre-gl"`. Every file that creates a map, marker or popup imports from it. Type-only imports stay on `maplibre-gl`.

- [ ] **Step 1: Write the failing test** `map-worker.spec.ts`: open `/map` and wait for `[data-map-idle='true']`, then assert that
  - a request matching `/maplibre-gl-worker.*\.mjs/` returned 200;
  - `securitypolicyviolation` fired no event with a `worker-src` directive (listen through `addInitScript`);
  - no console message contains `could not be loaded` (the missing-icon warning).
- [ ] **Step 2:** Run it. Expected: FAIL, because version 5 has no worker file.
- [ ] **Step 3:** `npm install maplibre-gl@^6.23.1`. Replace the default imports: `MapView` uses `import { Map as MapLibreMap } from "@/lib/map/maplibre"` and `new MapLibreMap({…})`, so it doesn't hide JavaScript's own `Map`. The lazy ones use `const { Popup } = await import("@/lib/map/maplibre")`, and `MapDemo` does the same for `Map`.
- [ ] **Step 4:** In `blankMissingIcons`, replace the event listener with `map.setMissingStyleImageResolver((id) => { map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) }); })`.
- [ ] **Step 5:** Run the new test, then `map-fallback`, `model-context-loss`, `theme`, `transit` and `flat-map.mobile`. Expected: all PASS.
- [ ] **Step 6:** Run `reference_views.mjs v6`. Expected: calls and triangles within 1% of `v5-a`. Look at all twelve pairs. Version 6 changes how labels are sliced at high zoom; if they look worse, set `zoomLevelsToOverscale: undefined` on the map.
- [ ] **Step 7:** Run `npm audit` (no MapLibre entry), then commit.

### Task 4: Drop the read-back workaround if it is no longer needed

**Files:** delete `lib/map/profile.ts` and its cases in `tests/unit/map-profile.test.ts`; modify `MapView.tsx`; create `tests/e2e/map-readback.spec.ts`.

- [ ] **Step 1: Write the test:** count `WebGL2RenderingContext.prototype.readPixels` calls through `addInitScript`, drag the map 300 px in 30 steps, and assert 0. Then click a slope in fare mode and assert that the chosen point is within 20 m of `map.unproject` at that pixel.
- [ ] **Step 2:** Remove the `lazyUnproject(map)` call and run the test.
  - **0 calls:** delete the file, its test cases and its import. The `PHONE_QUERY` test in the same file moves to `tests/unit/flat-map.test.ts`.
  - **More than 0:** put the call back, keep the file, and record the count in the ledger.
- [ ] **Step 3:** Commit.

### Task 5: A mesh audit that can fail

**Files:** create `model/blender/audit_meshes.py`.

**Produces:** `Blender -b model/data/blend/baguio.blend --python model/blender/audit_meshes.py -- [slug …] [--strict]`. It prints one row per `LM_` collection and a total, and writes `model/out/mesh-audit.json`. With `--strict` it exits 1 when `loose`, `zero_area` or `nonmanifold` is above 0. Phase 2 turns `--strict` on.

| Count | Definition (bmesh, per mesh, each mesh counted once per object that uses it) |
|---|---|
| `tri`, `quad`, `ngon` | faces by corner count |
| `loose` | vertices with no face |
| `zero_area` | faces under 1e-6 m² |
| `nonmanifold` | edges with more than 2 faces |
| `flipped` | edges with 2 faces that are not `is_contiguous` |
| `doubles` | `find_doubles` at 0.001 m |
| `px_per_m` | per image: 5th, 50th and 95th percentile of √(UV area × image pixels ÷ face area), for faces over 0.05 m² |

- [ ] **Step 1:** Write it and run it on everything. Expected, from the 2026-12-30 reading: 186,157 faces, 1,203 n-gons, 4,398 loose, 17 zero-area, 2 non-manifold, 0 flipped, 206,521 doubles.
- [ ] **Step 2:** Run `--strict`. Expected: exit code 1.
- [ ] **Step 3:** Commit the script and the JSON.

### Task 6: The speed reading, and where "light" begins

- [ ] **Step 1:** Run `model/scripts/fps-probe.js` on this Mac in Chrome, on the live site, while panning at `default`, `session-road` and `cathedral`: three runs each, middle value kept. Record the machine, browser and screen size.
- [ ] **Step 2:** Ask the owner for the same on a tablet or an older laptop, if there is one. Without it, the light profile's 30 fps target stays unproven, and the ledger says so.
- [ ] **Step 3:** Write the decision into the ledger and into Phase 1, Task 1. The starting rule (ESTIMATE) is **light** when any of these holds, and **full** otherwise:
  - the main pointer is coarse;
  - the device has 4 or fewer cores;
  - it reports 4 GB of memory or less;
  - WebGL runs in software.

### Task 7: Close the phase

- [ ] Full gate (masterplan section 11). Expected: every part exits 0.
- [ ] Ledger entry: the six views, the runtime bytes, the read-back count, the audit totals and the speed readings.
- [ ] Update the masterplan's sections 1 and 5 with the new numbers, and its phase table.
- [ ] Ask the owner before merging to `main`.

**Done when:** all readings are in the ledger and the full gate passes on MapLibre 6.
