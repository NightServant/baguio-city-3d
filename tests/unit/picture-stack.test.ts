import { Texture } from "three";
import { expect, it } from "vitest";
import { fitsPage, hold, letGo, placed } from "@/components/map/layers/pictureStack";
import * as kit from "@/lib/map/threeKit";

const picture = (width: number, height = width, generateMipmaps = true) => ({ image: { width, height }, generateMipmaps });

it("takes the small square pictures, and leaves the big fronts, odd shapes and palettes their own texture", () => {
  expect([picture(256), picture(128), picture(1024), picture(128, 64), picture(128, 128, false)].map(fitsPage)).toEqual([true, true, false, false, false]);
});

it("writes each corner's place on the page with the picture's own offset and scale worked in, and the page it is on", () => {
  const g = new kit.BufferGeometry(), t = new Texture();
  g.setAttribute("uv", new kit.BufferAttribute(new Uint16Array([0, 0, 65535, 32768]), 2, true));
  t.offset.set(0.25, -1);
  t.repeat.set(4, 2);
  const at = placed(kit, g, t, 7).getAttribute("page");
  expect([at.getX(0), at.getY(0), at.getZ(0)]).toEqual([0.25, -1, 7]);
  expect(at.getX(1)).toBeCloseTo(4.25, 4);
  expect(at.getY(1)).toBeCloseTo(0, 3);
  expect(g.getAttribute("uv")).toBeUndefined();
});

it("keeps a picture that is no page as plain corners, with its offset and scale worked in", () => {
  const g = new kit.BufferGeometry(), t = new Texture();
  g.setAttribute("uv", new kit.BufferAttribute(new Uint16Array([65535, 0]), 2, true));
  t.repeat.set(8, 1);
  const uv = placed(kit, g, t, null).getAttribute("uv");
  expect([uv.itemSize, uv.getX(0), uv.getY(0)]).toEqual([2, 8, 0]);
});

it("holds one copy of a picture that two landmarks use, and lets it go with the last of them", () => {
  const front = (name: string) => Object.assign(new Texture({ width: 1024, height: 1024 } as ImageBitmap), { name });
  const a = hold(kit, front("same")), b = hold(kit, front("same")), c = hold(kit, front("other"));
  expect(b).toBe(a);
  expect(c).not.toBe(a);
  let gone = 0;
  a.map!.addEventListener("dispose", () => gone++);
  letGo("same");
  expect(gone).toBe(0);
  letGo("same");
  expect(gone).toBe(1);
  expect(hold(kit, front("same")).map).toBe(a.map); // the material that draws it still has this one
});
