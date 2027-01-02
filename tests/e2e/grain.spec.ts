import { expect, test, type Page } from "@playwright/test";
import { findMap, lookAt } from "./find-map";

// Up close, grass, soil and paving get a grain over the blurred photograph (ShadowLayer.ts), and keep its colour.
// Both are out of every shadow of ours.
const GRASS: [number, number] = [120.5945, 16.4096], EARTH: [number, number] = [120.5957, 16.4116];

/** The ground alone, with and without what we paint on it: how much neighbouring pixels differ, and the average colour. */
const ground = (page: Page) =>
  page.evaluate(() => {
    const map = window.__map, N = 240;
    const look = () => {
      map.redraw();
      const c = document.createElement("canvas");
      c.width = c.height = N;
      const x = c.getContext("2d")!, from = map.getCanvas();
      x.drawImage(from, (from.width - N) / 2, (from.height - N) / 2, N, N, 0, 0, N, N);
      const d = x.getImageData(0, 0, N, N).data, rgb = [0, 0, 0];
      let rough = 0;
      for (let i = 0; i < d.length; i += 4) {
        for (let j = 0; j < 3; j++) rgb[j] += d[i + j] / (N * N);
        if ((i / 4) % N) rough += Math.abs(d[i + 1] - d[i - 3]) / (N * N);
      }
      return { rough, rgb };
    };
    map.setLayoutProperty("model-3d", "visibility", "none");
    for (const l of map.getStyle().layers) if (l.type === "symbol") map.setLayoutProperty(l.id, "visibility", "none");
    const painted = look();
    map.setLayoutProperty("model-shadows", "visibility", "none");
    const bare = look();
    for (const id of ["model-3d", "model-shadows"]) map.setLayoutProperty(id, "visibility", "visible");
    return { rougher: painted.rough / bare.rough, tint: painted.rgb.map((v, j) => v / bare.rgb[j]) };
  });

test("the ground has a grain up close, in the photograph's own colour", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/map?quality=light");
  await page.locator('[data-map-idle="true"]').waitFor({ timeout: 45_000 });
  await findMap(page);
  const at = async (where: [number, number], zoom: number) => {
    await lookAt(page, where, zoom);
    const painted = () => page.evaluate(() => (window.__map.getLayer("model-shadows") as unknown as { implementation?: { terrainTileRevision: number } })?.implementation?.terrainTileRevision ?? 0);
    await expect.poll(painted, { timeout: 45_000 }).toBeGreaterThan(1);
    await page.waitForTimeout(3_000);
    return ground(page);
  };
  const grass = await at(GRASS, 18.5), earth = await at(EARTH, 18.5), far = await at(GRASS, 15.2);
  console.log(JSON.stringify({ grass, earth, far }));
  for (const near of [grass, earth]) {
    expect(near.rougher, "finer detail up close").toBeGreaterThan(1.5);
    for (const t of near.tint) expect(Math.abs(t - 1), "the same colour").toBeLessThan(0.05);
  }
  expect(far.rougher, "nothing to see from afar").toBeLessThan(1.15);
});
