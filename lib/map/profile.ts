import { LngLat, type Map as MapLibreMap, type PointLike } from "maplibre-gl";

/** MapLibre builds every mouse and touch event with map.unproject(point), and with 3D terrain that reads a pixel back
 *  from the GPU (Terrain.pointCoordinate: gl.readPixels), stalling the GPU pipeline on every event while a finger pans
 *  (maplibre-gl 5.24 src/ui/events.ts:551 and 627-631; 6.15 the same). Positions become lazy: the read happens only when
 *  something reads lng or lat (fare picking does, on a click), and it is the same terrain-aware answer as before. */
export function lazyUnproject(map: Pick<MapLibreMap, "unproject">) {
  const unproject = map.unproject.bind(map);
  map.unproject = (point: PointLike) => {
    let v: LngLat | null = null;
    const get = () => (v ??= unproject(point));
    return Object.create(LngLat.prototype, {
      lng: { get: () => get().lng, enumerable: true },
      lat: { get: () => get().lat, enumerable: true },
    }) as LngLat;
  };
}
