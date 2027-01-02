import { expect, test, type Page } from "@playwright/test";
import { findMap, lookAt } from "./find-map";

// The shadows on the ground (ShadowLayer.ts) use MapLibre's experimental renderToTerrainTile, so its version is pinned:
// run this file again with every update of maplibre-gl.
const PARK: [number, number] = [120.59345, 16.4129];

/** Waits until the shadow picture has been painted, then until the map stops drawing. */
async function settle(page: Page) {
  await expect.poll(() => page.evaluate(() => (window.__map.getLayer("model-shadows") as unknown as { implementation?: { terrainTileRevision: number } })
    ?.implementation?.terrainTileRevision ?? 0), { timeout: 45_000 }).toBeGreaterThan(1);
  await expect.poll(() => page.evaluate(async () => {
    let frames = 0;
    const count = () => frames++;
    window.__map.on("render", count);
    await new Promise((r) => setTimeout(r, 1_500));
    window.__map.off("render", count);
    return frames;
  }), { message: "an idle map stops redrawing", timeout: 45_000 }).toBe(0);
}

/** How the shadows change the bare ground, in patches wide enough to even out its grain: the share of it they darken, and
 *  how much of it they lighten. */
const ground = (page: Page) =>
  page.evaluate(() => {
    const map = window.__map;
    const P = 32, shot = () => { // the average of each patch of 32 x 32 pixels, about 9 m
      map.redraw();
      const c = document.createElement("canvas"), from = map.getCanvas(), w = Math.floor(from.width / P), h = Math.floor(from.height / P);
      c.width = w * P;
      c.height = h * P;
      const x = c.getContext("2d")!, out = new Float32Array(w * h * 4);
      x.drawImage(from, 0, 0);
      const d = x.getImageData(0, 0, w * P, h * P).data;
      for (let i = 0; i < d.length; i++) out[(Math.floor(i / 4 / (w * P * P)) * w + Math.floor(((i / 4) % (w * P)) / P)) * 4 + (i % 4)] += d[i] / (P * P);
      return out;
    };
    map.setLayoutProperty("model-3d", "visibility", "none");
    const shaded = shot();
    map.setLayoutProperty("model-shadows", "visibility", "none");
    const bare = shot();
    for (const id of ["model-3d", "model-shadows"]) map.setLayoutProperty(id, "visibility", "visible");
    let darker = 0, lighter = 0;
    for (let i = 0; i < bare.length; i += 4) {
      const d = shaded[i] + shaded[i + 1] + shaded[i + 2] - bare[i] - bare[i + 1] - bare[i + 2];
      if (d < -9) darker++;
      if (d > 9) lighter++;
    }
    return { darker: darker / (bare.length / 4), lighter: lighter / (bare.length / 4) };
  });

async function open(page: Page, quality: string) {
  await page.goto(`/map?quality=${quality}`);
  await page.locator('[data-map-idle="true"]').waitFor({ timeout: 45_000 });
  await findMap(page);
  await lookAt(page, PARK, 18);
  await settle(page);
}

for (const quality of ["full", "light"])
  test(`models darken the ground beside them, under the map's names (${quality})`, async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, quality);
    const order = await page.evaluate(() => {
      const ids = window.__map.getLayersOrder(), first = ids.find((id) => window.__map.getLayer(id)?.type === "symbol" && window.__map.getLayoutProperty(id, "visibility") !== "none");
      return { shadows: ids.indexOf("model-shadows"), names: ids.indexOf(first!), models: ids.indexOf("model-3d") };
    });
    expect(order, "shadows, then the models, then the names").toEqual({ shadows: order.names - 2, models: order.names - 1, names: order.names });
    const change = await ground(page);
    console.log(quality, JSON.stringify(change));
    expect(change.darker).toBeGreaterThan(0.03);
    expect(change.lighter).toBeLessThan(0.001);
  });

test("the shadows come back after a lost context and a theme switch", async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page, "full");
  await page.evaluate(async () => {
    const ext = window.__map.getCanvas().getContext("webgl2")!.getExtension("WEBGL_lose_context")!;
    ext.loseContext();
    await new Promise((r) => setTimeout(r, 500));
    ext.restoreContext();
    await new Promise((r) => setTimeout(r, 500));
  });
  await settle(page);
  expect((await ground(page)).darker, "after the lost context").toBeGreaterThan(0.03);
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.waitForTimeout(1_000);
  await settle(page);
  const night = await ground(page);
  console.log("night", JSON.stringify(night));
  expect(night.darker, "at night, the foot of things only").toBeGreaterThan(0.005);
  expect(errors).toEqual([]);
});
