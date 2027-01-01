import { expect, type Page } from "@playwright/test";
import { findMap, lookAt } from "./find-map";

/** The shaders that didn't compile. A live build says nothing of them: what they draw is just missing. */
export const broken = (page: Page) =>
  page.evaluate(() => {
    const gl = window.__map.getCanvas().getContext("webgl2")!;
    const { programs } = (window as unknown as { __three: { info: { programs: { name: string; cacheKey: string; program: WebGLProgram }[] } } }).__three.info;
    return { known: programs.length, broken: programs.filter((p) => !gl.getProgramParameter(p.program, gl.LINK_STATUS)).map((p) => p.cacheKey.slice(-60)) };
  });

/** The map at a place, at rest, with the 3D scene and its renderer on `window` (three hands them to its devtools). */
export async function openScene(page: Page, quality: string, place: [number, number], zoom = 17) {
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
  await lookAt(page, place, zoom, 60, 30);
  await settle(page);
}
export const settle = (page: Page) =>
  expect.poll(() => page.evaluate(async () => {
    let frames = 0;
    const count = () => frames++;
    window.__map.on("render", count);
    await new Promise((r) => setTimeout(r, 1_500));
    window.__map.off("render", count);
    return frames;
  }), { message: "an idle map stops redrawing", timeout: 60_000 }).toBe(0);
