import { expect, test } from "@playwright/test";
import { findMap, lookAt } from "./find-map";

// Burnham Park's lawns show the satellite photograph on a model. With the models hidden the same photograph shows on
// the ground: a visitor must not see where one ends and the other begins.
for (const theme of ["light", "dark"]) {
  test(`the photograph has one colour on the models and on the ground (${theme})`, async ({ page }) => {
    await page.goto("/map");
    await expect(page.locator("[data-map-idle='true']")).toHaveCount(1, { timeout: 30_000 });
    await findMap(page);
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await lookAt(page, [120.59345, 16.4129], 18.5);
    await page.waitForTimeout(3_000); // the models and their photograph follow the map's own tiles
    const off = await page.evaluate(() => {
      const map = window.__map;
      const shot = () => {
        map.redraw();
        const c = document.createElement("canvas");
        c.width = 640;
        c.height = 400;
        const x = c.getContext("2d")!;
        x.drawImage(map.getCanvas(), 0, 0, 640, 400);
        return x.getImageData(0, 0, 640, 400).data;
      };
      const on = shot();
      // the shadows go too: the ground under a roof lies in the building's own
      for (const id of ["model-3d", "model-shadows"]) map.setLayoutProperty(id, "visibility", "none");
      const bare = shot();
      const d: number[][] = [[], [], []];
      for (let i = 0; i < on.length; i += 4) {
        const e = [0, 1, 2].map((k) => on[i + k] - bare[i + k]);
        if (e.some((v) => v !== 0)) e.forEach((v, k) => d[k].push(v)); // only where a model is drawn
      }
      return { share: d[0].length / (on.length / 4), median: d.map((a) => a.sort((p, q) => p - q)[a.length >> 1]) };
    });
    console.log(theme, JSON.stringify(off));
    expect(off.share, "models cover the view").toBeGreaterThan(0.3);
    for (const v of off.median) expect(Math.abs(v), JSON.stringify(off)).toBeLessThanOrEqual(6);
  });
}
