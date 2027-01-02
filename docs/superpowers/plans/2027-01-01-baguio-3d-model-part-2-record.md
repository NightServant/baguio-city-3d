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

## Phase 0. Names and measuring (2027-01-01)

- **Place names stand in front of the city.** The models' layer moved under the first name layer. In a test view at Session Road the names keep 78% of their pixels, before it was 21% (`names.spec.ts`).
- **An open jeepney route lets the map rest.** Its marching dashes redrew the map for good and repainted about ten ground tiles each time. They are gone; the line is solid, and from zoom 15 a row of beads shows it over the 3D streets (`route-line.spec.ts`).
- **Two measuring scripts:** `model/scripts/first_visit.mjs` (what a first visit downloads, by kind) and `model/scripts/frame_compare.mjs` (two builds in turns in one browser).

## Phase 1. Faster start (2027-01-01)

| First visit, full, 1440 × 900 | Live | Target | New |
|---|---|---|---|
| The plain map | 6.39 MB, 292 files | 4.9 MB, 230 files | 4.63 MB, 218 files |
| Link to Session Road | 15.15 MB, 857 files | 12.5 MB, 640 files | 12.27 MB, 628 files |
| Homepage | 0.65 MB, 35 files | no worse | 0.66 MB, 31 or 32 files |

Three runs of the new build gave the same sizes.

**What changed**
- **The hills come from our own site** (`build_terrain.py`, 385 tiles, 15 MB in the repository): the same heights from the same source, in steps of 1/8 m near the ground and 1/2 m in the far zooms, as WebP. A tile of the city weighs 43 kB instead of 121. Outside our area the original host is still asked. On the map a height differs by 8 cm at most.
- **A direct link opens over its place.** It used to load the whole city first and fly there. Now it opens 15 degrees flatter and tilts in (`deep-link.spec.ts`).
- **The models' sharp photo is fetched from zoom 15 only,** where the roofs are large enough to show it.
- **The far roads come in packs:** 580 files for 2,877 tiles. Session Road asks for 14 instead of 127. No file is over 100 KiB.
- **A park's lawns wait for their photo.** With the faster start they arrived before it and lay there as flat green sheets for a second.

**Checks:** unit 208. Desktop browser 133 passed, 1 skipped, 4 failed: two because my build lacked the suite's test address (passed once it had it), two because `shadows.spec.ts` still asked for the layer order from before Phase 0 (corrected, passed). Phone 25. All 6,619 model files valid. Plants stand 0.03 m (median) from the drawn ground, 0.46 m at the 95th percentile, limit 0.5.

## Phase 3. Light between buildings (2027-01-01)

- **A house shades the next one.** Walls read the same sun picture as the ground (`shadowPicture.ts`, `withWallLight`). On full only.
- **Gaps and feet of walls are darker,** day and night, on full and light: the nearer the ground and the closer the neighbour, the less sky.
- **The lowest storey takes the ground's colour:** green by a lawn, grey by a road.
- **Window panes mirror the sky,** a little. Twice as much looked milky.
- **No flicker while moving:** the picture is only drawn again once the map rests.

| Full, 1280 × 800 at 2 pixels a point | New minus Phase 1, three runs (ms) |
|---|---|
| Session Road, day | −0.2, +0.6, +0.8 |
| Session Road, night | +0.6, −1.2, +0.8 |
| Close up, day | +0.5, +1.3, +0.6 |
| Close up, night | +0.8, −0.7, +0.5 |
| Zoom 15.35, day | +2.9, +3.1, −1.0 |
| Zoom 15.35, night | +0.1, −1.0, +0.4 |

About half a millisecond at Session Road; the limit was 0.8. In the third run the two pages changed places, and the zoom 15.35 difference changed sign: whichever page comes second there measures about 2 ms slower. So `frame_compare.mjs` is run in both orders from now on.

