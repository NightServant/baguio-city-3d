// What every 3D material does last, whatever it is made of: the tone curve on lit surfaces, the satellite photograph
// untouched where a surface shows it, and MapLibre's own haze over both (lib/map/haze.ts), after the colour step, as
// MapLibre blends its fog.
import type { Material } from "three";
import { hazeOpacity, hazeRange } from "@/lib/map/haze";
import { hazeColours, IMAGERY_TONE, SKY } from "@/lib/map/sources";

const linear22 = (hex: string) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
export const sceneUniforms = {
  uHaze: { value: [1, 2, 0, SKY.fogGroundBlend] }, // near, far, opacity, where on the way it starts
  uHazeFog: { value: linear22(SKY.day.fog) },
  uHazeHorizon: { value: linear22(SKY.day.horizon) },
  uEye: { value: [0, 0, 0] }, // the camera, in the scene's metres
  uLow: { value: 0 }, // what black becomes, as in the photograph on the ground
  uMark: { value: 0 }, // a half while a glow will read the marks, else nothing
};

/** Once per frame: the camera's place, for reflections. three can't tell, as its whole view is one projection matrix. */
export const placeEye = (x: number, y: number, z: number) => (sceneUniforms.uEye.value = [x, y, z]);

/** Once per frame: whether what shines marks itself for the glow (glow.ts), which reads and clears the marks. */
export const placeMarks = (on: boolean) => (sceneUniforms.uMark.value = on ? 0.5 : 0);

/** Once per frame, before the models are drawn. */
export function placeHaze(view: Parameters<typeof hazeRange>[0], night: boolean, bearing: number) {
  const { near, far } = hazeRange(view);
  sceneUniforms.uHaze.value = [near, far, hazeOpacity(view.pitch), SKY.fogGroundBlend];
  const c = hazeColours(night, bearing);
  sceneUniforms.uLow.value = (night ? IMAGERY_TONE.night : IMAGERY_TONE.day).low;
  sceneUniforms.uHazeFog.value = linear22(c.fog);
  sceneUniforms.uHazeHorizon.value = linear22(c.horizon);
}

// vPosM: the fragment in the scene's metres (x east, y up from sea level, z south; lib/map/modelTransform.ts). vPosL: the
// same from its own shape's corner, small numbers whose screen derivatives stay clean kilometres from the scene's origin.
const PLACE_PARS = "varying vec3 vPosM;\nvarying vec3 vPosL;";
const PLACE = `#include <begin_vertex>
  {
    mat4 stand = modelMatrix;
#ifdef USE_BATCHING
    stand = stand * batchingMatrix;
#endif
#ifdef USE_INSTANCING
    stand = stand * instanceMatrix;
#endif
    vPosL = mat3(stand) * transformed;
    vPosM = stand[3].xyz + vPosL;
  }`;
// gPhoto: how much of this pixel is the photograph, gPhotoRgb (imageryAtlas.ts IMAGERY_APPLY); gShade: the light the
// shadows on the ground leave it (shadowPicture.ts withShade).
const PARS = `
float gPhoto = 0.0;
float gShade = 1.0;
vec3 gPhotoRgb = vec3(0.0);
uniform vec4 uHaze;
uniform vec3 uHazeFog;
uniform vec3 uHazeHorizon;
uniform float uMark, uLow;
`;
const TONE = `
#if defined( TONE_MAPPING )
  gl_FragColor.rgb = toneMapping(gl_FragColor.rgb);
#endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, gPhotoRgb, gPhoto);
`;
// What shines marks itself for the glow (glow.ts): the picture's alpha falls to a half where a light covers the pixel.
const HAZE = `
  gl_FragColor.rgb += uLow * (1.0 - gPhoto) * (1.0 - gl_FragColor.rgb);
  gl_FragColor.rgb *= gShade;
  float shines = clamp(max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b)), 0.0, 1.0);
  if (uHaze.z > 0.0) {
    float w = 1.0 / gl_FragCoord.w;
    float d = uHaze.y * (w - uHaze.x) / ((uHaze.y - uHaze.x) * w);
    float f = clamp((d - uHaze.w) / (1.0 - uHaze.w), 0.0, 1.0);
    vec3 c = pow(mix(uHazeFog, uHazeHorizon, smoothstep(${SKY.horizonFogBlend}, 1.0, d)), vec3(1.0 / 2.2));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, c, f * f * uHaze.z);
    shines *= 1.0 - f * f * uHaze.z;
  }
  gl_FragColor.a *= 1.0 - uMark * shines;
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
    Object.assign(sh.uniforms, sceneUniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\nuniform vec3 uEye;\n${PLACE_PARS}`)
      .replace("#include <begin_vertex>", PLACE)
      .replace("vViewPosition = - mvPosition.xyz;", "vViewPosition = uEye - mvPosition.xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${PLACE_PARS}\n${PARS}`)
      .replace("#include <tonemapping_fragment>", TONE)
      .replace("#include <fog_fragment>", HAZE);
  };
  m.customProgramCacheKey = () => `${key}|finish`;
  m.needsUpdate = true;
}
