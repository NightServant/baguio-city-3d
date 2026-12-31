// The ground's shadow picture (components/map/layers/shadowPicture.ts): where a height's shadow lands, and which square of
// the scene (lib/map/modelTransform.ts: metres, x east, y up, z south) the picture covers.
export interface Area { x: number; z: number; r: number } // centre and half side, metres

/** How far a shadow lies east and south of what casts it, per metre of height. */
export function shadowShift(sun: { azimuthDeg: number; altitudeDeg: number }): [number, number] {
  const az = (sun.azimuthDeg * Math.PI) / 180, reach = 1 / Math.tan((sun.altitudeDeg * Math.PI) / 180);
  return [-Math.sin(az) * reach, Math.cos(az) * reach];
}

export const DEPTH_M = 2000; // the picture's depth reaches this far above and below its base, all of the city's relief

/** Column-major: scene metres to the picture's clip space, along the light, onto the level `baseM`. The highest is nearest. */
export function shadowMatrix(a: Area, [sx, sz]: [number, number], baseM: number): number[] {
  const k = 1 / a.r;
  return [k, 0, 0, 0, sx * k, sz * k, -1 / DEPTH_M, 0, 0, k, 0, 0, -(a.x + sx * baseM) * k, -(a.z + sz * baseM) * k, baseM / DEPTH_M, 1];
}

/** The square for a view: in steps, so that small moves keep the picture they have. */
export function pictureArea(c: { x: number; z: number }, reachM: number): Area {
  const r = 100 * 2 ** (Math.ceil(2 * Math.log2(reachM / 100)) / 2), step = r / 4;
  return { x: Math.round(c.x / step) * step, z: Math.round(c.z / step) * step, r };
}
