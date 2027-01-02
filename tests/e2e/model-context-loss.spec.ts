import { expect, test } from "@playwright/test";
import { openScene, settle } from "./scene";

test("the 3D layer survives a WebGL context loss and restore without refetching", async ({ page }) => {
  const errors: string[] = [];
  const glb: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => { if (/baguio-cathedral\.[0-9a-f]{8}\.glb$/.test(r.url())) glb.push(r.url()); });
  await page.goto("/map?dest=baguio-cathedral");
  await expect.poll(() => glb.length, { timeout: 30_000 }).toBe(1);
  await page.evaluate(async () => {
    const canvas = document.querySelector("canvas.maplibregl-canvas") as HTMLCanvasElement;
    const gl = (canvas.getContext("webgl2") ?? canvas.getContext("webgl")) as WebGLRenderingContext;
    const ext = gl.getExtension("WEBGL_lose_context")!;
    ext.loseContext();
    await new Promise((r) => setTimeout(r, 1_000));
    ext.restoreContext();
    await new Promise((r) => setTimeout(r, 3_000));
  });
  expect(glb.length, "the model is reused, not refetched").toBe(1);
  expect(errors).toEqual([]);
  await page.screenshot({ path: "test-results/m8-after-context-restore.png" });
});

test("the landmarks' pictures all come back, though others arrived while the graphics were lost", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const sent = ((window as unknown as { __pages: Set<number> }).__pages = new Set<number>()), gl = WebGL2RenderingContext.prototype, send = gl.texSubImage3D as (...a: unknown[]) => void;
    gl.texSubImage3D = function (this: WebGL2RenderingContext, ...a: unknown[]) { // (target, level, x, y, page, width, height, pages, ...): the stack is the only one 64 pages high
      const [page0, width, pages] = [a[4], a[5], a[7]] as number[];
      if (width === 256 && (pages === 1 || pages === 64)) for (let i = 0; i < pages; i++) sent.add(page0 + i);
      return send.apply(this, a);
    } as typeof gl.texSubImage3D;
  });
  await openScene(page, "full", [120.6082, 16.4118]);
  const pages = () => page.evaluate(() => [...(window as unknown as { __pages: Set<number> }).__pages].sort((a, b) => a - b));
  const before = await pages();
  expect(before.length).toBeGreaterThan(2);
  let arrive = () => {};
  const lost = new Promise<void>((r) => (arrive = r));
  await page.route(/landmarks\/session-road.*\.glb$/, async (r) => { await lost; await r.continue(); });
  const asked = page.waitForRequest(/landmarks\/session-road.*\.glb$/);
  await page.evaluate(() => { window.__map.jumpTo({ center: [120.5985, 16.4115] }); });
  await asked;
  await page.evaluate(() => {
    const w = window as unknown as { __pages: Set<number>; __ext: WEBGL_lose_context };
    w.__ext = window.__map.getCanvas().getContext("webgl2")!.getExtension("WEBGL_lose_context")!;
    w.__ext.loseContext();
    w.__pages.clear();
  });
  arrive();
  await page.waitForTimeout(3_000);
  await page.evaluate(() => (window as unknown as { __ext: WEBGL_lose_context }).__ext.restoreContext());
  await expect.poll(async () => (await pages()).length, { timeout: 30_000 }).toBeGreaterThan(0);
  await settle(page);
  expect(await pages()).toEqual(expect.arrayContaining(before));
});
