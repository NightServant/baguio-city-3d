import { expect, test } from "@playwright/test";
import { findMap, lookAt } from "./find-map";

// Place names stand in front of the 3D city: the buildings used to be drawn over them and left half-words
// (docs/superpowers/plans/2027-01-01-baguio-3d-model-part-2-masterplan.md, phase 0).
test.use({ viewport: { width: 1000, height: 640 } });
test("the 3D city hides no part of a name", async ({ page }) => {
  await page.goto("/map?quality=light");
  await expect(page.locator("[data-map-idle='true']")).toBeAttached({ timeout: 45_000 });
  await findMap(page);
  await lookAt(page, [120.5967, 16.4118], 16.5, 60, 30);
  await page.waitForFunction(() => !!window.__map.getLayer("model-3d"), null, { timeout: 30_000 });
  await page.waitForTimeout(4_000); // the buildings come in and the names stop fading
  const seen = await page.evaluate(async () => {
    const map = window.__map, settle = () => new Promise<void>((done) => setTimeout(done, 700));
    const names = map.getStyle().layers.filter((l) => l.type === "symbol" && l.layout?.visibility !== "none").map((l) => l.id);
    const shot = () => {
      map.redraw();
      const c = document.createElement("canvas"), from = map.getCanvas(), x = c.getContext("2d")!;
      [c.width, c.height] = [from.width, from.height];
      x.drawImage(from, 0, 0);
      return x.getImageData(0, 0, c.width, c.height).data;
    };
    const model = map.style._layers["model-3d"] as unknown as { implementation: { render: (...a: unknown[]) => void } };
    const draw = model.implementation.render;
    /** The pixels the names change, with the city drawn or without it. */
    const named = async (city: boolean) => {
      model.implementation.render = city ? draw : () => {};
      const a = shot();
      for (const id of names) map.setPaintProperty(id, "text-opacity", 0);
      await settle();
      const b = shot();
      for (const id of names) map.setPaintProperty(id, "text-opacity", 1);
      await settle();
      const at = new Set<number>();
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 90) at.add(i);
      return at;
    };
    const bare = await named(false), city = await named(true);
    return { bare: bare.size, kept: [...bare].filter((i) => city.has(i)).length };
  });
  console.log(JSON.stringify(seen));
  expect(seen.bare).toBeGreaterThan(300);
  expect(seen.kept / seen.bare, "share of the names' pixels still there with the city").toBeGreaterThan(0.7); // on a pale roof some of a letter's edge changes little
});
