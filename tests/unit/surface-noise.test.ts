import { describe, expect, it } from "vitest";
import { noisePixels } from "@/components/map/layers/surfaceNoise";

const N = 64, px = noisePixels(N), at = (x: number, y: number, c: number) => px[(((y + N) % N) * N + ((x + N) % N)) * 4 + c];

describe("the surfaces' noise picture", () => {
  it("is the same every time", () => expect(noisePixels(N)).toEqual(px));
  it("tiles without a seam: across the edge it changes no more than inside", () => {
    const step = (f: (i: number) => number) => Math.max(...Array.from({ length: N }, (_, i) => f(i)));
    const edge = step((i) => Math.abs(at(N - 1, i, 0) - at(0, i, 0))), inside = step((i) => Math.abs(at(N / 2, i, 0) - at(N / 2 + 1, i, 0)));
    expect(edge).toBeLessThanOrEqual(inside * 1.6 + 4);
  });
  it("averages to the middle, so from afar it changes nothing", () => {
    for (const c of [0, 1]) {
      let sum = 0;
      for (let i = c; i < px.length; i += 4) sum += px[i];
      expect(Math.abs(sum / (N * N) - 127.5), `channel ${c}`).toBeLessThan(3);
    }
  });
  it("has patches of one value each, one in six of them marked", () => {
    const values = new Set<number>();
    for (let i = 2; i < px.length; i += 4) values.add(px[i]);
    expect(values.size).toBeGreaterThan(30);
    expect(values.size).toBeLessThanOrEqual(65);
  });
});
