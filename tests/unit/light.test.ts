import { expect, it } from "vitest";
import { rimDirection, SUN, toModel } from "@/lib/map/light";

const close = (got: number[], want: number[]) => got.forEach((v, i) => expect(v).toBeCloseTo(want[i], 3));

it("compass directions become the models' axes: east +X, up +Y, north -Z", () => {
  close(toModel(135, 45), [0.5, 0.7071, 0.5]);
  close(toModel(0, 0), [0, 0, -1]);
  close(toModel(90, 0), [1, 0, 0]);
});

it("the rim light stands on the far side of the view, 25 degrees up, and turns with it", () => {
  close(rimDirection(0), [0, 0.4226, -0.9063]);
  close(rimDirection(90), [0.9063, 0.4226, 0]);
});

it("the sun is the one in the satellite photograph: south-east, high", () => {
  expect(Math.hypot(...toModel(SUN.azimuthDeg, SUN.altitudeDeg))).toBeCloseTo(1, 6);
  expect(SUN).toEqual({ azimuthDeg: 127, altitudeDeg: 58 });
});
