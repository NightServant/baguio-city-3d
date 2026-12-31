// Still water, for every landmark material named *_water: its own colour looking down, the sky at a low angle, broken up
// by ripples, and on full a glint of the sun and, while the city moves (wind.ts), drifting ripples and small waves. The standard shine is off: on a flat sheet it is one white blot.
import type { MeshStandardMaterial } from "three";
import { mapQuality } from "@/lib/map/quality";
import { NOISE_PARS, withNoise } from "./surfaceNoise";
import { wind } from "./wind";

type ThreeKit = typeof import("@/lib/map/threeKit");

// Three crossing waves, 4, 2.6 and 1.5 m long and 3 cm high together (ESTIMATES), each at the speed deep water gives its
// length. What shows from the air is their slope, worked out exactly; gone where a pixel is wider than they are.
const WAVES = `
uniform float uTime, uSway;
vec2 waves(vec2 p) {
  vec2 a = vec2(0.8, 0.6), b = vec2(0.29, 0.957), c = vec2(0.96, -0.28);
  vec2 s = a * 0.022 * cos(1.571 * dot(a, p) - 3.93 * uTime) + b * 0.022 * cos(2.417 * dot(b, p) - 4.87 * uTime) + c * 0.025 * cos(4.189 * dot(c, p) - 6.41 * uTime);
  return uSway * s * clamp(2.0 - 2.5 * max(fwidth(p.x), fwidth(p.y)), 0.0, 1.0);
}
`;

export function water(m: MeshStandardMaterial, k: ThreeKit) {
  const full = mapQuality() === "full";
  m.roughness = 1;
  m.onBeforeCompile = (sh) => {
    withNoise(k, sh);
    Object.assign(sh.uniforms, wind);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${NOISE_PARS}${WAVES}`)
      .replace("#include <opaque_fragment>", `{
        vec3 toEye = normalize(vViewPosition); // the scene's axes: y is up
        vec2 at = vPosM.xz * vec2(1.0, 2.2); // ripples lie across the wind: two sizes, turned so they never line up, and slow gusts
        vec2 slope = vec2(0.5, 1.0) * (0.24 * noiseAt(at - vec2(0.45, 0.6) * uTime, 17.0).rg + 0.24 * noiseAt(mat2(0.94, 0.34, -0.34, 0.94) * at - vec2(-0.2, 0.7) * uTime, 5.3).gr) * (0.7 + 1.5 * noiseAt(vPosM.xz, 83.0).r) + waves(vPosM.xz);
        vec3 face = normalize(vec3(slope.x, 1.0, slope.y));
        float mirror = 0.04 + 0.96 * pow(1.0 - max(dot(face, toEye), 0.0), 4.0);
        float up = max(reflect(-toEye, face).y, 0.0);
        outgoingLight = mix(outgoingLight, uHazeHorizon * mix(vec3(1.0), vec3(0.23, 0.45, 0.75), sqrt(up)), mirror); // horizon to zenith (sources.ts SKY)
${full ? "        outgoingLight += directionalLights[0].color * 0.5 * pow(max(dot(face, normalize(toEye + directionalLights[0].direction)), 0.0), 900.0);" : ""}
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (full ? "water-full" : "water");
}
