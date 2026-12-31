import { expect, it } from "vitest";
import { hazeDepth, hazeOpacity, hazeRange } from "@/lib/map/haze";

it("there is no haze below a 60 degree pitch, and all of it from 70, as on MapLibre's ground", () => {
  expect([45, 59, 60, 65, 70, 75].map(hazeOpacity)).toEqual([0, 0, 0, 0.5, 1, 1]);
});

it("haze runs from 0 at its near distance to 1 at its far distance", () => {
  expect(hazeDepth(1200, 1200, 9000)).toBeCloseTo(0, 6);
  expect(hazeDepth(9000, 1200, 9000)).toBeCloseTo(1, 6);
});

it("it starts at the map's centre at sea level, and further out the higher the ground stands", () => {
  const view = { fov: 0.6435011088932844, height: 800, pitch: 0, elevationM: 0, pixelsPerMetre: 1, farZ: 9000 };
  expect(hazeRange(view).near).toBeCloseTo(1200, 3);
  expect(hazeRange(view).far).toBe(9000);
  expect(hazeRange({ ...view, pitch: 60, elevationM: 1500, pixelsPerMetre: 0.1 }).near).toBeCloseTo(1200 + 300, 3);
});
