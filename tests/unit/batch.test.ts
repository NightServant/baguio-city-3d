import { Matrix4, type BatchedMesh, type BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import { Batch } from "@/lib/map/batch";
import * as kit from "@/lib/map/threeKit";

const square = (vertices = 4): BufferGeometry => {
  const g = new kit.BufferGeometry();
  g.setAttribute("position", new kit.BufferAttribute(new Uint16Array(vertices * 4).map((_, i) => i % 7), 4));
  g.setAttribute("color", new kit.BufferAttribute(new Uint8Array(vertices * 4).fill(200), 4, true));
  g.setIndex(new kit.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1));
  return g;
};
const at = (x: number) => new Matrix4().makeTranslation(x, 0, 0);
const seen = (m: BatchedMesh, x: number) => { // is a copy standing at x drawn?
  const M = new Matrix4();
  for (let i = 0; i < m.instanceCount + 8; i++) {
    try { if (m.getMatrixAt(i, M).elements[12] === x && m.getVisibleAt(i)) return true; } catch { /* a free slot */ }
  }
  return false;
};
const make = (vertices: number, gone: string[] = []) => new Batch(kit, new kit.MeshStandardMaterial(), { vertices, indices: vertices * 2, copies: 4 }, (k) => gone.push(k));

describe("Batch", () => {
  it("draws copies where they are put, and hides and shows them again", () => {
    const b = make(16);
    b.add("a", [{ geometry: square(), matrices: [at(1), at(2)] }], at(10));
    expect([11, 12, 13].map((x) => seen(b.mesh, x))).toEqual([true, true, false]);
    expect(b.show("a", false)).toBe(true);
    expect(seen(b.mesh, 11)).toBe(false);
    expect(b.show("a", true)).toBe(true);
    expect(seen(b.mesh, 12)).toBe(true);
    expect(b.show("never added", true)).toBe(false);
  });
  it("moves a model's copies together", () => {
    const b = make(16);
    b.add("a", [{ geometry: square(), matrices: [at(1), at(2)] }], at(0));
    b.place("a", at(100));
    expect([1, 101, 102].map((x) => seen(b.mesh, x))).toEqual([false, true, true]);
  });
  it("makes room by dropping what was hidden longest, never what is on screen", () => {
    const gone: string[] = [];
    const b = make(16, gone);
    for (const [i, k] of ["a", "b", "c", "d"].entries()) b.add(k, [{ geometry: square(), matrices: [at(i + 1)] }], at(0));
    b.show("c", false);
    b.show("a", false);
    b.add("e", [{ geometry: square(), matrices: [at(5)] }], at(0));
    expect(gone[0]).toBe("c");
    expect(["b", "d", "e"].map((k) => b.has(k))).toEqual([true, true, true]);
    expect([2, 4, 5].map((x) => seen(b.mesh, x))).toEqual([true, true, true]);
    expect(b.has("c")).toBe(false);
  });
  it("grows when everything in it is on screen", () => {
    const gone: string[] = [];
    const b = make(8, gone);
    for (let i = 0; i < 9; i++) b.add(`k${i}`, [{ geometry: square(), matrices: [at(i + 1)] }], at(0));
    expect(gone).toEqual([]);
    expect(Array.from({ length: 9 }, (_, i) => seen(b.mesh, i + 1))).toEqual(Array(9).fill(true));
  });

  it("takes a first model larger than it was made for", () => {
    const b = make(8);
    expect(() => b.add("big", [{ geometry: square(40), matrices: [at(1)] }], at(10))).not.toThrow();
    expect(seen(b.mesh, 11)).toBe(true);
  });
});
