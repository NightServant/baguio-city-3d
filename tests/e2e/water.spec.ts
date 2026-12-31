import { expect, test } from "@playwright/test";
import { findMap, lookAt } from "./find-map";

// Burnham Lake from above: slate blue, as in the photographs since it reopened in September 2026, without the white glare
// a polished sheet gives.
for (const theme of ["light", "dark"]) {
  test(`the lake is slate blue water, not a mirror (${theme})`, async ({ page }) => {
    await page.goto("/map?quality=full");
    await expect(page.locator("[data-map-idle='true']")).toHaveCount(1, { timeout: 30_000 });
    await findMap(page);
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await lookAt(page, [120.594665, 16.410741], 19.5, 60, -25);
    await page.waitForTimeout(3_000);
    const seen = await page.evaluate(() => {
      window.__map.redraw();
      const c = document.createElement("canvas");
      c.width = 200;
      c.height = 100;
      const x = c.getContext("2d")!, from = window.__map.getCanvas();
      x.drawImage(from, from.width * 0.3, from.height * 0.35, from.width * 0.4, from.height * 0.4, 0, 0, 200, 100); // water and boats alone
      const d = x.getImageData(0, 0, 200, 100).data, rgb: number[][] = [[], [], []];
      for (let i = 0; i < d.length; i += 4) [0, 1, 2].forEach((k) => rgb[k].push(d[i + k]));
      const white = rgb[0].filter((r, i) => Math.min(r, rgb[1][i], rgb[2][i]) > 200).length / rgb[0].length;
      return { white, median: rgb.map((a) => [...a].sort((p, q) => p - q)[a.length >> 1]) };
    });
    console.log(theme, JSON.stringify(seen));
    expect(seen.white, "white glare").toBeLessThan(0.03);
    const [r, g, b] = seen.median;
    expect(b, "blue leads").toBeGreaterThan(r);
    expect(b - r, "muted, not a swimming pool").toBeLessThanOrEqual(60);
    expect(Math.max(r, g, b), "deep").toBeLessThan(150);
  });
}
