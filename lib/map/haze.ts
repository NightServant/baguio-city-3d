// The haze over distant models, by the same sums as MapLibre's fog over the ground, so a far roof fades as much as the
// ground beside it. From MapLibre 6.23.1: calculateFogBlendOpacity, calculateFogMatrix's perspective, and the fog shader.

/** Haze fades in between pitch 60 and 70, and there is none below. */
export const hazeOpacity = (pitch: number) => Math.min(1, Math.max(0, (pitch - 60) / 10));

/** Where haze depth is 0 and 1, in screen pixels from the camera (a model's clip-space w). fov in radians, pitch in degrees. */
export function hazeRange(v: { fov: number; height: number; pitch: number; elevationM: number; pixelsPerMetre: number; farZ: number }) {
  const centre = (0.5 / Math.tan(v.fov / 2)) * v.height;
  return { near: Math.max(centre / 2, centre + (v.elevationM * v.pixelsPerMetre) / Math.cos((v.pitch * Math.PI) / 180)), far: v.farZ };
}

export const hazeDepth = (w: number, near: number, far: number) => (far * (w - near)) / ((far - near) * w);
