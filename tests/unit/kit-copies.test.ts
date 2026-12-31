import { describe, expect, it } from "vitest";
import * as k from "@/lib/map/threeKit";
import { partCopies, type PartsIndex } from "@/components/map/layers/kit";

const index: PartsIndex = { z: 16, parts: "", names: ["door", "balcony"], palette: [[255, 255, 255], [0, 0, 0]], tiles: [] };
const made = { geo: new Map(["door", "balcony"].map((n) => [n, new k.BufferGeometry()])), mat: new k.MeshStandardMaterial() };
const record = (east: number, north: number, up: number, part: number, turn: number, wide: number, hue: number) => {
  const b = new Uint8Array(10), v = new DataView(b.buffer);
  [(east + 400) * 80, (north + 400) * 80, up * 20].forEach((n, i) => v.setUint16(i * 2, n, true));
  b.set([part, turn, wide, hue], 6);
  return b;
};
const tile = (...r: Uint8Array[]) => [{ ox: 100, oz: -50, s: 1, low: 1500, records: new Uint8Array(r.flatMap((b) => [...b])) }];

describe("the copies of the small parts", () => {
  it("stand at their record's place, turned and stretched along the wall only", () => {
    const [m] = partCopies(k, made, index, tile(record(10, 5, 2, 1, 64, 40, 1)), 300);
    const at = new k.Matrix4();
    m.getMatrixAt(0, at);
    const see = (x: number, y: number, z: number) => new k.Vector3(x, y, z).applyMatrix4(at).toArray().map((v) => Math.round(v * 100) / 100 + 0);
    expect(see(0, 0, 0)).toEqual([110, 1502, -55]); // x east, y up, z south
    expect(see(1, 0, 0)).toEqual([110, 1502, -57]); // a quarter turn from east is north, and it is twice as wide
    expect(see(0, 1, 0)).toEqual([110, 1503, -55]);
    expect(see(0, 0, -1)).toEqual([109, 1502, -55]); // out from the wall
  });
  it("make one mesh for each part, and leave out what is too far", () => {
    const near = record(0, 0, 0, 0, 0, 20, 0), far = record(390, 390, 0, 0, 0, 20, 0), other = record(1, 1, 0, 1, 0, 20, 0);
    expect(partCopies(k, made, index, tile(near, near, far, other), 300).map((m) => m.count)).toEqual([2, 1]);
  });
});