**Checks:** unit 208. Desktop browser 140 passed, 1 skipped. Phone 25. New test `wall-light.spec.ts`: switching the wall light on darkens 17.7% of the view by day, 13.1% by night and 18.7% on light, lightens nothing, and every shader links (a production build doesn't report a broken one). 3D code 178,127 of 184,320 bytes gzipped.

## Phase 4. Real walls and roofs (2027-01-01)

- **One picture of wall parts** (`build_walls.py`, 17 kB with its relief): sliding and jalousie windows, bare block, blank and sheet walls, balconies, shutters, shopfronts, steel grids, glass. A rule gives each bay its part (`walls.ts`). Half the buildings have a blind side without windows, as in the photos.
- **Four kinds of building:** house, shophouse, mid-rise, glass front. 4,808 buildings on main streets have shopfronts with plain signs, no real names.
- **Roofs:** eaves, gables on L-shaped houses, a parapet round flat roofs, a set-back top floor from 5 storeys up. One slope is in the sun and the other is not.
- **Calmer colours:** white, cream, beige and grey with one or two reds in 16, measured on Wikimedia Commons photos of Session Road, Harrison Road and Quezon Hill, 2022 to 2026 (named in `build_walls.py`). Teal, purple and yellow are gone from the centre. Its 39 parts wear the same wall parts as the houses.
- **`/about`** says that the walls, windows, colours and shopfronts of ordinary buildings are illustrative.

| Full, 1280 × 800 at 2 pixels a point | Phase 3 | New | New minus Phase 3, both page orders (ms) |
|---|---|---|---|
| Session Road, day | 8.5 | 8.8 | +0.3, +0.1 |
| Session Road, night | 10.0 | 10.4 | +0.4, −0.2 |
| Close up, day | 7.5 | 7.7 | +0.2, 0.0 |
| Close up, night | 9.4 | 9.5 | +0.1, +0.3 |
| Zoom 15.35, day | 8.8 | 9.1 | +0.3, −3.0 |
| Zoom 15.35, night | 9.7 | 9.9 | +0.2, +0.2 |

On light: 0.0 to +0.1 ms. **The phase's rule was "no frame slower": it is missed by 0.1 to 0.2 ms (about 2%) on full.** It was 0.2 to 0.4 before three savings: the centre's fronts are one plain material instead of three pictured ones, relief and rain streaks are not read where a bay is under 8 pixels, and the picture is sampled less finely at a slant. Session Road by day took 13.0 ms on this clock before Part 2, so the plan's own limits (section 5) are far off.

| | Phase 3 | New | Limit |
|---|---|---|---|
| Plain map, first visit | 4.64 MB | 4.63 MB | |
| Link to Session Road | 12.54 MB, 636 files | 12.52 MB, 635 files | 12.5 MB, 640 files |
| of which our models of buildings and their small parts | 3.60 MB | 3.75 MB | |
| Most draw calls and triangles in a street view, full | | 70 and 429,854 | 200 and 500,000 |
| The same on light | | 70 and 292,185 | 120 and 300,000 |
| 3D code, gzipped | 178,127 | 179,125 | 184,320 |

**Checks:** unit 208, builder tests 7 (new), phone 25, all 6,619 model files valid, building twice gives the same files. Desktop browser: 140 passed, 1 skipped, 2 failed, both the tests' own fault and corrected, then passed. `walls.spec.ts` (new) looked from too far for the relief that is now skipped there. `deep-link.spec.ts` counted two tiles of far hills as the city's middle, 1 run in 6, on the Phase 3 build too; its limit moved one tile, it still fails on the live site (4 of 4) and passes 15 of 15 here.

**Left as it is:** roof photos are blurry close up and don't always meet the roof's edge; that is the satellite photo's own sharpness and angle. **Not measured:** a weak laptop, and Windows. **Waits for the owner:** approval of the three streets beside their photos.

## Phase 5. Baguio air (2027-01-02)

- **Mist** lies where the land says: on ground 25 m or more below the average within about 1.5 km (`build_mist.py`, 3.7 kB, from the map's own height tiles). That is the La Trinidad valley, the Kennon canyon and the eastern gorges, 3% of the square, none over the centre. One sheet follows the valley floors (`air.ts`), not a few dozen: it has no edges where sheets would cross, and is one draw call of 1,900 triangles. Its thickness is worked out along the line of sight and bent by our own noise.
- **The mist is also the "thicker low down" part of the haze.** MapLibre's fog knows distance, not height, and a second fog over the whole ground would cost a full-screen pass. The sheet covers ground and houses alike, and is on light quality too, standing still.
- **Haze toward the sun:** warm within 90 degrees of the photo's sun, blue elsewhere, the same colours on ground and models. It costs nothing: the sky's own colours change in 12 steps as the map turns.
- **Sky:** thin clouds and a soft glow on the sun's side, full quality only, drawn only while the upper edge of the picture looks over the ridges.
- **Drift:** only in frames that are drawn anyway, and never on light or for someone who asked for less motion. A map left alone still draws nothing.
- **One curve:** black becomes a dark grey (5% by day, 2% at night) on the photo and on the models' own colours alike, with a little less colour in the photo.
- **Lamps:** streets with old orange lamps and streets with new white ones, a third orange (ESTIMATE; no data says which). Their colour no longer depends on one constant for all.
- **`/about`** says that lamps, clouds and mist are illustrative.

| 1280 × 800 at 2 pixels a point | New minus Phase 4 in ms, full, both page orders | On light |
|---|---|---|
| Session Road, day / night | −2.1, 0.0 / −0.2, +0.4 | 0.0 / +0.2 |
| Close up, day / night | −0.3, +1.1 / 0.0, +0.3 | +0.2 / +0.1 |
| Zoom 15.35, day / night | −1.1, +0.1 / −0.2, −2.1 | +0.1 / −0.1 |
| La Trinidad valley, day / night | −0.2, +0.2 / 0.0, −1.1 | +0.1 / +0.5 |
| Skyline, day / night | −1.1, −0.5 / −0.1, −0.2 | +0.1 / +0.1 |

The single readings of more than 1 ms, in both directions, are the page order; the middle of the 30 readings is +0.1 ms. The limit was 1.0. 3D code 180,558 of 184,320 bytes gzipped (+1,433).
**Checks:** unit 214, builder tests of the mist 3 (new), phone 25, the mist file is the same when built twice. Desktop browser: 144 passed, 1 skipped, 1 out of time (`street-budget.spec.ts`, while another measurement ran beside it); alone it passes. `air.spec.ts` (new): mist is there on full and light, the sky is drawn only when in view, nothing drifts on light or with less motion, every shader links. Most in a street view: 71 draw calls and 431,754 triangles on full, 71 and 294,085 on light.

**Waits for the owner:** whether the first view, the valley and the night look right.

## Phase 6. Ground and forest (2027-01-02)

- **Far trees are flat pictures of our own trees** (`treePictures.ts`), two triangles for sixteen, all in one draw call. Each of the seven kinds is photographed from two sides into one small picture, at the map's tilt, again when the tilt changes by 3 degrees. They wear the near trees' own material, so sun, night, haze and the photo's colour are the same on both, and the change from one to the other shows no ring. Nothing to download for it.
- **The forest reaches 3 km** instead of 1.4 (`lib/map/forest.ts`). Trees thin out evenly with distance and the last 400 m shrink to nothing, so there is no edge. Past 1.4 km only the trees inside the picture are fetched, and of a far tile only its first part.
- **Trees match the photo:** every tree and shrub takes half of its difference in colour from the forest under it, against the average under 4,848 of our trees.
- **Grain up close:** grass, soil and paving, told apart by the photo's own colour, painted into the ground's tiles together with the shadows, once a tile. The same grain on lawns and paving of the landmark models. It keeps the photo's average colour within 1%.
- **Shadows of far trees** come from the same flat pictures, lying under their crowns.
- **`/about`** says that the grain is illustrative.

| Forest, full quality | Triangles before | Now | Trees before | Now | Farthest before | Now |
|---|---|---|---|---|---|---|
| Session Road, zoom 17 | 57,866 | 57,330 | 1,879 | 2,646 | 1,590 m | 2,298 m |
| Zoom 16.5 | 52,956 | 34,358 | 1,791 | 2,871 | 1,604 m | 2,692 m |
| Zoom 15.35 | 33,104 | 13,540 | 2,037 | 6,462 | 1,554 m | 3,692 m |
| Skyline | 40,706 | 12,580 | 2,504 | 5,086 | 1,635 m | 3,675 m |
| Camp John Hay | 97,574 | 55,030 | 6,006 | 13,841 | 1,495 m | 3,591 m |
| Camp John Hay from above | 162,776 | 140,828 | 4,987 | 4,971 | 1,076 m | 1,045 m |

"Farthest" counts trees already shrunk to nothing; the last one that shows stands at 2,991 m.

**Frames, full:** first round, both page orders, between −1.9 and +2.8 ms, which is the chip's own drift. The two views that stood out were measured four times more each way: 8.6 ms now, 8.7 before, the average of 16 readings. **Light:** −0.2 to +0.1 ms in all ten readings. Every view has 3,000 to 31,000 fewer triangles and up to 6 fewer draw calls.

| Downloads | Phase 5 | Now | Target |
|---|---|---|---|
| First visit | 4.65 MB, 222 files | 4.64 MB, 219 files | 4.9 MB, 230 files |
| Link to Session Road | 12.74 MB, 648 files | 12.54 MB, 667 files | 12.5 MB, 640 files |
| of which trees and small parts | 407 kB | 514 kB | |

**The link to Session Road is 27 files over its target:** the longer forest asks for about 36 more small files, 107 kB. Part 2 has now added about 0.26 MB of the 0.5 MB it may. 3D code 182,654 of 184,320 bytes gzipped (+2,096), so 1,666 are left.

**Checks:** unit 217 (3 new), phone 25. Desktop browser: 146 passed, 1 skipped, 1 out of time: `street-budget.spec.ts` on full, which walked the three heaviest views in one test, 47 s alone and over its 120 s beside four other test browsers. It is now one test per view, and all six pass; no limit was ever crossed. `forest.spec.ts` (new): one draw call of two-triangle trees, to the ridge, back after a lost graphics context, every shader links. `grain.spec.ts` (new): finer detail up close on grass and on earth, the same average colour, nothing from afar. `shadows.spec.ts` now averages patches of 9 m, as the grain lightens single pixels. Most in a street view: 71 draw calls and 414,604 triangles on full, 68 and 278,055 on light.

**Not done:** simple stand-ins for the shadows of near trees; they still cast their full shape. **Waits for the owner:** whether the forest and the ground look right.

## Phase 7. Real places (2027-01-02)

- **Footbridges:** the 8 raised bridges of the centre that street photos show now stand over the road, with decks, legs, stairs, railings and, on 6 of them, their green roofs: four along Magsaysay Avenue, two on Abanao Street, two on Governor Pack Road (`build_footbridges.py`, three landmark files). The road tiles used to draw them flat on the asphalt; they leave those lines out now. The plan's 13 were lines on the map: 11 of them are these 8 bridges, the other 2 are skipped below. Sources, photo numbers and every ESTIMATE are in `model/landmarks/footbridges.md`. Heights and widths are published nowhere, so they are estimates; the one counted stair (28 steps) agrees with them.
- **Glass fronts only where a photo shows glass:** City Hub, Citylight Tower and one block on upper Magsaysay Avenue. Until now every office and a third of the tall shops wore glass by guess. Photos show four of those plainly (Pilando Center and OpenStreetMap relations 18485434, 18486367, 18555829), and all four are plastered, so the guess is gone.
- **Courtyards:** of the 6 plain buildings with a real one, 3 got the trees the air photo shows (a convent 2, the Skating Rink at Burnham Park 12, Teacher Education at Benguet State University 7; species and heights are estimates). The other 3 are lawn or paving, which the ground's photo already showed.
- **Skipped, no usable photo:** the footbridge at the monument (way 509366025) and a 24 m arm along Baguio Center Mall (1482292046, 344560642). They stay as they were, flat. Four more mapped bridges join buildings (a hotel and its bus terminal, two inside Saint Louis University, the Cuesta buildings); the plan did not count them and they were not looked into. The courtyard of Mirador Villa is drawn beside its roof in the photo, so it was left alone.
- **`/about`** says that the footbridges follow street photos, with estimated heights.

**Found on the way, and fixed:** at night on full quality, the glow of the last street could lie over the next one as blurred lights on roofs. The models could leave a picture of whole numbers on the second texture unit, and then the browser refused every step of the glow. **It has been on the live site since 31 December** and stays there until the next push. It is only a warning in the browser, which no test listened for; `night-lights.spec.ts` now does (254 refused draws before, none after).

**Found, not fixed:** when the browser drops the graphics and gets them back, part of the ground can stay bare until the map moves on. It happens on the live site (33% of the picture in one try) and with none of our models loaded (19%), so it is older than Part 2 and not the models' doing.

**Frames against Phase 6, full, both page orders:** by day the same within the page order's own swing; at night Session Road 9.3 ms now, 9.8 before, and the skyline 7.5 now, 7.1 before, the averages of six readings each. **Light:** −1.1 to +0.2 ms in ten readings. The bridges add 9,000 to 19,000 triangles to a view of the centre and no draw call.

| Downloads | Phase 6, measured again | Now | Target |
|---|---|---|---|
| First visit | 4.64 MB, 219 files | 4.65 MB, 220 files | 4.9 MB, 230 files |
| Link to Session Road | 12.64 MB, 672 files | 12.58 and 12.84 MB, 670 and 678 files | 12.5 MB, 640 files |
| of which landmarks | 1,459 kB, 41 files | 1,500 kB, 44 files | |

The two readings of the link differ by the terrain pictures the map itself asks for (31 or 37). **It stays a little over its target,** as in Phase 6. 3D code 182,659 of 184,320 bytes gzipped (+5). Three bridge files: 50,508, 19,208 and 15,948 bytes of the 150 KiB a landmark may have, the heaviest 11,222 triangles.

**Checks:** unit 217, builder tests 56 (43 new), all 6,622 model files valid, phone 25, desktop browser 152 passed and 1 skipped, none failed. Most in a street view: 71 draw calls and 433,400 triangles on full, 68 and 293,194 on light (limits 200 and 500,000, 120 and 300,000). Bridges, buildings, roads and trees built a second time: all 5,773 files identical.

**Waits for the owner:** whether each bridge, glass front and courtyard looks right beside its photo.

## Phase 8. Release (2027-01-02)

**Not live yet:** the merge and the push wait for the owner. This section is what was checked before asking.

| Full, 1280 × 800 at 2 pixels a point | Live site | New | Draw calls |
|---|---|---|---|
| Session Road, day | 12.8 ms | 9.2 ms (29% less) | 118 → 62 |
| Close up, day | 9.9 ms | 7.8 ms (22% less) | 95 → 60 |
| Zoom 15.35, day | 9.3 ms | 6.8 ms (26% less) | 134 → 68 |
| Valley, day | 9.1 ms | 5.2 ms (43% less) | 17 → 12 |
| Skyline, day | 11.9 ms | 7.3 ms (38% less) | 143 → 74 |
| Session Road, night | 13.9 ms | 8.6 ms (38% less) | 119 → 63 |
| Close up, night | 13.6 ms | 8.0 ms (41% less) | 96 → 61 |
| Zoom 15.35, night | 12.1 ms | 8.5 ms (30% less) | 134 → 68 |
| Valley, night | 10.1 ms | 5.8 ms (43% less) | 17 → 12 |
| Skyline, night | 12.9 ms | 8.2 ms (36% less) | 144 → 75 |

The averages of both page orders. On light: 3.8 to 6.0 ms now, 5.9 to 8.6 before, 23 to 45% less, one page order only.

| Downloads, 1440 × 900 | Live site | New | Target |
|---|---|---|---|
| First visit | 6.46 MB, 296 files | 4.64 MB, 219 files | 4.9 MB, 230 files |
| Link to Session Road | 14.95 MB, 854 files | 12.58 and 12.84 MB, 670 and 678 files | 12.5 MB, 640 files |
| Homepage | 0.65 MB, 35 files | 0.66 MB, 31 files | no worse |

The live site is sent more tightly packed than a local build, so for our own files the real difference is a little larger.

**Found in the last read-through of the whole branch, and fixed:**
- **Landmark walls could come back black.** Since Phase 2 the landmarks' small pictures are pages of one texture. If the browser lost its graphics while landmarks were still loading, only the newest pages were sent again. Now every page in use is (`sendAgain()` in `pictureStack.ts`). Never live. `model-context-loss.spec.ts` failed before (6 of 10 pages missing) and passes now.
- **The privacy page** said that only the light or dark choice is kept in the browser. Since Phase 2 a slow map's lighter version is kept too, until the tab is closed. The page says so now.

3D code 182,677 of 184,320 bytes gzipped (+18).

**No database update:** the 22 landmark addresses in the database are still the right files.

**Known warnings:** `npm audit` lists four "high" ones, in `effect` and `mysql2`, new since November. Both belong to Prisma's command-line tool and are in none of the site's server files. The fix it offers is Prisma 8, a task of its own.

**Checks:** unit 217, builder tests 56, all 6,622 model files valid, lint and types clean, phone 25, desktop browser 153 passed, 1 skipped, none failed. In the run before it the new night test ran out of time beside the others; no draw was refused. It now draws a quarter of the pixels, passes five times side by side, and still finds the old fault on the live site (51 refused draws). The twelve reference views were compared with the live site's by eye, day and night.

**Still to do after the push:** the check on the live site, and a look at Vercel's errors a day later.
