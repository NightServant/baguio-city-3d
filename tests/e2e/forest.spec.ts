// The far forest (components/map/layers/treePictures.ts, lib/map/forest.ts): flat pictures of our own trees, to the ridge.
import { expect, test, type Page } from "@playwright/test";
import { broken, openScene, settle } from "./scene";

const CAMP_JOHN_HAY: [number, number] = [120.6165, 16.3995];
type Trees = { isInstancedMesh?: boolean; visible: boolean; count: number; instanceMatrix: { array: Float32Array }; geometry: { index: { count: number }; getAttribute(n: string): unknown } };

/** The flat trees: their draw calls, triangles each, how many, the farthest from the centre, and the share of the map's picture they make. */
const flat = (page: Page) =>
  page.evaluate(() => {
    const found: Trees[] = [];
    (window as unknown as { __scene: { traverse(f: (o: Trees) => void): void } }).__scene.traverse((o) => { if (o.isInstancedMesh && o.geometry.getAttribute("cell")) found.push(o); });
    if (!found.length) return null;
    const look = () => {
      window.__map.redraw();
      const c = document.createElement("canvas");
      c.width = 320;
      c.height = 200;
      const x = c.getContext("2d")!;
      x.drawImage(window.__map.getCanvas(), 0, 0, 320, 200);
      return x.getImageData(0, 0, 320, 200).data;
    };
    const [trees] = found, m = trees.instanceMatrix.array, there = look();
    trees.visible = false;
    const gone = look();
    trees.visible = true;
    let farthest = 0, changed = 0;
    for (let i = 0; i < trees.count; i++) if (m[i * 16 + 5] > 0.5) farthest = Math.max(farthest, Math.hypot(m[i * 16 + 12], m[i * 16 + 14]));
    for (let i = 0; i < there.length; i += 4) if (Math.abs(there[i + 1] - gone[i + 1]) > 6) changed++;
    return { draws: found.length, triangles: trees.geometry.index.count / 3, count: trees.count, farthest: Math.round(farthest), seen: changed / (there.length / 4) };
  });

test("the forest reaches the ridge as flat trees in one draw call, and comes back after a lost context", async ({ page }) => {
  test.setTimeout(150_000);
  await openScene(page, "light", CAMP_JOHN_HAY, 16);
  await expect.poll(async () => (await flat(page))?.count ?? 0, { timeout: 30_000 }).toBeGreaterThan(2_000);
  const trees = (await flat(page))!;
  console.log(JSON.stringify(trees));
  expect(trees).toMatchObject({ draws: 1, triangles: 2 });
  expect(trees.farthest, "to the ridge").toBeGreaterThan(2_400);
  expect(trees.farthest, "the last ones shrink to nothing").toBeLessThan(3_000);
  expect(trees.seen, "they show").toBeGreaterThan(0.03);
  expect((await broken(page)).broken).toEqual([]);
  await page.evaluate(async () => {
    const ext = window.__map.getCanvas().getContext("webgl2")!.getExtension("WEBGL_lose_context")!;
    ext.loseContext();
    await new Promise((r) => setTimeout(r, 500));
    ext.restoreContext();
    await new Promise((r) => setTimeout(r, 500));
  });
  await settle(page);
  await expect.poll(async () => (await flat(page))?.seen ?? 0, { message: "after a lost context", timeout: 30_000 }).toBeGreaterThan(0.03);
});
