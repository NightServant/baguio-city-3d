# Baguio 3D Model, Phase 7: Release Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans, inline. No subagents (owner, 2026-10-05). Steps use checkbox (`- [ ]`) syntax.

**Status:** Tasks 1 to 3 done 2026-12-31. Two differences: the review was done by hand, not with `/code-review`, and the phone wording of "A flat map hides the hills" is still to be checked with the owner. Task 4 waits for the owner: the migration, the merge and the push. **Needs:** Phases [0](2026-12-30-baguio-3d-model-phase-0-baseline.md) to [6](2026-12-30-baguio-3d-model-phase-6-motion.md), or whichever of them the owner decides to ship.

**Goal:** put the improved model live, with proof that it is as fast and as honest as the plan promised.

**Architecture:** nothing new is built. Everything is measured once more together, the documents are brought up to date, and the site goes live in steps that can each be undone.

**Tech stack:** Playwright, vitest, Supabase CLI, Vercel.

**Spec:** [masterplan](2026-12-30-baguio-3d-model-masterplan.md), Phase 7 and sections 5 to 7.

Earlier phases may go live on their own, each on the owner's word. This phase is the final check of the whole.

## Global constraints

- The rules in masterplan section 11 apply.
- **The migration, the merge and the push each need the owner's yes.**
- No budget is changed to make a test pass.

## Review focus

1. **A returning visitor with old files cached:** old model addresses still work, or are never asked for again. Task 4.
2. **A phone:** still flat, still no 3D downloaded. Tasks 1 and 4.
3. **A slow link (1.6 Mbit/s):** the map is usable before the models arrive. Task 1.
4. **A device with no WebGL2:** the fallback page. Task 1.
5. **Something wrong after going live:** the previous version is back within minutes. Task 4.

---

### Task 1: Measure everything together

- [ ] **Step 1:** Full gate, on a clean build.
- [ ] **Step 2:** `node model/scripts/validate_glbs.mjs`, and the audit with `--strict`. Both exit 0.
- [ ] **Step 3:** `reference_views.mjs release`, then fill in this table and put it in the ledger:

| | Phase 0 | Now | Limit |
|---|---|---|---|
| Session Road, full: calls / triangles | | | 200 / 500,000 |
| Session Road, light | | | 120 / 300,000 |
| Default view | | | 100 / 500,000 |
| Default view, model bytes | 867,076 | | 1 MiB |
| 3D runtime, gzipped | 178,859 | | 184,320 |
| Cathedral visit, model bytes | 8,449,588 | | 10,485,760 |
| Frame rate, Mac, three views | | | 60 fps |
| Frame rate, light device, three views | | | 30 fps |

- [ ] **Step 4:** Load `/map` at 1.6 Mbit/s with Chrome's throttling. The map can be moved before any model arrives.
- [ ] Any limit missed goes to the owner with the choices, before anything else in this phase.

### Task 2: Review the whole change

- [ ] Run `/code-review` on everything since the last merge. Fix what it confirms, and run the gate again.
- [ ] Search for leftovers: test switches (`?glow=off`, debug views), `__` globals outside development or `?quality=`, and unused files under `public/models/`.

### Task 3: Bring the words up to date

- [ ] **Contract:** C2, C4, C5 and C6 as in masterplan section 7, each dated.
- [ ] **`/about`:** what is measured and what is illustrative (small parts, night lights, wind). Text with "3D" goes through `Text3D`.
- [ ] **Homepage stills:** retake `public/home/hero-map.jpg` and `public/home/demo-map.jpg`, which still show September's tilted street map. Check the phone wording of "A flat map hides the hills" with the owner at the same time.
- [ ] **Masterplan and ledger:** each of the 10 requests marked done, changed or dropped, with a line on why.

### Task 4: Go live

- [ ] **Step 1:** Ask the owner to approve the migration. Check that the Supabase project is healthy, then `supabase db push --linked`. Compare three `mesh_url` rows with `index.json`.
- [ ] **Step 2:** Ask the owner to approve the merge. Fast-forward `main` and push.
- [ ] **Step 3:** Wait for the **production** deployment of `main`. `vercel.json` turns off previews of `feat/3d-model`, so it is the only build.
- [ ] **Step 4:** On the live site, run together: `E2E_BASE_URL=https://baguio-city-3d.vercel.app npx playwright test flat-map.mobile --project=mobile`, and a 1280 × 800 visit to `/map` that expects model files, no page errors and no failed requests.
- [ ] **Step 5:** If something is wrong, promote the previous deployment in Vercel first, and look for the cause afterwards. Old model files stay in the repository's history and in that deployment, so it works on its own.
- [ ] **Step 6:** Look at Vercel's runtime errors the next day.

### Task 5: Close the plan

- [ ] Update the project memory: what shipped, the final numbers, and what was left out.
- [ ] List what remains for the owner in one short message.

**Done when:** the table is complete, the live checks pass, and the owner has seen the result.
