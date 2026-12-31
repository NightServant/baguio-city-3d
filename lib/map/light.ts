// The 3D models' light: one sun for the whole map (the one in the satellite photograph), sky light, and a faint rim light
// from the far side of the view. Directions are in the models' axes: +X east, +Y up, -Z north.
const RAD = Math.PI / 180;

// Measured 2026-12-31: Esri dates the photograph 2025-10-01; its shadows, read beside the building footprints at eight
// places, put the sun at 127 degrees (median), where it stood 58 degrees high that morning.
export const SUN = { azimuthDeg: 127, altitudeDeg: 58 };

export const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** A colour out of 255, as the numbers a shader's vec3 takes. */
export const linear = (r: number, g: number, b: number) => [r, g, b].map((c) => srgbToLinear(c / 255).toFixed(4)).join(", ");

export type Direction = [number, number, number];

/** A compass direction (clockwise from north) and a height above the horizon, as a unit vector. */
export function toModel(azimuthDeg: number, altitudeDeg: number): Direction {
  const a = azimuthDeg * RAD, h = altitudeDeg * RAD;
  return [Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)];
}

/** Where the rim light stands: behind what the map looks at, 25 degrees up. */
export const rimDirection = (bearingDeg: number): Direction => toModel(bearingDeg, 25);

export interface Lighting {
  key: { color: string; intensity: number };
  sky: { color: string; ground: string; intensity: number };
  rim: { color: string; intensity: number };
  exposure: number;
}

// Colours and strengths are ESTIMATES tuned by eye on the reference views (model/scripts/reference_views.mjs).
export const DAY: Lighting = {
  key: { color: "#FFF1DC", intensity: 3.4 },
  sky: { color: "#CFE2FF", ground: "#8A7F68", intensity: 2.0 },
  rim: { color: "#E8F0FF", intensity: 0.4 },
  exposure: 1,
};
/** The moon stands where the sun does, so shadows and shading keep their direction when the theme changes. */
export const NIGHT: Lighting = {
  key: { color: "#D0D8EE", intensity: 0.75 },
  sky: { color: "#A8B0C6", ground: "#5A5A60", intensity: 1.0 },
  rim: { color: "#B8C8F0", intensity: 0.25 },
  exposure: 1.2,
};
