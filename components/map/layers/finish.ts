// What every 3D material does last, whatever it is made of: the tone curve on lit surfaces, the satellite photograph
// untouched where a surface shows it, and MapLibre's own haze over both (lib/map/haze.ts), after the colour step, as
// MapLibre blends its fog.
import type { Material } from "three";
import { hazeOpacity, hazeRange } from "@/lib/map/haze";
import { SKY } from "@/lib/map/sources";

const linear22 = (hex: string) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
const uniforms = {
  uHaze: { value: [1, 2, 0, SKY.fogGroundBlend] }, // near, far, opacity, where on the way it starts
  uHazeFog: { value: linear22(SKY.day.fog) },
  uHazeHorizon: { value: linear22(SKY.day.horizon) },
};

/** Once per frame, before the models are drawn. */
export function placeHaze(view: Parameters<typeof hazeRange>[0], night: boolean) {
  const { near, far } = hazeRange(view);
  uniforms.uHaze.value = [near, far, hazeOpacity(view.pitch), SKY.fogGroundBlend];
  const c = night ? SKY.night : SKY.day;
  uniforms.uHazeFog.value = linear22(c.fog);
  uniforms.uHazeHorizon.value = linear22(c.horizon);
}

// gPhoto: how much of this pixel is the photograph, gPhotoRgb (imageryAtlas.ts IMAGERY_APPLY).
const PARS = `
float gPhoto = 0.0;
vec3 gPhotoRgb = vec3(0.0);
uniform vec4 uHaze;
uniform vec3 uHazeFog;
uniform vec3 uHazeHorizon;
`;
const TONE = `
#if defined( TONE_MAPPING )
  gl_FragColor.rgb = toneMapping(gl_FragColor.rgb);
#endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, gPhotoRgb, gPhoto);
`;
const HAZE = `
  if (uHaze.z > 0.0) {
    float w = 1.0 / gl_FragCoord.w;
    float d = uHaze.y * (w - uHaze.x) / ((uHaze.y - uHaze.x) * w);
    float f = clamp((d - uHaze.w) / (1.0 - uHaze.w), 0.0, 1.0);
    vec3 c = pow(mix(uHazeFog, uHazeHorizon, smoothstep(${SKY.horizonFogBlend}, 1.0, d)), vec3(1.0 / 2.2));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, c, f * f * uHaze.z);
  }
`;

const finished = new WeakSet<Material>();
/** Give a material its finish, on top of any shader changes it already has. Safe to call twice. */
export function finishMaterial(m: Material) {
  if (finished.has(m)) return;
  finished.add(m);
  const own = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, renderer) => {
    own(sh, renderer);
    Object.assign(sh.uniforms, uniforms);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${PARS}`)
      .replace("#include <tonemapping_fragment>", TONE)
      .replace("#include <fog_fragment>", HAZE);
  };
  m.customProgramCacheKey = () => `${key}|finish`;
  m.needsUpdate = true;
}
