import { expect, test } from "vitest";
import * as kit from "@/lib/map/threeKit";
import { linear } from "@/lib/map/light";
import { lampsIn } from "@/components/map/layers/lamps";

/** Boxes of one colour each, as a road tile holds them. */
function tile(boxes: { at: [number, number, number]; rgb: [number, number, number] }[]) {
  const pos: number[] = [], col: number[] = [];
  for (const { at, rgb } of boxes) for (const x of [-0.3, 0.3]) for (const y of [-0.07, 0.07]) for (const z of [-0.13, 0.13]) {
    pos.push(at[0] + x, at[1] + y, at[2] + z);
    col.push(...linear(...rgb).split(", ").map((c) => Math.round(+c * 255)), 255);
  }
  const geometry = new kit.BufferGeometry();
  geometry.setAttribute("position", new kit.BufferAttribute(new Float32Array(pos), 3));
  geometry.setAttribute("color", new kit.BufferAttribute(new Uint8Array(col), 4, true));
  return [{ geometry, matrices: [new kit.Matrix4()] }];
}

test("a lamp is found at each lamp head, both heads of a twin, and nowhere else", () => {
  const LAMP: [number, number, number] = [252, 240, 200];
  const parts = tile([{ at: [10, 7, -4], rgb: LAMP }, { at: [12.4, 7, -4], rgb: LAMP }, { at: [30, 7, 0], rgb: [232, 232, 226] }, { at: [40, 7, 0], rgb: [246, 200, 40] }]);
  const heads = lampsIn(kit, parts, new kit.Matrix4().makeTranslation(100, 1400, 0)).map((n) => +n.toFixed(3));
  expect(heads).toEqual([110, 1407, -4, 112.4, 1407, -4]);
});
