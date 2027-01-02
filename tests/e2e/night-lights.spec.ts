import { expect, test, type Page } from "@playwright/test";
import { findMap, lookAt } from "./find-map";

// The city's lights at night (docs/superpowers/plans/2026-12-30-baguio-3d-model-phase-5-glow.md): windows, lamps, signs.
const SESSION_ROAD: [number, number] = [120.5967, 16.4118];

async function open(page: Page, quality: string) {
  await page.goto(`/map?quality=${quality}`);
  await expect(page.locator("[data-map-idle='true']")).toHaveCount(1, { timeout: 30_000 });
  await findMap(page);
}
const setTheme = (page: Page, theme: string) => page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);

/** Pixels of the picture near a window's warm light, #FFC46B. */
const warm = (page: Page) =>
  page.evaluate(() => {
    window.__map.redraw();
    const c = document.createElement("canvas"), from = window.__map.getCanvas();
    c.width = from.width;
    c.height = from.height;
    const x = c.getContext("2d")!;
    x.drawImage(from, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.hypot(d[i] - 255, d[i + 1] - 196, d[i + 2] - 107) < 40) n++;
    return n;
  });

test("windows are lit at night, at once, and never by day", async ({ page }) => {
  await open(page, "light");
  await lookAt(page, SESSION_ROAD, 17.6, 62, 30);
  await page.waitForTimeout(3_000);
  const counts: Record<string, number> = {};
  for (const theme of ["light", "dark"]) {
    await setTheme(page, theme);
    await page.waitForTimeout(500);
    counts[theme] = await warm(page);
  }
  await setTheme(page, "light");
  await page.waitForTimeout(500);
  counts.again = await warm(page);
  console.log("warm pixels", JSON.stringify(counts));
  expect(counts.dark, "lit windows at night").toBeGreaterThan(200);
  expect(counts.light, "none by day").toBeLessThan(20);
  expect(counts.again, "none left glowing").toBeLessThan(20);
});

test("lights glow at night, nothing else does, and the day costs and shows nothing", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" }); // two pictures of the same moment
  await open(page, "full");
  await lookAt(page, SESSION_ROAD, 17.6, 62, 30);
  await page.waitForTimeout(3_000);
  /** The same view with the glow and without: how much of the picture it brightens, darkens, and touches far from any light. */
  const compare = () =>
    page.evaluate(() => {
      const layer = (window.__map.getLayer("model-3d") as unknown as { implementation: { glow: unknown } }).implementation;
      const shot = () => {
        window.__map.redraw();
        const c = document.createElement("canvas"), from = window.__map.getCanvas();
        [c.width, c.height] = [from.width, from.height];
        const x = c.getContext("2d")!;
        x.drawImage(from, 0, 0);
        return { d: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
      };
      const glow = layer.glow, a = shot();
      layer.glow = null;
      const b = shot();
      layer.glow = glow;
      let brighter = 0, darker = 0, stray = 0, clear = 0;
      const lit = (i: number) => b.d[i] > 200 && b.d[i] - b.d[i + 2] > 60;
      const near = new Uint8Array(Math.ceil(b.w / 64) * Math.ceil(b.h / 64)), row = Math.ceil(b.w / 64);
      for (let i = 0, p = 0; i < b.d.length; i += 4, p++) if (lit(i)) near[Math.floor(Math.floor(p / b.w) / 64) * row + Math.floor((p % b.w) / 64)] = 1;
      const far = (p: number) => {
        const y = Math.floor(Math.floor(p / b.w) / 64), x = Math.floor((p % b.w) / 64);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (near[(y + dy) * row + x + dx]) return false;
        return true;
      };
      for (let i = 0, p = 0; i < b.d.length; i += 4, p++) {
        const by = a.d[i] + a.d[i + 1] + a.d[i + 2] - b.d[i] - b.d[i + 1] - b.d[i + 2];
        if (by > 24) brighter++;
        if (by < -6) darker++;
        if (far(p)) { clear++; if (Math.abs(by) > 6) stray++; }
      }
      const n = b.w * b.h;
      return { has: !!glow, brighter: brighter / n, darker: darker / n, clear: clear / n, stray: stray / Math.max(clear, 1) };
    });
  await setTheme(page, "dark");
  await page.waitForTimeout(500);
  const night = await compare();
  await setTheme(page, "light");
  await page.waitForTimeout(500);
  const day = await compare();
  console.log("glow", JSON.stringify({ night, day }));
  expect(night.has, "the full quality has a glow").toBe(true);
  expect(night.brighter, "a halo round the lights").toBeGreaterThan(0.02);
  expect(night.darker, "nothing darker").toBeLessThan(0.001);
  expect(night.clear, "part of the view has no light near").toBeGreaterThan(0.05);
  expect(night.stray, "names, walls and ground away from lights stay as they are").toBeLessThan(0.01);
  expect(day.brighter + day.darker + day.stray, "by day the picture is the same").toBe(0);
});

// A draw the browser refuses only leaves a warning. The glow's were, whenever the models had left a picture of whole numbers
// on the second texture unit: the glow of the street before then lay over the new one (found 2027-01-02).
test("from street to street at night the browser refuses no draw", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 800, height: 300 }); // a quarter of the work, and a draw is refused at any size
  const refused: string[] = [];
  page.on("console", (m) => { if (/GL_INVALID|WebGL: INVALID/.test(m.text())) refused.push(m.text().slice(0, 200)); });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await open(page, "full");
  await setTheme(page, "dark");
  for (const [lng, lat, bearing] of [[120.5943, 16.4131, 290], [120.5997, 16.4096, 200], [120.5956, 16.4155, 340]]) {
    await lookAt(page, [lng, lat], 18.6, 68, bearing);
    await page.waitForTimeout(4_000);
  }
  expect(refused).toEqual([]);
});
