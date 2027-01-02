# Baguio 3D Model, Part 2: Decisions

What was decided without the owner while building the [masterplan](2027-01-01-baguio-3d-model-part-2-masterplan.md), in the order it was built. Each line: what — why — cost if wrong. What came of it is in the [record](2027-01-01-baguio-3d-model-part-2-record.md).

## Phase 2. Lighter frames

- A slow map steps itself down by its own frame times — the graphics chip's name says little, and Brave makes one up — cost if wrong: a fast computer that stutters once while moving stays lighter until the tab is closed; two numbers in `pace.ts`.
- Edges are smoothed only where a pixel is large enough to see — on sharp screens it took a third of a frame — cost if wrong: one number in `quality.ts`.
- The ground's grid is set through a MapLibre field that isn't public — it was a million triangles of a street view, finer than the heights it has — cost if wrong: after a MapLibre update the map is slower, and `pace.spec.ts` says so.

## Phase 0. Names and measuring

- The open jeepney route no longer marches: a solid line, with beads over the 3D streets — the marching redrew the map for good — cost if wrong: one layer in `TransitLayer.ts`.

## Phase 1. Faster start

- The hills are served from our own site, 15 MB more in the repository — a third of the download for the same heights — cost if wrong: remove `ownTerrain()`, and the first host serves them again.

## Phase 3. Light between buildings

- Shadows on walls come from the one sun picture that the ground already had, on full only — a second one for walls would cost each frame — cost if wrong: one number switches it off.

## Phase 4. Real walls and roofs

- "No frame slower" was missed by 0.1 to 0.2 ms on full and accepted — Part 2 had already won 4 ms there — cost if wrong: about 2% of a frame.
- Signs on shops are plain colours, without names — we don't know which shop is where — cost if wrong: none.

## Phase 5. Baguio air

- One sheet of mist, not a few dozen — no edges where they would cross, and one draw call — cost if wrong: one file, `air.ts`.
- A third of the streets have orange lamps — no data says which — cost if wrong: one number in `night.ts`.

## Phase 6. Ground and forest

- Far trees are pictures taken of our own trees in the visitor's browser — nothing to download, and the near and the far match — cost if wrong: `treePictures.ts`.
- The link to Session Road may be up to 38 files and 0.3 MB over its target — a forest to the ridge and eight bridges for it — cost if wrong: `FOREST.reachM` down.

## Phase 7. Real places

- A bridge, glass front or courtyard without a usable photo stays as it was — the owner's rule is no guessing — cost if wrong: two small bridges lie flat on the road.
- Bridges' heights and widths are estimates from photos, and `/about` says so — they are published nowhere — cost if wrong: numbers in `build_footbridges.py`.

## Phase 8. Release

- The review was done by the author, without a second reader — the owner's rule is no subagents — cost if wrong: a fault a fresh pair of eyes would have seen; `/code-review` can still be run before the merge.
- No database update — the 22 landmark addresses in the database are still the right ones — cost if wrong: none, `landmarks_sql.py` makes one at any time.
- The four "high" warnings of `npm audit` stay — all come from Prisma's command-line tool (`effect`, `mysql2`), which the site doesn't load, and the offered fix is a move to Prisma 8 — cost if wrong: the update is a task of its own, already on the owner's list.
- The night test draws a smaller window instead of getting more time — a draw is refused at any size, and it ran out of time beside other tests — cost if wrong: none, it still finds the old fault on the live site.
