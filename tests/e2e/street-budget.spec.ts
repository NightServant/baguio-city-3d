import { expect, test } from "@playwright/test";
import { findMap, lookAt } from "./find-map";

// What one frame may cost on the two heaviest streets (contract C6, 2026-12-31), and at zoom 15, where a tilted view once
// drew every house to the horizon (837,178 triangles). The plan sets light no limit there.
const LIMIT = { full: { calls: 200, triangles: 500_000 }, light: { calls: 120, triangles: 300_000 } };
const VIEWS = {
  "Session Road": [[120.5967, 16.4118], 16.5, 60, 30],
  "Burnham Park": [[120.594665, 16.410741], 17, 55, -25],
  "zoom 15": [[120.5967, 16.4118], 15.35, 60, 30],
} as const;

for (const quality of ["full", "light"] as const)
  test(`streets stay within the ${quality} budget`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(`/map?quality=${quality}`);
    await page.locator('[data-map-idle="true"]').waitFor({ timeout: 45_000 });
    await findMap(page);
    for (const [name, [center, zoom, pitch, bearing]] of Object.entries(VIEWS)) {
      if (name === "zoom 15" && quality === "light") continue;
      await lookAt(page, [...center], zoom, pitch, bearing);
      const info = () => page.evaluate(() => (window as unknown as { __renderInfo?: { calls: number; triangles: number } }).__renderInfo);
      let last = "", same = 0; // the models have arrived when the counts stand still for 3 seconds
      await expect.poll(async () => { const now = JSON.stringify(await info()); same = now === last ? same + 1 : 0; last = now; return same; },
        { timeout: 45_000, intervals: [500] }).toBeGreaterThanOrEqual(6);
      for (const theme of ["light", "dark"]) { // after dark the street lamps come on top
        await page.evaluate((t) => { document.documentElement.dataset.theme = t; window.__map.redraw(); }, theme);
        const { calls, triangles } = (await info())!;
        console.log(`${quality}, ${name}, ${theme}: ${calls} calls, ${triangles} triangles`);
        expect(triangles, `${name}: models drawn`).toBeGreaterThan(50_000);
        expect(calls, `${name}: draw calls`).toBeLessThanOrEqual(LIMIT[quality].calls);
        expect(triangles, `${name}: triangles`).toBeLessThanOrEqual(LIMIT[quality].triangles);
      }
      await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
    }
  });
