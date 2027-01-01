import { expect, test, type Page } from "@playwright/test";
import { findMap, lookAt } from "./find-map";

// The light between the buildings (shadowPicture.ts wallLight): walls in another's shadow lose the sun, and narrow gaps
// and the feet of walls lose some of the sky. Switched off and on in the running map, as only walls read its uniform.
const SESSION_ROAD: [number, number] = [120.5967, 16.4118];

/** How the walls' light changes the picture: the share of it that is darker with it, and the share that is lighter. */
const change = (page: Page) =>
  page.evaluate(async () => {
    type Uniforms = Record<string, { value: number[] }>;
    const w = window as unknown as { __three: { properties: { get(m: unknown): { uniforms?: Uniforms } } }; __scene: { traverse(f: (o: { material?: unknown }) => void): void } };
    const found = new Set<{ value: number[] }>();
    w.__scene.traverse((o) => {
      const u = o.material ? w.__three.properties.get(o.material).uniforms?.uWall : undefined;
      if (u) found.add(u as { value: number[] });
    });
    const shot = () => {
      window.__map.redraw();
      const c = document.createElement("canvas");
      [c.width, c.height] = [640, 400];
      const x = c.getContext("2d")!;
      x.drawImage(window.__map.getCanvas(), 0, 0, 640, 400);
      return x.getImageData(0, 0, 640, 400).data;
    };
    const on = shot();
    for (const u of found) {
      const own = Object.getOwnPropertyDescriptor(u, "value")!;
      Object.defineProperty(u, "value", { configurable: true, get: () => [0, 0, 0], set: () => {} });
      (u as unknown as { own: PropertyDescriptor }).own = own;
    }
    const off = shot();
    for (const u of found) Object.defineProperty(u, "value", (u as unknown as { own: PropertyDescriptor }).own);
    let darker = 0, lighter = 0;
    for (let i = 0; i < on.length; i += 4) {
      const d = on[i] + on[i + 1] + on[i + 2] - off[i] - off[i + 1] - off[i + 2];
      if (d < -12) darker++;
      if (d > 12) lighter++;
    }
    return { uniforms: found.size, darker: darker / (on.length / 4), lighter: lighter / (on.length / 4) };
  });

/** The shaders that didn't compile. A live build says nothing of them: what they draw is just missing. */
const broken = (page: Page) =>
  page.evaluate(() => {
    const gl = window.__map.getCanvas().getContext("webgl2")!;
    const { programs } = (window as unknown as { __three: { info: { programs: { name: string; cacheKey: string; program: WebGLProgram }[] } } }).__three.info;
    return { known: programs.length, broken: programs.filter((p) => !gl.getProgramParameter(p.program, gl.LINK_STATUS)).map((p) => p.cacheKey.slice(-60)) };
  });

async function open(page: Page, quality: string) {
  await page.addInitScript(() => {
    const w = window as unknown as { __THREE_DEVTOOLS__: EventTarget; __three: unknown; __scene: unknown };
    w.__THREE_DEVTOOLS__ = new EventTarget();
    w.__THREE_DEVTOOLS__.addEventListener("observe", (e) => {
      const seen = (e as CustomEvent).detail;
      if (seen.isScene) w.__scene = seen;
      else w.__three = seen;
    });
  });
  await page.goto(`/map?quality=${quality}`);
  await page.locator('[data-map-idle="true"]').waitFor({ timeout: 45_000 });
  await findMap(page);
  await lookAt(page, SESSION_ROAD, 17, 60, 30);
  await settle(page);
}
const settle = (page: Page) =>
  expect.poll(() => page.evaluate(async () => {
    let frames = 0;
    const count = () => frames++;
    window.__map.on("render", count);
    await new Promise((r) => setTimeout(r, 1_500));
    window.__map.off("render", count);
    return frames;
  }), { message: "an idle map stops redrawing", timeout: 60_000 }).toBe(0);

test("buildings shade each other by day, and keep only their dark gaps at night (full)", async ({ page }) => {
  test.setTimeout(180_000);
  await open(page, "full");
  const day = await change(page), shaders = await broken(page);
  expect(shaders.known).toBeGreaterThan(8);
  expect(shaders.broken).toEqual([]);
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.waitForTimeout(1_000);
  await settle(page);
  const night = await change(page);
  console.log("day", JSON.stringify(day), "night", JSON.stringify(night));
  expect(day.uniforms, "the walls share one switch").toBe(1);
  expect(day.darker).toBeGreaterThan(0.05);
  expect(night.darker).toBeGreaterThan(0.002);
  expect(night.darker).toBeLessThan(day.darker);
  expect(Math.max(day.lighter, night.lighter)).toBeLessThan(0.001);
});

test("narrow gaps are darker on light quality too", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, "light");
  const day = await change(page);
  console.log("light", JSON.stringify(day));
  expect((await broken(page)).broken).toEqual([]);
  expect(day.darker).toBeGreaterThan(0.005);
  expect(day.lighter).toBeLessThan(0.001);
});
