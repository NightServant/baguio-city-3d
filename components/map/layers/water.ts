// Still water, for every landmark material named *_water: its own colour looking down, the sky at a low angle, broken up
// by ripples, and on full a glint of the sun. The standard shine is off: on a flat sheet it is one white blot.
import type { MeshStandardMaterial } from "three";
import { mapQuality } from "@/lib/map/quality";
import { NOISE_PARS, withNoise } from "./surfaceNoise";

type ThreeKit = typeof import("@/lib/map/threeKit");

export function water(m: MeshStandardMaterial, k: ThreeKit) {
  const full = mapQuality() === "full";
  m.roughness = 1;
  m.onBeforeCompile = (sh) => {
    withNoise(k, sh);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${NOISE_PARS}`)
      .replace("#include <opaque_fragment>", `{
        vec3 toEye = normalize(vViewPosition); // the scene's axes: y is up
        vec2 at = vPosM.xz * vec2(1.0, 2.2); // ripples lie across the wind: two sizes, turned so they never line up, and slow gusts
        vec2 slope = vec2(0.5, 1.0) * (0.24 * noiseAt(at, 17.0).rg + 0.24 * noiseAt(mat2(0.94, 0.34, -0.34, 0.94) * at, 5.3).gr) * (0.7 + 1.5 * noiseAt(vPosM.xz, 83.0).r);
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
