import { expect, test } from "@playwright/test";
import { findMap, lookAt } from "./find-map";

// An open jeepney route used to keep the map redrawing for good (its dashes moved 11 times a second, and each move repainted
// the ground), and up close its line lay hidden under the 3D roads.
test("an open route lets the map rest, and shows over the 3D streets", async ({ page }) => {
  await page.goto("/map?route=PLZ-AUR");
  await expect(page.locator("[data-map-idle='true']")).toBeAttached({ timeout: 45_000 });
  await findMap(page);
  await lookAt(page, [120.5975, 16.4125], 16.5, 50);
  await page.waitForFunction(() => !!window.__map.getLayer("model-3d"), null, { timeout: 30_000 });
  await page.mouse.move(5, 400); // off the map's own hover effects
  const still = () => page.evaluate(() => new Promise<number>((done) => {
    let n = 0;
    const count = () => n++;
    window.__map.on("render", count);
    setTimeout(() => { window.__map.off("render", count); done(n); }, 1_000);
  }));
  await expect.poll(still, { timeout: 30_000, message: "frames in a second at rest" }).toBe(0);
  const route = await page.evaluate(() => {
    const ids = window.__map.getStyle().layers.map((l) => l.id);
    return { over: ids.indexOf("transit-active-beads") > ids.indexOf("model-3d"), beads: window.__map.queryRenderedFeatures({ layers: ["transit-active-beads"] }).length };
  });
  expect(route.over).toBe(true);
  expect(route.beads).toBeGreaterThan(3);
});
