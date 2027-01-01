# Baguio 3D Model, Part 2: Masterplan

> **Status: approved by the owner on 2027-01-01, Phase 2 first and then the others one after another.** What is built, with its numbers, is in the [record](2027-01-01-baguio-3d-model-part-2-record.md). Work runs inline, with no subagents (owner rule, 2026-10-05).

**Goal:** the map starts faster, runs lighter, and its ordinary buildings, air and ground look as real as the landmarks, trees and lake already do.

**The owner's order of importance:** website speed and performance first, then cinematic realism. So the first phases save time and bytes, and the later ones may spend only what was saved.

**Covers:** the owner's request of 2027-01-01: 10 architecture ideas, 60 graphics techniques and 3 GitHub projects. Section 3 says what became of each one.

---

## 1. Where the map stands today

Measured 2027-01-01 on the live site (`14aba4cb`), read only, on an Apple M4 in Chrome. Full quality, 1440 × 900 for downloads, 1280 × 800 at 2 pixels a point for frames.

### Speed

| Finding | Number |
|---|---|
| The homepage is already fast | main picture at 0.6 s, 648 kB, no long pauses |
| A first visit to the map is heavy | 294 files, 6.4 MB: satellite photo 2.8, terrain heights 1.9, code 0.75, models 0.6 |
| A link straight to Session Road is heavier | 859 files, 15.1 MB: photo 6.2 (452 files), models 4.5 (304 files), terrain 3.2 |
| The photo and the terrain come over HTTP/1.1 | a browser fetches at most six files at a time from such a server |
| Roof pictures are fetched for nothing | on a direct link, 64 photo tiles (733 kB) are fetched for the opening view and dropped on the way to the place |
| Terrain heights can be packed smaller | about 77 kB a tile now; 34 kB as lossless WebP with heights to 25 cm (12 tiles tried) |
| A frame is held up by the graphics chip, not the processor | Session Road: 7.6 ms by day, of which 1.3 to 1.5 is the processor |
| Night costs more | 10.5 ms, 2.9 more than day |
| The ground itself draws more than all our models | 1.08 million triangles at Session Road and 1.66 million close up, against about 427,000 of ours |
| Landmarks make most of our draw calls | 94 of 118, because 178 of their materials each have a picture of their own |
| Room left for 3D code | 8,435 of 184,320 bytes |

What each thing costs at Session Road by day, by leaving it out in turn: ground 1.1 ms, landmarks 1.1, houses 0.8, names 0.5, roads 0.3, trees 0.2. No single thing is the problem.

A first attempt at these numbers was wrong, because the chip changes speed as it warms up. They now come from interleaved readings, where the same picture measured twice agrees within 0.2 ms. They can't be compared with Part 1's older readings.

### Looks

From six views of the live city, in order of how much they hurt:

1. **Every ordinary wall has the same punched window,** on mint, lilac and cream. There are 128,028 such buildings.
2. **No building casts a shadow on another.** Shadows fall on the ground only, so streets look flat.
3. **The centre is striped in toy-bright blue, purple, teal and yellow.**
4. **The air is empty.** Haze only appears on tilted views, the sky is a plain gradient, and Baguio's fog is missing.
5. **The ground blurs up close,** since the photo has about 0.6 m to a pixel.
6. **Trees are brighter than the forest in the photo,** and stop 1.4 km from the centre of the view.
7. **Place names are cut up by trees and buildings** (found at the release of Part 1).
8. **Footbridges lie flat on the road.** The centre has 13 within 700 m of Session Road, drawn as pavement.

### What Baguio is built of

From the OpenStreetMap data behind the model. It decides which architecture ideas belong here:

| Fact | Number |
|---|---|
| Houses with a gable roof already | 94,209 of 128,028 |
| Houses outside the centre still under a flat roof | 10,510, mostly L-shaped or odd outlines |
| Buildings of 5 storeys or more | 325. Of 8 or more: 19. None is tagged above 10 |
| Buildings with an inner courtyard of 100 m² or more | 6, and their courtyards are already open |
| Buildings with a real height in the data | 862. All others are estimates, as `/about` says |
| Railways | 0 |

