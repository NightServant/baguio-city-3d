import { expect, test, type Page } from "@playwright/test";
import { findMap, lookAt } from "./find-map";

// When the city moves (docs/superpowers/plans/2026-12-30-baguio-3d-model-phase-6-motion.md): never for nobody.
const BURNHAM: [number, number] = [120.594665, 16.410741]; // the lake, its boats, and trees round it
test.use({
  viewport: { width: 800, height: 400 }, // under 768 wide it is a phone, and 2D
  // with the graphics card: without, a frame takes half a second and the lift is over before the second one
  launchOptions: { args: process.platform === "darwin" ? ["--use-angle=metal", "--ignore-gpu-blocklist"] : [] },
});

async function open(page: Page, quality: string) {
  await page.goto(`/map?quality=${quality}`);
  await expect(page.locator("[data-map-idle='true']")).toHaveCount(1, { timeout: 30_000 });
  await findMap(page);
  await lookAt(page, BURNHAM, 18, 60);
  await page.waitForFunction(() => !!window.__map.getLayer("model-3d"), null, { timeout: 30_000 });
  await page.waitForTimeout(3_000);
}
async function drag(page: Page) {
  await page.mouse.move(240, 200);
  await page.mouse.down();
  await page.mouse.move(260, 205, { steps: 4 });
  await page.mouse.up();
}
/** Frames drawn over `ms`. */
const drawn = (page: Page, ms: number) =>
  page.evaluate((ms) => new Promise<number>((done) => {
    let n = 0;
    const count = () => n++;
    window.__map.on("render", count);
    setTimeout(() => { window.__map.off("render", count); done(n); }, ms);
  }), ms);

/** The share of the picture that is another after `ms`. */
const moved = (page: Page, ms: number) =>
  page.evaluate(async (ms) => {
    const shot = () => {
      window.__map.redraw();
      const c = document.createElement("canvas"), from = window.__map.getCanvas(), x = c.getContext("2d")!;
      [c.width, c.height] = [from.width, from.height];
      x.drawImage(from, 0, 0);
      return x.getImageData(0, 0, c.width, c.height).data;
    };
    const a = shot();
    await new Promise((done) => setTimeout(done, ms));
    const b = shot();
    let n = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 12) n++;
    return n / (a.length / 4);
  }, ms);

test("the city moves after a touch and draws nothing once it is left alone", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, "full");
  await drag(page);
  await page.waitForFunction(() => !window.__map.isMoving()); // the map glides on by itself, at the screen's own rate
  await page.waitForTimeout(1_000);
  const moving = await drawn(page, 5_000);
  const changed = await moved(page, 700);
  await page.waitForTimeout(18_000);
  const still = await drawn(page, 5_000);
  console.log("frames", JSON.stringify({ moving, changed, still }));
  expect(moving, "moving").toBeGreaterThan(60);
  expect(moving, "at most 30 a second").toBeLessThanOrEqual(155);
  expect(changed, "water and trees are elsewhere a moment later").toBeGreaterThan(0.01);
  expect(still, "left alone").toBe(0);
});

test("nothing moves for someone who asked for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "full");
  await drag(page);
  await page.waitForTimeout(3_000);
  expect(await drawn(page, 3_000)).toBe(0);
  expect(await moved(page, 700)).toBe(0);
});

/** Opens the cathedral's sheet by its link and returns how high the model stood in each frame drawn since. */
async function openCathedral(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __lifts: number[]; __info: unknown };
    w.__lifts = [];
    Object.defineProperty(window, "__renderInfo", { get: () => w.__info, set: (v: { lift: number }) => { w.__info = v; w.__lifts.push(v.lift); } });
  });
  await page.goto("/map?quality=full&dest=baguio-cathedral");
  await expect(page.locator("[data-map-idle='true']")).toHaveCount(1, { timeout: 30_000 });
  await findMap(page);
  await page.waitForFunction(() => window.__map.getZoom() > 15.4 && !window.__map.isMoving() && window.__map.areTilesLoaded(), null, { timeout: 60_000 });
  await page.waitForTimeout(8_000);
  return page.evaluate(() => (window as unknown as { __lifts: number[] }).__lifts);
}

test("an opened landmark rises, settles on its ground, and the map goes still", async ({ page }) => {
  test.setTimeout(120_000);
  const lifts = await openCathedral(page);
  console.log("lift", Math.max(...lifts), lifts.filter((l) => l > 0).length, "frames");
  expect(Math.max(...lifts), "it rises").toBeGreaterThan(0.3);
  expect(Math.max(...lifts), "a metre at most").toBeLessThanOrEqual(1);
  expect(lifts.at(-1), "back on its ground").toBe(0);
  expect(await drawn(page, 3_000), "and still").toBe(0);
});

test("with less motion an opened landmark only catches the light, until its sheet closes", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const lifts = await openCathedral(page);
  expect(Math.max(...lifts), "no lift").toBe(0);
  /** The picture's light around its middle, where the cathedral stands. */
  const light = () => page.evaluate(() => {
    window.__map.redraw();
    const c = document.createElement("canvas"), from = window.__map.getCanvas();
    [c.width, c.height] = [from.width / 4, from.height / 4];
    const x = c.getContext("2d")!;
    x.drawImage(from, -c.width * 1.5, -c.height * 1.5);
    return x.getImageData(0, 0, c.width, c.height).data.reduce((n, v) => n + v, 0) / (c.width * c.height);
  });
  const open = await light();
  await page.locator('[aria-label="Destination details"]').getByRole("button", { name: /close/i }).click();
  await page.waitForTimeout(500);
  const closed = await light();
  console.log("light", JSON.stringify({ open, closed }));
  expect(open).toBeGreaterThan(closed + 0.5);
});

test("nothing moves on the light map", async ({ page }) => {
  await open(page, "light");
  await drag(page);
  await page.waitForTimeout(3_000);
  expect(await drawn(page, 3_000)).toBe(0);
});
