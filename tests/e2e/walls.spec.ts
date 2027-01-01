import { expect, test, type Page } from "@playwright/test";
import { broken, openScene } from "./scene";

// Every ordinary building wears one picture of wall parts (model/scripts/build_walls.py, walls.ts): windows, shutters, bare
// block. Its relief is for full quality only. Switched off and on in the running map, to see that the walls really wear it.
const HOUSES: [number, number] = [120.5875, 16.4205];

const worn = (page: Page) =>
  page.evaluate(() => {
    type Switch = { value: number };
    const w = window as unknown as { __three: { properties: { get(m: unknown): { uniforms?: Record<string, Switch> } } }; __scene: { traverse(f: (o: { material?: unknown }) => void): void } };
    const found = new Set<Switch>();
    w.__scene.traverse((o) => {
      const u = o.material ? w.__three.properties.get(o.material).uniforms?.uWallOn : undefined;
      if (u) found.add(u);
    });
    const shot = () => {
      window.__map.redraw();
      const c = document.createElement("canvas");
      [c.width, c.height] = [640, 400];
      const x = c.getContext("2d")!;
      x.drawImage(window.__map.getCanvas(), 0, 0, 640, 400);
      return x.getImageData(0, 0, 640, 400).data;
    };
    const share = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
      let n = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++;
      return n / (a.length / 4);
    };
    const [u] = found, was = u?.value ?? 0, on = shot();
    if (u) u.value = 0;
    const plain = shot();
    if (u) u.value = 1;
    const flat = shot();
    if (u) u.value = was;
    return { switches: found.size, was, parts: share(on, plain), relief: share(on, flat) };
  });

for (const [quality, files, was] of [["full", ["relief", "walls"], 2], ["light", ["walls"], 1]] as const) {
  test(`houses wear the picture of wall parts (${quality})`, async ({ page }) => {
    test.setTimeout(180_000);
    const got = new Map<string, number>();
    page.on("response", async (r) => {
      const name = /\/models\/textures\/(walls|relief)\./.exec(r.url())?.[1];
      if (name) got.set(name, (await r.body()).length);
    });
    await openScene(page, quality, HOUSES, 18.3); // near enough for the relief, read where a bay is 8 pixels or more
    const seen = await worn(page);
    console.log(quality, JSON.stringify(seen), JSON.stringify([...got]));
    expect([...got.keys()].sort()).toEqual([...files]);
    expect((await broken(page)).broken).toEqual([]);
    expect(seen.switches, "the walls share one switch").toBe(1);
    expect(seen.was).toBe(was);
    expect(seen.parts).toBeGreaterThan(0.05);
    if (quality === "full") expect(seen.relief).toBeGreaterThan(0.002);
  });
}
