// The valleys' mist and the sky (components/map/layers/air.ts): there, sound, and drawn no more than they need.
import { expect, test, type Page } from "@playwright/test";
import { broken, openScene, settle } from "./scene";
import { lookAt } from "./find-map";

const LA_TRINIDAD: [number, number] = [120.588, 16.449];
type Shape = { visible: boolean; material: { name: string; uniforms: { uDrift: { value: number } } } };
const air = (page: Page) =>
  page.evaluate(() => {
    const shapes = (window as unknown as { __scene: { children: Shape[] } }).__scene.children;
    const [mist, sky] = ["mist", "sky"].map((name) => shapes.find((s) => s.material?.name === name));
    return { mist: !!mist?.visible, sky: sky ? sky.visible : null, drift: mist?.material.uniforms.uDrift.value };
  });

test("mist lies in the valley, and the sky is drawn only while it is in view", async ({ page }) => {
  test.setTimeout(120_000); // the test browser draws without a graphics card
  await openScene(page, "full", LA_TRINIDAD, 15);
  await expect.poll(async () => (await air(page)).mist).toBe(true);
  expect((await air(page)).sky, "looking down at 60 degrees").toBe(false);
  await lookAt(page, LA_TRINIDAD, 15, 79, 30);
  await settle(page);
  expect((await air(page)).sky, "looking over the ridges").toBe(true);
  expect((await broken(page)).broken).toEqual([]);
});

test("on light there is mist that lies still, and no sky of ours", async ({ page }) => {
  await openScene(page, "light", LA_TRINIDAD, 15);
  await expect.poll(async () => (await air(page)).mist).toBe(true);
  await lookAt(page, LA_TRINIDAD, 15, 79, 30);
  await settle(page);
  expect(await air(page)).toEqual({ mist: true, sky: null, drift: 0 });
  expect((await broken(page)).broken).toEqual([]);
});

test("nothing drifts for someone who asked for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openScene(page, "full", LA_TRINIDAD, 15);
  await expect.poll(async () => (await air(page)).mist).toBe(true);
  expect((await air(page)).drift).toBe(0);
});