## 2. Approaches

| | A. Add the effects as listed | **B. Save first, then spend (recommended)** | C. Change the engine |
|---|---|---|---|
| What | A chain of full-screen effects: ray-marched clouds, god rays, motion blur, mirror reflections | Lighter start and frames, then light, walls, air and ground, mostly computed once and reused | Rebuild in Godot with Terrain3D, or buy photoreal tiles |
| Look | Cinematic in a still, smeared names in motion | Real from the street to the horizon | Best |
| Speed | Each full-screen effect costs on every pixel of every frame | No view slower than today | A much larger download before anything shows (ESTIMATE) |
| Verdict | Against the owner's first priority | **Recommended** | Throws away the website, or needs a paid key |

## 3. What became of each idea

### Architecture

| Idea | In? | Why, and how |
|---|---|---|
| Gable roof | **yes** | Baguio's commonest roof. Real eaves, and gables for the L-shaped houses that are still flat (Phase 4) |
| Curtain wall | **yes** | For the glass-fronted buildings of the centre only (Phases 4 and 7) |
| Stepped massing | **yes, small** | No towers here, but a set-back top floor breaks up the 325 taller blocks (Phase 4) |
| Skybridge | **yes, as footbridges** | The 13 real ones in the centre are lifted off the road (Phase 7) |
| Courtyard | **yes, small** | The 6 real ones get the lawn or trees the photo shows (Phase 7) |
| Green roof | already there | SM's roof garden is modelled. No other is in the data |
| Mansard roof | no | A Paris roof. None is tagged in Baguio |
| Arcade with a railway | no | No railway and no viaduct |
| Gothic architecture | no | The Cathedral was rebuilt from photos in Part 1, and no source read for this plan calls it Gothic |
| Deconstructivism | no | No such building in the data |

### Techniques

**In this plan (23):**

| Technique | Where | In what form |
|---|---|---|
| Draw call batching; level of detail; emissive and bloom | Phase 2 | Landmarks share pictures; a coarser ground grid; a cheaper glow |
| Soft directional shadows; soft shadows; shadow mapping; light baking; ambient occlusion | Phase 3 | The shadow picture we already draw once per view is also read by walls |
| Global illumination; HDRI sky | Phase 3 | Stand-ins: walls take a tint from the ground below, glass takes the sky's colours. Nothing to download |
| Trim sheets; procedural generation; PBR textures; normal maps; roughness maps | Phase 4 | One shared picture of wall parts, arranged by rule. Relief and shine on full quality only |
| Sky shader; volumetric clouds; ray-marched vapor; volumetric lighting; color grading; black body radiation | Phase 5 | Soft sheets of mist and cloud, haze that warms toward the sun, one colour curve, lamp colours by temperature. No ray marching |
| Domain warping | Phases 5, 6 | Bends our own noise, so mist and grass don't look tiled |
| Billboard imposters | Phase 6 | Far trees as pictures made from our own trees |

**Already in the map (12), kept:** frustum culling, object pooling, mesh quantization, tree shaking, ACES tone mapping, PBR materials, procedural noise, canvas textures, GPU instancing, leaf translucency, subsurface scattering (as that leaf glow), photoscanned assets (five road surfaces; more would be too heavy).

**Left out (25):**

