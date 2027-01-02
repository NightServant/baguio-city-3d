import { expect, it } from "vitest";
import { FOREST, sees, share, shrink } from "@/lib/map/forest";

it("far trees thin out evenly: all of them near, never none, no step between", () => {
  expect(share(0)).toBe(1);
  expect(share(FOREST.fullM)).toBe(1);
  const steps = Array.from({ length: 60 }, (_, i) => share(i * 100));
  for (let i = 1; i < steps.length; i++) {
    expect(steps[i]).toBeLessThanOrEqual(steps[i - 1]);
    expect(steps[i - 1] - steps[i]).toBeLessThan(0.12);
  }
  expect(steps.at(-1)).toBeGreaterThan(0.1);
});

it("the forest ends 3 km out, its last trees shrinking to nothing", () => {
  expect(FOREST.reachM).toBe(3_000);
  expect(shrink(2_000)).toBe(1);
  expect(shrink(2_900)).toBeGreaterThan(0);
  expect(shrink(2_900)).toBeLessThan(0.5);
  expect(shrink(3_000)).toBe(0);
});

it("only what the picture shows is fetched far off", () => {
  const view = { east: 0, north: 1000, upM: 600, pitch: 60, halfWide: 0.53, halfHigh: 0.32 }; // looking north from 1 km south of the centre
  expect(sees(view, 0, -2_000, 400), "straight ahead").toBe(true);
  expect(sees(view, 0, 3_000, 400), "behind the camera").toBe(false);
  expect(sees(view, 0, 1_100, 400), "under the lower edge").toBe(false);
  expect(sees(view, 2_900, 300, 400), "far to the side").toBe(false);
  expect(sees(view, 1_400, -1_500, 400), "ahead and to the side").toBe(true);
});
