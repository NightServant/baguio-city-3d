import { expect, it } from "vitest";
import { pickQuality } from "@/lib/map/quality";

const strong = { override: null, coarse: false, cores: 8, softwareGl: false };

it("a computer with a real graphics chip draws the full scene, whether or not it reports its memory", () => {
  expect(pickQuality(strong)).toBe("full");
  expect(pickQuality({ ...strong, memoryGb: 8 })).toBe("full");
});

it.each([["a touch screen", { coarse: true }], ["four cores", { cores: 4 }], ["4 GB of memory", { memoryGb: 4 }], ["no graphics chip", { softwareGl: true }]])(
  "%s draws the light scene", (_name, weak) => {
    expect(pickQuality({ ...strong, ...weak })).toBe("light");
  });

it("?quality= wins over the device, and nonsense is ignored", () => {
  expect(pickQuality({ override: "full", coarse: true, cores: 2, softwareGl: true })).toBe("full");
  expect(pickQuality({ ...strong, override: "light" })).toBe("light");
  expect(pickQuality({ ...strong, override: "banana" })).toBe("full");
});
