import { describe, expect, it } from "vitest";
import { cameraReach, seesBuildings, seesDetail } from "@/lib/map/lod";

describe("detail levels", () => {
  it("knows how far the camera stands from what the map looks at, and from its foot", () => {
    // MapLibre's camera is 1.5 viewport heights from the centre at its 36.87 degree field of view
    const v = cameraReach({ height: 800, fov: 2 * Math.atan(1 / 3), pitch: 60, metresPerPixel: 0.5 });
    expect(v.focalPx).toBeCloseTo(1200, 6);
    expect(v.upM).toBeCloseTo(300, 6);
    expect(v.backM).toBeCloseTo(519.6, 1);
  });
  it("shows a tile's detail while a metre spans enough pixels, twice as many on light", () => {
    expect(seesDetail(1.7, false, "full")).toBe(true);
    expect(seesDetail(1.5, false, "full")).toBe(false);
    expect(seesDetail(3.0, false, "light")).toBe(false);
    expect(seesDetail(3.3, false, "light")).toBe(true);
  });
  it("keeps the detail it shows until the size is 15% past the line", () => {
    expect(seesDetail(1.5, true, "full")).toBe(true);
    expect(seesDetail(1.38, true, "full")).toBe(false);
  });
  it("leaves out buildings a few pixels tall, sooner on light", () => {
    expect(seesBuildings(0.3, "full")).toBe(false);
    expect(seesBuildings(0.5, "full")).toBe(true);
    expect(seesBuildings(0.65, "light")).toBe(false);
    expect(seesBuildings(0.75, "light")).toBe(true);
  });
});
