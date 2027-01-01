import { expect, it } from "vitest";
import { nextStep, pickQuality, smoothsEdges, STEPS, weakChip } from "@/lib/map/quality";

const strong = { override: null, coarse: false, cores: 8, softwareGl: false, weakChip: false };

it("a computer with a real graphics chip draws the full scene, whether or not it reports its memory", () => {
  expect(pickQuality(strong)).toBe("full");
  expect(pickQuality({ ...strong, memoryGb: 8 })).toBe("full");
});

it.each([["a touch screen", { coarse: true }], ["four cores", { cores: 4 }], ["4 GB of memory", { memoryGb: 4 }], ["no graphics chip", { softwareGl: true }],
  ["a laptop's built-in graphics, however many cores", { weakChip: true, cores: 16 }]])(
  "%s draws the light scene", (_name, weak) => {
    expect(pickQuality({ ...strong, ...weak })).toBe("light");
  });

it("?quality= wins over the device, and nonsense is ignored", () => {
  expect(pickQuality({ override: "full", coarse: true, cores: 2, softwareGl: true, weakChip: true })).toBe("full");
  expect(pickQuality({ ...strong, override: "light" })).toBe("light");
  expect(pickQuality({ ...strong, override: "banana" })).toBe("full");
});

it.each([
  ["ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)", true],
  ["ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0, D3D11)", true],
  ["Intel(R) HD Graphics, or similar", true], // Firefox
  ["ANGLE (Intel Inc., ANGLE Metal Renderer: Intel(R) Iris(TM) Plus Graphics 655, Unspecified Version)", true],
  ["ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)", true],
  ["ANGLE (AMD, AMD Radeon(TM) Vega 8 Graphics (0x000015D8) Direct3D11 vs_5_0 ps_5_0, D3D11)", true],
  ["ANGLE (AMD, AMD Radeon 780M Graphics (0x000015BF) Direct3D11 vs_5_0 ps_5_0, D3D11)", true],
  ["ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics (0x000056A0) Direct3D11 vs_5_0 ps_5_0, D3D11)", false],
  ["ANGLE (AMD, AMD Radeon RX 6600 (0x000073FF) Direct3D11 vs_5_0 ps_5_0, D3D11)", false],
  ["ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 Laptop GPU (0x000025A2) Direct3D11 vs_5_0 ps_5_0, D3D11)", false],
  ["ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)", false],
  ["Apple GPU", false], // Safari tells no more
  ["", false],
])("%s: weak %s", (name, weak) => {
  expect(weakChip(name)).toBe(weak);
});

it("edges are smoothed on full, and only where a pixel is large enough to see", () => {
  expect([smoothsEdges("full", 1), smoothsEdges("full", 1.25), smoothsEdges("full", 2), smoothsEdges("light", 1)]).toEqual([true, true, false, false]);
});

it("a slow computer steps down to light, then to fewer pixels, each step drawing less than the last, and stops at the end", () => {
  const walk = (from: number, dpr: number) => { const out = []; for (let s: number | null = from; s !== null; s = nextStep(s, dpr)) out.push(s); return out; };
  expect(walk(0, 2)).toEqual([0, 1, 2, 3]);
  expect(walk(0, 1)).toEqual([0, 1, 3]); // at one pixel a point the middle step would change nothing
  expect(STEPS[walk(0, 1).at(-1)!].ratio).toBeLessThan(1);
});
