import { expect, test } from "@playwright/test";
import { findMap } from "./find-map";

// A direct link opens over its place: it used to load the whole city first and fly there from it, which cost a link to
// Session Road more than twice the download of the plain map.
test("a direct link opens near its place, not over the whole city", async ({ page }) => {
  const place = [120.6277, 16.4196]; // Mines View, 3.5 km from where the plain map opens
  await page.addInitScript(() => {
    new MutationObserver((_, watch) => {
      if (!document.querySelector("[data-map-idle='true']")) return;
      watch.disconnect();
      (window as unknown as { __idleAt: number }).__idleAt = performance.now();
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-map-idle"] });
  });
  const wide: string[] = [];
  const x = (lng: number, z: number) => Math.floor(((lng + 180) / 360) * 2 ** z);
  page.on("request", (r) => { // photo tiles of the plain map's own middle, 4 tiles or more from the place: 3 away can be the far hills behind it
    const t = /World_Imagery\/MapServer\/tile\/(\d+)\/\d+\/(\d+)/.exec(r.url());
    if (t && +t[1] >= 15 && Math.abs(+t[2] - x(120.5925, +t[1])) <= 1 && Math.abs(+t[2] - x(place[0], +t[1])) >= 4) wide.push(r.url());
  });
  await page.goto(`/map?focus=${place.join(",")}`);
  await expect(page.locator("[data-map-idle='true']")).toBeAttached({ timeout: 45_000 });
  await findMap(page);
  const c = await page.evaluate(() => window.__map.getCenter());
  expect(Math.hypot(c.lng - place[0], c.lat - place[1]), "degrees from the place at the first idle").toBeLessThan(0.003);
  expect(wide, "photo tiles of the city's middle").toEqual([]);
  await expect.poll(() => page.evaluate(() => window.__map.getZoom()), { timeout: 15_000 }).toBeCloseTo(16, 1);
});

test("a park's lawns wait for the photograph they show", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const w = window as unknown as { __THREE_DEVTOOLS__: EventTarget; __scene: unknown };
    w.__THREE_DEVTOOLS__ = new EventTarget();
    w.__THREE_DEVTOOLS__.addEventListener("observe", (e) => { if ((e as CustomEvent).detail.isScene) w.__scene = (e as CustomEvent).detail; });
  });
  // the models' photograph comes as images, the map's own as fetches
  let letThrough = () => {};
  const held = new Promise<void>((r) => (letThrough = r));
  await page.route(/World_Imagery/, async (r) => {
    if (r.request().resourceType() === "image") await held;
    await r.continue();
  });
  const lawns = () => page.evaluate(() => {
    const drawn: boolean[] = [];
    (window as unknown as { __scene?: { traverse(f: (o: { material?: { customProgramCacheKey(): string }; layers: { mask: number } }) => void): void } }).__scene
      ?.traverse((o) => { if (o.material?.customProgramCacheKey().startsWith("imagery-ground")) drawn.push((o.layers.mask & 1) === 1); });
    return drawn.join() || "none yet";
  });
  await page.goto("/map?quality=light&dest=burnham-park");
  await expect.poll(lawns, { timeout: 45_000 }).toMatch(/^false(,false)*$/);
  letThrough();
  await expect.poll(lawns, { timeout: 30_000 }).toMatch(/^true(,true)*$/);
});
