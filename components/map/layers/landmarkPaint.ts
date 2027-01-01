// How a landmark's own materials look: its plain paint weathers, its glass and its pictured fronts light up after dark, and
// all of it catches more light while its sheet is open.
import type { Matrix4, MeshStandardMaterial } from "three";
import { linear } from "@/lib/map/light";
import { mapQuality } from "@/lib/map/quality";
import { NIGHT_PARS, withNight } from "./night";
import { withWallLight } from "./shadowPicture";
import { NOISE_PARS, withNoise } from "./surfaceNoise";
import { withWallParts } from "./walls";

type ThreeKit = typeof import("@/lib/map/threeKit");

// What the landmarks' scripts paint their windows with (lm_common.detail, and the museum, SM, City Hall, the Mansion, the cathedral)
const GLASS: [number, number, number][] = [[40, 48, 58], [52, 60, 66], [70, 92, 108], [36, 40, 44], [44, 48, 52], [58, 60, 64]];
/** For a landmark's plain parts, before they weather: `diffuseColor` is still the paint. */
const GLASS_LIGHT = `
        if (${GLASS.map((c) => `distance(diffuseColor.rgb, vec3(${linear(...c)})) < 0.005`).join(" || ")}) {
          gGlass = 1.0;
          vec3 nG = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
          vec2 bay = floor(vec2(dot(vPosL.xz, normalize(vec2(-nG.z, nG.x) + 1e-6)) / 3.4, vPosL.y / 3.2));
          totalEmissiveRadiance += uNight * windowLight(ownNumber(bay, vec3(0.0)), 0.6);
        }`;

/** Pictured walls and roofs; of the fronts among them, the districts', the hotels' and three landmarks', windows by bay and storey, shops, and signs light up as they are. */
export const litKind = (name: string) => /_(facade|shopfront|signs|cityhall_wall|shepherd_wall|cjh_siding)/.exec(name)?.[1];
export function litPicture(m: MeshStandardMaterial, k: ThreeKit) {
  const kind = litKind(m.name);
  // one repeat of the picture is a bay and a storey. The districts' fronts (model/blender/landmarks/district.py) wear the
  // city's wall parts instead, in their own paint; the blue-grey one is a glass front's
  const share = kind === "shopfront" ? "0.8" : "0.6";
  const lit = !kind ? "" : kind === "facade" ? `
        {
          vec3 nM = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), own = numbersOf(vColor.rgb, 0.0);
          diffuseColor.rgb = dress(vColor.b > vColor.r * 1.1 ? 3 : 2, vMapUv, nM, own, vColor.rgb);
        }` : kind === "signs" ? "totalEmissiveRadiance += uNight * 1.2 * sampledDiffuseColor.rgb;" : `
        {
          float px = max(fwidth(vMapUv.x), fwidth(vMapUv.y)), l = dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          // the glass is the dark of the picture, and never green as some frames are; far off, where a pixel holds a whole window, how dark says how much of it is glass
          float glass = mix(clamp((0.8 - l) / 0.74, 0.0, 1.0), (1.0 - smoothstep(0.12, 0.16, l)) * step(sampledDiffuseColor.g, sampledDiffuseColor.b), clamp(2.0 - 16.0 * px, 0.0, 1.0));
          gGlass = glass;
          vec3 paint = vec3(0.0);
#ifdef USE_COLOR
          paint = vColor.rgb;
#endif
          float h = ownNumber(floor(vMapUv), paint);
          totalEmissiveRadiance += uNight * glass * mix(${share} * WINDOWS, windowLight(h, ${share}), clamp(2.0 - 4.0 * px, 0.0, 1.0));
        }`;
  m.onBeforeCompile = (sh) => {
    withNoise(k, sh);
    withNight(sh);
    const pars = NOISE_PARS + NIGHT_PARS;
    if (kind === "facade") {
      withWallParts(sh, pars);
      sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", ""); // its picture is a plain swatch
    }
    else sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\n${pars}`);
    withWallLight(k, sh); // its declarations go first
    sh.fragmentShader = sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>\n${lit}`);
  };
  m.customProgramCacheKey = () => `lit-${kind}`;
}

/** A landmark's plain walls and roofs: slow patches of faded paint, moss on grey faces turned up, and on full a sheen that varies. */
export function weathered(m: MeshStandardMaterial, k: ThreeKit) {
  const full = mapQuality() === "full";
  m.onBeforeCompile = (sh) => {
    withNoise(k, sh);
    withNight(sh);
    withWallLight(k, sh);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${NOISE_PARS}${NIGHT_PARS}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
${GLASS_LIGHT}
        vec3 nM = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        bool level = abs(nM.y) > 0.5;
        vec3 worn = noiseAt(level ? vPosM.xz : vec2(dot(vPosM.xz, normalize(vec2(-nM.z, nM.x) + 1e-6)), vPosM.y), 24.0);
        {
          float hi = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), lo = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
          float moss = level ? 0.25 * smoothstep(0.02, 0.25, worn.r) * step(hi - lo, 0.2 * hi) : 0.0;
          diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 + 0.24 * worn.g), vec3(0.078, 0.105, 0.042), moss); // #4F5B3A
        }`);
    if (full) sh.fragmentShader = sh.fragmentShader.replace("#include <roughnessmap_fragment>",
      "#include <roughnessmap_fragment>\n  roughnessFactor = clamp(roughnessFactor + 0.4 * worn.r, 0.05, 1.0);");
  };
  m.customProgramCacheKey = () => (full ? "weathered-full" : "weathered");
}

const openUniforms = { uOpen: { value: 0 }, uOpenX: { value: [0, 0, 0] }, uOpenZ: { value: [0, 0, 0] } };
export interface Box { x: number; z: number; w: number; d: number } // its middle and half its sides, in the landmark's own metres
/** Once per frame: the landmark whose sheet is open, by its box and where that stands in the scene; none without them. */
export function placeOpened(place?: Matrix4, box?: Box) {
  openUniforms.uOpen.value = place && box ? 1 : 0;
  if (!place || !box) return;
  const e = place.clone().invert().elements;
  openUniforms.uOpenX.value = [e[0] / box.w, e[8] / box.w, (e[12] - box.x) / box.w];
  openUniforms.uOpenZ.value = [e[2] / box.d, e[10] / box.d, (e[14] - box.z) / box.d];
}
/** On top of a landmark material's own changes: inside the opened landmark's box (landmarks share materials) a quarter more
 *  light, and the rim's on faces that turn away. ESTIMATES, by eye: enough to pick it out of the city, by day and by night. */
export function opened(m: MeshStandardMaterial) {
  const own = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, renderer) => {
    own(sh, renderer);
    Object.assign(sh.uniforms, openUniforms);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uOpen;\nuniform vec3 uOpenX, uOpenZ;")
      .replace("#include <opaque_fragment>", `if (uOpen > 0.0 && max(abs(dot(vec3(vPosM.xz, 1.0), uOpenX)), abs(dot(vec3(vPosM.xz, 1.0), uOpenZ))) < 1.0)
    outgoingLight = outgoingLight * 1.25 + directionalLights[1].color * 0.6 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0);
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `${key}|open`;
}
