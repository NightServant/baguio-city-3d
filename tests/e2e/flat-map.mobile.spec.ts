import { expect, test, type Page } from "@playwright/test";
import { PAGES } from "./routes";

// Phones get a flat 2D map and the name "Baguio"; larger screens get the 3D map and "Baguio 3D" (owner, 2026-12-30:
// frame drops on a Realme 10 4G).
for (const path of [...PAGES, "/no-such-page"]) {
  test(`${path}: nothing a phone shows or reads out says 3D`, async ({ page }) => {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("banner")).toBeVisible();
    expect(await page.locator("body").innerText()).not.toMatch(/\b3-?D\b/i);
    const names = await page.$$eval("[aria-label], img[alt]", (els) =>
      els.map((e) => e.getAttribute("aria-label") ?? e.getAttribute("alt")!).filter((n) => /\b3-?D\b/i.test(n)),
    );
    expect(names).toEqual([]);
  });
}

test("the wordmark and the menu say Baguio", async ({ page }) => {
  await page.goto("/about");
  await expect(page.getByRole("link", { name: "Baguio home", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Open menu" }).click();
  expect(await page.locator(".MuiDrawer-paper").innerText()).toMatch(/^\s*Baguio\s*\n/);
});

/** The live camera, from the MapLibre instance in the React fiber above the map's container. */
const camera = (page: Page) =>
  page.evaluate(() => {
    type M = { getPitch(): number; getBearing(): number; getZoom(): number; getTerrain(): unknown };
    const el = document.querySelector(".maplibregl-map")! as unknown as Record<string, unknown>;
    type Fiber = { memoizedState: unknown; return: Fiber | null };
    let f = el[Object.keys(el).find((k) => k.startsWith("__reactFiber"))!] as Fiber | null;
    const seen = new Set<unknown>();
    const scan = (v: unknown, d = 0): M | null => {
      if (!v || typeof v !== "object" || seen.has(v) || d > 4) return null;
      seen.add(v);
      if (typeof (v as M).getPitch === "function") return v as M;
      for (const k of Object.keys(v)) { const r = scan((v as Record<string, unknown>)[k], d + 1); if (r) return r; }
      return null;
    };
    let m: M | null = null;
    for (; f && !m; f = f.return) m = scan(f.memoizedState);
    return { pitch: m!.getPitch(), bearing: m!.getBearing(), zoom: m!.getZoom(), terrain: m!.getTerrain() ?? null };
  });

for (const [name, viewport] of [["upright", { width: 412, height: 839 }], ["on its side", { width: 915, height: 412 }]] as const) {
  test.describe(`a phone ${name}`, () => {
    test.use({ viewport });
    test("the map is flat, north-up, and loads no terrain, models or three.js", async ({ page }) => {
      const heavy: string[] = [];
      page.on("request", (r) => { if (/elevation-tiles|\/terrain\/|\/models\/|\/api\/geo\/terrain/.test(r.url())) heavy.push(r.url()); });
      page.on("response", async (r) => {
        if (!r.url().split("?")[0].endsWith(".js")) return;
        const body = await r.body().catch(() => null);
        if (body && /class WebGLRenderer\b|class GLTFLoader\b|WebGLRenderer\(\w+ ?= ?\{\}\)/.test(body.toString("latin1"))) heavy.push(r.url());
      });
      await page.goto("/map");
      await expect(page.locator("[data-map-idle='true']")).toHaveCount(1, { timeout: 30_000 });
      // Kennon Road's preset asks for a 70 degree tilt, turned by -10.
      await page.getByRole("button", { name: "Kennon Rd" }).click();
      await page.waitForTimeout(3_000);
      const c = await camera(page);
      expect(c).toEqual({ pitch: 0, bearing: 0, zoom: expect.closeTo(13, 1), terrain: null });
      await expect(page.getByRole("button", { name: "Reset tilt and rotation" })).toBeHidden();
      expect(heavy).toEqual([]);
    });
  });
}

test("the homepage's demo map is flat too", async ({ page }) => {
  const dem: string[] = [];
  page.on("request", (r) => { if (/elevation-tiles|\/terrain\//.test(r.url())) dem.push(r.url()); });
  await page.goto("/");
  await page.locator("#how-it-works figure").scrollIntoViewIfNeeded();
  await expect(page.locator("#how-it-works .maplibregl-canvas")).toBeAttached({ timeout: 30_000 });
  await page.waitForTimeout(3_000);
  expect(await camera(page)).toMatchObject({ pitch: 0, bearing: 0, terrain: null });
  expect(dem).toEqual([]);
});
