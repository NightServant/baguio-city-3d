// Column-major 4x4 taking a glTF model's local metres (+X east, +Y up, -Z north; contract C2)
// to MapLibre's Mercator world (x east, y south, z up). `anchor` is the MercatorCoordinate of the
// model's origin; `metreScale` is anchor.meterInMercatorCoordinateUnits(); `rotationDeg` turns the model
// clockwise from north. Heights stay true metres: the models bake the terrain exaggeration into their
// ground fit only (model/blender/lm_common.py EXAG), so buildings keep their real size on stretched relief.
// `east`/`north` scale the horizontal metres after the turn, for a model built in another metre than MapLibre's
// (tmScale, WEB_MERCATOR_SCALE).
export function modelMatrix(
  anchor: { x: number; y: number; z: number },
  metreScale: number,
  rotationDeg: number,
  east = 1,
  north = 1,
): number[] {
  const t = (rotationDeg * Math.PI) / 180;
  const c = Math.cos(t) * metreScale;
  const s = Math.sin(t) * metreScale;
  return [c * east, s * north, 0, 0, 0, 0, metreScale, 0, -s * east, c * north, 0, 0, anchor.x, anchor.y, anchor.z, 1];
}

// MapLibre's metre is the mean earth radius's (maplibre-gl earthRadius, 6371008.8 m). The tiles and landmarks are built
// in a transverse Mercator on WGS84 (model/scripts/common.py LOCAL_TM, centred on the city), whose metres follow the
// ellipsoid's radii of curvature; the flora in Web Mercator metres (2π × 6378137, build_flora.py).
const R_MAPLIBRE = 6371008.8;
const A = 6378137, E2 = 0.00669437999014; // WGS84

/** East and north factors from WGS84 metres at `latDeg` to MapLibre metres (prime vertical and meridian radii). */
export function tmScale(latDeg: number): { east: number; north: number } {
  const w = 1 - E2 * Math.sin((latDeg * Math.PI) / 180) ** 2;
  return { east: R_MAPLIBRE / (A / Math.sqrt(w)), north: R_MAPLIBRE / ((A * (1 - E2)) / w ** 1.5) };
}

/** From Web Mercator metres (equatorial radius) to MapLibre metres. */
export const WEB_MERCATOR_SCALE = R_MAPLIBRE / A;

// One scene for everything, around the city centre (lib/constants BAGUIO_CENTER): metres of MapLibre's at that latitude,
// x east, y up from sea level, z south. The city reaches about 8 km from it, where a float32 still holds a millimetre, so
// the origin never moves and nothing anchored to the scene (windows, road scans) ever shifts.
export const ORIGIN = { lng: 120.596, lat: 16.4023 };
const rad = (deg: number) => (deg * Math.PI) / 180;
const mercator = (lng: number, lat: number) => ({ x: (lng + 180) / 360, y: (1 - Math.asinh(Math.tan(rad(lat))) / Math.PI) / 2 });
const O = mercator(ORIGIN.lng, ORIGIN.lat);
const UNIT = 1 / (2 * Math.PI * R_MAPLIBRE * Math.cos(rad(ORIGIN.lat))); // Mercator units per scene metre

/** Scene metres to MapLibre's Mercator world. */
export const originMatrix = () => [UNIT, 0, 0, 0, 0, 0, UNIT, 0, 0, UNIT, 0, 0, O.x, O.y, 0, 1];

/** A point in the scene, `heightM` above sea level. */
export function scenePoint(lng: number, lat: number, heightM: number): [number, number, number] {
  const m = mercator(lng, lat);
  return [(m.x - O.x) / UNIT, heightM * (Math.cos(rad(ORIGIN.lat)) / Math.cos(rad(lat))), (m.y - O.y) / UNIT];
}

/** A model's own metres to the scene's: its origin at lng/lat, `heightM` above sea level. */
export function sceneMatrix(m: { lng: number; lat: number; rotationDeg: number; webMercator?: boolean }, heightM: number): number[] {
  const k = m.webMercator ? { east: WEB_MERCATOR_SCALE, north: WEB_MERCATOR_SCALE } : tmScale(m.lat);
  const [x, up, z] = scenePoint(m.lng, m.lat, heightM);
  const a = modelMatrix({ x, y: z, z: up }, Math.cos(rad(ORIGIN.lat)) / Math.cos(rad(m.lat)), m.rotationDeg, k.east, k.north);
  return [0, 4, 8, 12].flatMap((c) => [a[c], a[c + 2], a[c + 1], a[c + 3]]); // Mercator's y and z are the scene's z and y
}
