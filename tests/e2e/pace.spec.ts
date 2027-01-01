import { expect, test } from "@playwright/test";
import { findMap } from "./find-map";

// A laptop that can't keep up steps down by itself (lib/map/pace.ts). Its slowness is put on here: 60 ms of work in every frame.
test("a slow computer gets a lighter map after one movement, and keeps it on the next page", async ({ page }) => {
  await page.addInitScript(() => {
    const ask = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => ask((t) => {
      if ((window as unknown as { __slow?: boolean }).__slow) for (const end = performance.now() + 60; performance.now() < end; );
      f(t);
    });
  });
  const open = async () => {
    await page.goto("/map");
    await expect(page.locator("[data-map-idle='true']")).toBeAttached({ timeout: 45_000 });
    await findMap(page);
    await page.waitForFunction(() => !!window.__map.getLayer("model-3d"), null, { timeout: 30_000 });
  };
  const sharpness = () => page.evaluate(() => window.__map.getPixelRatio());
  const move = () => page.evaluate(() => new Promise<void>((done) => {
    window.__map.once("moveend", () => done());
    window.__map.easeTo({ bearing: window.__map.getBearing() + 40, duration: 2_500 });
  }));
  await open();
  expect(await page.evaluate(() => (window.__map as unknown as { terrain: { meshSize: number } }).terrain.meshSize), "MapLibre still takes our ground grid (lib/map/sources.ts)").toBe(64);
  const before = await sharpness();
  await page.evaluate(() => { (window as unknown as { __slow: boolean }).__slow = true; });
  for (let i = 0; i < 3 && (await sharpness()) === before; i++) await move(); // full steps to light first, which on this screen has the same pixels
  const after = await sharpness();
  expect(after).toBeLessThan(before);
  await open();
  expect(await sharpness()).toBe(after);
});
