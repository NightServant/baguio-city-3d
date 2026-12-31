// Which detail a tile is drawn in, by how large a metre of it is on screen (ModelLayer.ts).
import type { Quality } from "./quality";

/** The camera, from MapLibre's own view: its focal length in pixels, its height above the centre, and how far behind it. */
export function cameraReach(v: { height: number; fov: number; pitch: number; metresPerPixel: number }) {
  const focalPx = v.height / 2 / Math.tan(v.fov / 2);
  const p = (v.pitch * Math.PI) / 180;
  return { focalPx, upM: focalPx * v.metresPerPixel * Math.cos(p), backM: focalPx * v.metresPerPixel * Math.sin(p) };
}

// Pixels a metre: below the line a painted line (0.15 m) is under a quarter pixel, and only makes the road shimmer. ESTIMATE.
const DETAIL_PX: Record<Quality, number> = { full: 1.6, light: 3.2 };
const STICKY = 1.15; // what is shown stays until the size is this far past the line, so nothing flips back and forth

export const seesDetail = (pxPerMetre: number, shown: boolean, quality: Quality) =>
  pxPerMetre >= DETAIL_PX[quality] / (shown ? STICKY : 1);

// Pixels a metre: below the line a house (two storeys, 6.4 m) is about 2 pixels tall on full, 4 on light, and is left to the
// satellite photo, which shows its roof. Without a line, a tilted view at zoom 15 drew 837,178 triangles. ESTIMATE.
const BUILDINGS_PX: Record<Quality, number> = { full: 0.35, light: 0.6 };
export const seesBuildings = (pxPerMetre: number, quality: Quality) => pxPerMetre >= BUILDINGS_PX[quality];