| Technique | Why |
|---|---|
| Procedural terrain, ridged fractal terrain, displacement mapping | Baguio's hills are real measurements. Invented ones would be false |
| Ocean wave spectrum, rigid-body physics, racing line AI, audio synthesis, clearcoat, clearcoat flake shader | No sea, no falling objects, no racing cars, no sound on this map |
| HUD overlay | The map has its controls |
| Motion blur, per-object motion blur, heat haze distortion, god rays | Full-screen passes that smear place names and cost every frame |
| Ray marching, volumetric smoke, volumetric dust, particle simulation | The dearest way to draw air. Phase 5 does it with a few soft sheets |
| Planar reflections, real-time reflections | Draw the city twice for one lake |
| High poly mesh | The opposite of speed. Detail goes into the shared wall picture |
| Parallax occlusion mapping, cascaded shadow maps | Many reads per pixel. At the map's closest view a window is about 30 pixels wide (ESTIMATE), and one shadow picture sized to the view is enough |
| Occlusion culling | All the houses together cost 0.8 ms, and a view from above hides few of them |
| Loft geometry | Nothing in this plan needs it |

### The three GitHub projects

All three are MIT-licensed and active. None goes onto the website.

| Project | What it is | Use here |
|---|---|---|
| [Terrain3D](https://github.com/TokisanGames/Terrain3D) | A terrain add-on for the Godot 4 game engine, in C++ | Can't run in a browser. Two of its ideas are used: a ground grid that gets coarser where detail doesn't show (Phase 2), and simple stand-ins for tree shadows (Phase 6) |
| [Material Maker](https://github.com/RodZill4/material-maker) | A desktop program that makes textures | Could draw Phase 4's wall picture. Blender is already installed here and can too, so it comes first. Material Maker stays the second choice |
| [FastNoiseLite](https://github.com/Auburn/FastNoiseLite) | A noise library | Its shader file is 98 kB and it can't make noise that tiles without a seam, which we need. Our own small generator does. Only the domain warping idea is used |

## 4. Phases

| Phase | What the visitor gets | Size | Rebuilds models? |
|---|---|---|---|
| 0. Names and measuring | Readable place names | small | no |
| 1. Faster start | The map opens sooner, with a third less to download | medium | roads |
| 2. Lighter frames | Smoother movement, above all at night and on older laptops | medium | landmarks |
| 3. Light between buildings | Buildings shade each other; glass shows the sky | medium | no |
| 4. Real walls and roofs | Ordinary streets that look like Baguio | large | houses, centre |
| 5. Baguio air | Mist in the valleys, clouds, a warmer sun side | medium | no |
| 6. Ground and forest | Sharp ground up close, forest to the ridge | medium | trees |
| 7. Real places | Footbridges, glass fronts, courtyards | medium | a few |
| 8. Release | All of it live | small | no |

```
0 Names, measuring ─> 1 Faster start ─> 2 Lighter frames ─> 3 Light ─> 4 Walls, roofs ─> 7 Real places ─┐
                                                              ├─> 5 Air ────────────────────────────────┼─> 8 Release
                                                              └─> 6 Ground, forest ─────────────────────┘
```

Each phase can go live on its own, on the owner's word.

### Phase 0. Names and measuring (small)

- **Names on top.** The 3D layer moves under the map's first name. Tried on the live site in a test browser: names, road numbers, pins and terminals all become readable. Check that jeepney routes and the "Through time" overlay still draw correctly, and that the ground isn't painted twice per frame.
- **Two measuring scripts** join `model/scripts/`: what a first visit downloads, and what each part of a frame costs, read interleaved.
- **Reference pictures:** Part 1's six views, plus the six used for section 1.

**Done when:** a browser test proves a name stays readable in front of a building, and today's numbers are in the ledger.

### Phase 1. Faster start (medium)

- **Roof photos only when they show.** No close-up roof texture below zoom 15, where the city-wide one is enough, and none while the camera is flying. Saves 64 files and about 0.7 MB on a first visit.
- **Our own copy of the terrain heights:** WebP, heights to 25 cm, served from our site over HTTP/2.
  - Saves about 0.9 MB of 1.9 on a first visit, and 1.8 of 3.2 on a link to Session Road (ESTIMATE from 12 tiles).
  - First list every tile the views ask for, out to the horizon, so no edge of the map goes flat.
  - The ground may move by at most 0.17 m. `ground-fit.spec.ts` must still pass. The Mapzen credit stays.
- **Direct links open near the place,** with a short glide in, instead of loading the whole city first.
- **Fewer road files.** Half of the 5,755 are under 5 kB. Neighbours are packed together, so Session Road asks for about 150 model files, not 304.

**Done when:** the targets in section 5 are met on three runs, and the six views match Phase 0's.

### Phase 2. Lighter frames (medium)

- **Coarser ground grid:** 64 steps a tile, not 128. Tried: 0.5 ms less, and 0.9% of pixels visibly different. This sets an internal value of MapLibre, so it is guarded, and a test fails if an upgrade renames it. Roads and lawns must not sink into the ground.
- **Landmarks share pictures.** Their 178 pictures go into a few shared stacks: 94 draw calls become 30 or fewer. Saves up to 1.1 ms (ESTIMATE).
- **Cheaper night.** First find where the 2.9 ms goes, then shrink it to 1.5 or less.
- **The map checks itself.** If it runs slowly in the first seconds of moving, it lowers its sharpness one step and switches off glow and motion for that visit. This protects the older laptops and tablets that couldn't be tested.
- **Light quality back inside its limits** at zoom 15.35 over Session Road, which Part 1 left over.

**Done when:** the frame targets in section 5 are met, and the six views look the same by day and night.

### Phase 3. Light between buildings (medium)

The best value for looks: no model is rebuilt and nothing is downloaded.

- **Shadows on walls.** The sun's shadow picture exists already and is drawn only when the view rests. Walls read it too, with soft edges. Roofs that show the photo skip it, as the photo has real shadows.
- **Darker gaps.** Narrow spaces and the feet of walls get less sky light, on every quality.
- **Ground colour on walls.** The lowest storey takes a faint tint from the photo beside it: green by a lawn, grey by a road.
- **Sky in the glass.** Windows take the sky's colour for the angle they are seen at, by a few lines of arithmetic.

**Done when:** the owner likes the before and after, no shadow flickers while moving, and it costs at most 0.8 ms at Session Road.

### Phase 4. Real walls and roofs (large)

The biggest visible change. Photos of ordinary Baguio streets are collected first, and the newest win (owner, 2026-12-31).

- **One wall picture for the whole city,** 1,024 × 1,024, drawn by us from the photos: plastered wall with sliding windows and grilles, concrete frame with block infill, shopfronts with shutters and signboards, strips of glass, balcony railing, corrugated sheet. At most 150 kB, plus at most 100 kB of relief and shine for full quality.
- **Four kinds of building,** not one: house, shophouse, mid-rise, glass front. The kind fits in the two bits that hold the wall colour today, so tiles don't grow. Which window goes where comes from the building's own number, so no two neighbours match.
- **Roofs:** eaves that stick out, gables for the L-shaped houses, a parapet round flat roofs, and a set-back top floor on buildings of 5 storeys or more.
- **Calmer colours in the centre,** read from photos of Session Road.
- **Honest:** ordinary buildings stay illustrative. `/about` says so already and gains a line.

**Done when:** the owner approves a house street, Session Road and a mid-rise street beside photos; street views stay within 200 calls and 500,000 triangles; and no frame is slower than before the phase.

### Phase 5. Baguio air (medium)

- **Mist in the valleys:** a few dozen soft sheets lying in the lowest ground, drifting slowly. Full quality only, and still when motion is off.
- **Haze with height and sun:** thicker low down, warmer toward the sun, the same on ground and models.
- **Sky:** thin high clouds and a soft sun glow, drawn only when the sky is in view.
- **One colour curve** over photo and models together, for a film look with no full-screen pass.
- **Street lamps by temperature:** older ones orange, newer ones white.

Directions stay as in the photo: its shadows are fixed at one October morning, so a sunset would clash with the ground.

**Done when:** the owner likes it at the default view, over a valley and at night; names stay sharp; and it costs at most 1.0 ms.

### Phase 6. Ground and forest (medium)

- **Detail up close:** from zoom 17, grass, soil and paving grain is laid over the blurred photo, chosen by the photo's own colour. It is painted into the ground's tiles once, so moving the map costs nothing extra.
- **Trees match the photo:** each takes part of its colour from the forest under it.
- **Forest to the ridge:** beyond 450 m a tree becomes a flat picture, made at start from our own trees. The forest then reaches 3 km instead of 1.4, with no more triangles than today (about 53,000).

**Done when:** no ring shows where near trees become pictures, the view has no more triangles than before, and downloads stay within section 5.

### Phase 7. Real places (medium)

Only what photos prove; a place with no usable photo is skipped and listed.

- **Footbridges:** the 13 in the centre become raised decks with stairs and railings. The 4 that the data says are roofed get roofs.
- **Glass fronts:** the named buildings of the centre that really have them.
- **Courtyards:** the 6 real ones.

**Done when:** the owner approves each beside its photo, and every landmark limit of Part 1 still holds.

### Phase 8. Release (small)

- The full gate, both measuring scripts, and the twelve views again.
- Ledger, decisions and `/about` updated.
- Any database update, the merge and the push, each on the owner's word. Then the check on the live site, and a look at Vercel's errors a day later.

## 5. Limits and targets

Every limit of Part 1 stays. New targets, on the same machine and by the same scripts as section 1:

| | Today | Target |
|---|---|---|
| First visit to the map | 6.4 MB, 294 files | 4.9 MB, 230 files |
| Link straight to Session Road | 15.1 MB, 859 files | 12.5 MB, 640 files |
| Session Road, by day | 7.6 ms | 6.5 after Phase 2; never above 7.6 after that |
| Session Road, by night | 10.5 ms | 8.5 after Phase 2; never above 10.5 |
| Close up (zoom 17.8), by day | 8.1 ms | 7.0 after Phase 2; never above 8.1 |
| 3D code | 175,885 bytes | at most 184,320, as before |
| Homepage | 0.6 s, 648 kB | no worse |

The download targets are for after Phase 1. The later phases may add at most 0.5 MB to them in all.

**Tightest limit: 8,435 bytes of code.** The plan needs about 6,000 (ESTIMATE). If something doesn't fit, that thing is dropped. The limit isn't moved.

## 6. What each device gets

| | Phones | Light (tablets, older laptops) | Full |
|---|---|---|---|
| Flat 2D map, unchanged | yes | | |
| Readable names, faster start, lighter ground | | yes | yes |
| New walls, roofs, colours, footbridges | | yes | yes |
| Darker gaps, tree colours, ground detail | | yes | yes |
| Sun shadows on walls, sky in glass, relief and shine | | no | yes |
| Haze and colour curve | | yes | yes |
| Drifting mist, clouds | | no | yes |

## 7. Risks

| Risk | Answer |
|---|---|
| Realism eats the speed that was won | The frame limits in section 5 are checked at the end of every phase |
| Our shadows clash with the photo's | Same sun direction; only walls take them |
| The wall picture shows as a repeating pattern | Each building starts at its own place in it. The owner sees a street before the whole city is built |
| The coarser ground grid lets roads sink | Checked at steep places first; the step is dropped if any road sinks |
| MapLibre changes its internals | Guarded, with a test for each internal value used |
| The Mac's disk is nearly full (3.3 GB free) | Needs clearing before Phase 4, which rebuilds the houses |

## 8. For the owner to decide

| Question | Recommended |
|---|---|
| Approach and order | B, phases 0 to 8 as listed |
| Mist: always there, or behind a button? | Always, but light, and only in the valleys. A button is one more control for everyone |
| May the centre's colours change? They were approved in October as they are | Yes, toward photos of Session Road, shown beside them first |
| Go live after each phase, or once at the end? | After Phase 2 (speed), after Phase 4 (walls), and at the end |

Rules for working, truth, testing and committing are those of [Part 1, section 11](2026-12-30-baguio-3d-model-masterplan.md).
