import { expect, test } from "@playwright/test";
import { findMap, lookAt } from "./find-map";

// MapLibre 5 read a pixel back from the GPU for the position of every mouse and touch event over 3D terrain, stalling
// the frame. Version 6 works positions out on the processor, so a drag must read nothing back.
test("dragging the map reads nothing back from the GPU, and a click on a slope still lands where it points", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __reads: number };
    w.__reads = 0;
    const read = WebGL2RenderingContext.prototype.readPixels;
    WebGL2RenderingContext.prototype.readPixels = function (...args: unknown[]) {
      w.__reads++;
      return (read as (...a: unknown[]) => void).apply(this, args);
    };
  });
  await page.goto("/map");
  await expect(page.locator("[data-map-idle='true']")).toBeAttached({ timeout: 45_000 });
  await findMap(page);
  await lookAt(page, [120.62745, 16.419638], 16.5, 60, -60); // the slopes of Mines View
  const reads = () => page.evaluate(() => (window as unknown as { __reads: number }).__reads);
  const before = await reads();
  await page.mouse.move(700, 450);
  await page.mouse.down();
  await page.mouse.move(400, 500, { steps: 30 });
  await page.mouse.up();
  expect((await reads()) - before, "GPU read-backs during a drag").toBe(0);

  await page.waitForFunction(() => !window.__map.isMoving());
  await page.evaluate(() => {
    window.__map.once("click", (e) => {
      const p = window.__map.project(e.lngLat);
      Object.assign(window, { __click: { height: window.__map.queryTerrainElevation(e.lngLat), off: p.dist(e.point) } });
    });
  });
  await page.mouse.click(640, 520);
  const click = await page.waitForFunction(() => (window as unknown as { __click?: { height: number; off: number } }).__click);
  const { height, off } = await click.jsonValue() as { height: number; off: number };
  expect(height, "the ground under the click, metres").toBeGreaterThan(1_000); // on the hills, not at sea level
  expect(off, "pixels between the click and where its position draws").toBeLessThan(3);
});
