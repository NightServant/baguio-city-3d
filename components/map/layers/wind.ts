// The wind, for everything that moves in it (lib/map/motion.ts says when): one clock, one strength, and gusts that cross
// the city, so neighbours move together but not in step. How far things move are ESTIMATES. At rest it changes nothing.
import type { BufferGeometry, MeshStandardMaterial } from "three";

type ThreeKit = typeof import("@/lib/map/threeKit");

export const wind = { uTime: { value: 0 }, uSway: { value: 0 } }; // seconds spent moving; 0 at rest to 1

const DOWNWIND = "vec2(0.8, 0.6)"; // east and south
export const WIND_PARS = `
uniform float uTime, uSway;
float gustAt(vec2 at) { // 0 calm to 1 strong, 20 to 50 m across, moving 3 m a second
  float along = dot(at, ${DOWNWIND}) - 3.0 * uTime, across = dot(at, vec2(-0.6, 0.8));
  return 0.5 + 0.25 * sin(along * 0.13 + 2.0 * sin(across * 0.06)) + 0.25 * sin(along * 0.31 + across * 0.11);
}
`;
/** A tree's vertex, `mvPosition`, in the scene: it leans and swings by the square of its height, and its leaves tremble. */
export const TREE_SWAY = `
  if (uSway > 0.0) {
    vec3 foot = (modelMatrix * instanceMatrix[3]).xyz;
    float gust = gustAt(foot.xz), own = dot(foot.xz, vec2(0.7, 1.3)), up = max(mvPosition.y - foot.y, 0.0) / 16.0;
    mvPosition.xz += uSway * 0.25 * up * up * gust * (0.5 + 0.5 * sin(uTime * 1.9 + own)) * ${DOWNWIND};
    if (wide > 0.0) mvPosition.xyz += uSway * 0.02 * (0.3 + 0.7 * gust) * sin(uTime * vec3(6.1, 7.3, 5.2) + own + transformed.zxy * 3.0);
  }`;

/** Flags (lm_common.py cloths): u runs from the pole, where they are fast, to the free edge, where the wave is largest. The
 *  whole cloth moves one way, across itself: its corners have a normal per side, and along those it would tear. */
export function flag(m: MeshStandardMaterial, cloth: BufferGeometry, k: ThreeKit) {
  m.map!.wrapS = m.map!.wrapT = k.ClampToEdgeWrapping; // or the white at the pole shows at the free edge
  if (!cloth.getAttribute("normal")) cloth.computeVertexNormals(); // only the heroes ship them
  const n = cloth.getAttribute("normal"), across = [0, 0, 0];
  for (let i = 0; i < n.count; i++) [n.getX(i), n.getY(i), n.getZ(i)].forEach((v, k) => (across[k] += v / n.count));
  m.flatShading = true; // lit by the shape it has at the moment
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, wind, { uAcross: { value: across } });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\nuniform vec3 uAcross;\n${WIND_PARS}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex> // the file counts in whole steps, not metres
  float own = 0.7 * (vPosM.x + vPosM.z); // flags in a row, each in its own time
  transformed += normalize(uAcross) / length(modelMatrix[1].xyz) * uSway * vMapUv.x * (0.13 * sin(vMapUv.x * 7.5 - uTime * 7.0 + vMapUv.y + own) + 0.12 * sin(uTime * 1.7 + own));`);
  };
  m.customProgramCacheKey = () => "flag";
}
