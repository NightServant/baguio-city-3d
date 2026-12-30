// Phones get a flat 2D map, larger screens the 3D one (owner 2026-12-30: frame drops on a Realme 10 4G, Mali-G57 MC2,
// that the lighter 3D map of 2026-10-20 didn't cure).
import { useSyncExternalStore } from "react";
import type { MapOptions } from "maplibre-gl"; // types only: the homepage loads MapLibre itself on scroll

/** A phone, either way up. The `phone:` variant in app/globals.css is the same query, so the words match the map. */
export const PHONE_QUERY = "(width < 48rem), (pointer: coarse) and (height < 31.25rem)";

function subscribe(onChange: () => void) {
  const query = matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** True where the map is flat. */
export function useFlatMap() {
  return useSyncExternalStore(subscribe, () => matchMedia(PHONE_QUERY).matches, () => false);
}

/** Holds the camera flat and north-up, whatever a preset, a link or a gesture asks for. */
export function flatMapOptions(): Partial<MapOptions> {
  return {
    pitch: 0,
    maxPitch: 0,
    bearing: 0,
    transformCameraUpdate: () => ({ bearing: 0 }),
    dragRotate: false,
    touchPitch: false,
    pixelRatio: Math.min(window.devicePixelRatio, 1.5),
  };
}
