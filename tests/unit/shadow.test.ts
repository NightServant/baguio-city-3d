import { describe, expect, it } from "vitest";
import { pictureArea, shadowMatrix, shadowShift } from "@/lib/map/shadow";

const project = (m: number[], [x, y, z]: number[]) => [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);

describe("the shadow picture", () => {
  it("throws a shadow away from the sun, as long as the height over the sun's slope", () => {
    const [x, z] = shadowShift({ azimuthDeg: 135, altitudeDeg: 45 }); // from the south-east
    expect(10 * x).toBeCloseTo(-7.07, 2); // west
    expect(10 * z).toBeCloseTo(-7.07, 2); // north: the scene's z runs south
  });
  it("lands a point where its shadow falls on the ground level, higher points in front", () => {
    const m = shadowMatrix({ x: 1000, z: -500, r: 200 }, shadowShift({ azimuthDeg: 135, altitudeDeg: 45 }), 1400);
    const ground = project(m, [1000, 1400, -500]), roof = project(m, [1000, 1410, -500]);
    expect(ground[0]).toBeCloseTo(0, 9);
    expect(ground[1]).toBeCloseTo(0, 9);
    expect(roof[0] * 200).toBeCloseTo(-7.07, 2);
    expect(roof[1] * 200).toBeCloseTo(-7.07, 2);
    expect(roof[2]).toBeLessThan(ground[2]);
  });
  it("covers what the camera sees and holds still for small moves", () => {
    const a = pictureArea({ x: 3, z: 4 }, 900), b = pictureArea({ x: 40, z: 20 }, 930);
    expect(b).toEqual(a);
    expect(a.r).toBeGreaterThanOrEqual(900);
    expect(Math.abs(a.x - 3)).toBeLessThanOrEqual(a.r / 8);
    expect(pictureArea({ x: 900, z: 4 }, 900)).not.toEqual(a);
    expect(pictureArea({ x: 3, z: 4 }, 400).r).toBeLessThan(a.r);
  });
});
