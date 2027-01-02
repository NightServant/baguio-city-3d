import { expect, it } from "vitest";
import { SUN } from "@/lib/map/light";
import { hazeColours, SKY } from "@/lib/map/sources";

const warmth = (hex: string) => parseInt(hex.slice(1, 3), 16) - parseInt(hex.slice(5, 7), 16); // red over blue

it("the haze is blue away from the sun and warm toward it", () => {
  const away = hazeColours(false, SUN.azimuthDeg + 180), toward = hazeColours(false, SUN.azimuthDeg);
  expect(away).toEqual({ fog: SKY.day.fog, horizon: SKY.day.horizon });
  expect(warmth(away.fog)).toBeLessThan(0);
  expect(warmth(toward.fog)).toBeGreaterThan(0);
  expect(warmth(toward.horizon)).toBeGreaterThan(0);
});

it("it is the same on both sides of the sun, whole turns aside", () => {
  expect(hazeColours(false, SUN.azimuthDeg + 40)).toEqual(hazeColours(false, SUN.azimuthDeg - 40 - 360));
});

it("the moon warms nothing", () => {
  expect(hazeColours(true, SUN.azimuthDeg)).toEqual({ fog: SKY.night.fog, horizon: SKY.night.horizon });
});

it("a turning map changes the sky in few steps, each too small to see", () => {
  const seen = Array.from({ length: 360 }, (_, b) => hazeColours(false, b).fog), kinds = [...new Set(seen)];
  expect(kinds.length).toBeLessThan(20);
  const red = kinds.map((c) => parseInt(c.slice(1, 3), 16)).sort((a, b) => a - b);
  expect(Math.max(...red.slice(1).map((r, i) => r - red[i]))).toBeLessThanOrEqual(4);
});
