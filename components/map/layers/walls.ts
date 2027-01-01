// The ordinary buildings (model/scripts/build_massing.py), dressed per pixel. A vertex's RGB is its building's roof colour;
// its alpha packs the kind of wall (house, shop strip, block, glass front; x 64) and its floor's height modulo a storey
// (6 bits). Every 3.4 m bay of every 3.2 m storey takes one of the 16 parts of one picture (model/scripts/build_walls.py):
// which one, and the paint, come from the building's own numbers, so no two neighbours match. Illustrative, never a survey.
import type { DataArrayTexture, MeshStandardMaterial } from "three";
import { linear } from "@/lib/map/light";
import { IMAGERY_APPLY, IMAGERY_PARS, withImageryUniforms } from "./imageryAtlas";
import { NIGHT_PARS, withNight } from "./night";
import { NOISE_PARS, withNoise } from "./surfaceNoise";
import { withWallLight } from "./shadowPicture";

type Kit = typeof import("@/lib/map/threeKit");

const uniforms = {
  uWallPic: { value: null as DataArrayTexture | null },
  uWallTilt: { value: null as DataArrayTexture | null },
  uWallOn: { value: 0 }, // 1: the picture is here, 2: its relief too
};

async function column(k: Kit, url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const { width: w, height: h } = img, c = document.createElement("canvas");
  [c.width, c.height] = [w, h];
  const pen = c.getContext("2d")!;
  pen.drawImage(img, 0, 0);
  const t = new k.DataArrayTexture(new Uint8Array(pen.getImageData(0, 0, w, h).data.buffer), w, w, h / w);
  t.wrapS = t.wrapT = k.RepeatWrapping;
  t.magFilter = k.LinearFilter;
  t.minFilter = k.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4; // three clamps it to the GPU's limit
  t.needsUpdate = true;
  return t;
}
export async function loadWalls(k: Kit, files: { walls: { url: string }; relief: { url: string } }, full: boolean) {
  const [pic, tilt] = await Promise.all([column(k, files.walls.url), full ? column(k, files.relief.url) : null]);
  uniforms.uWallPic.value = pic;
  uniforms.uWallTilt.value = tilt;
  uniforms.uWallOn.value = tilt ? 2 : 1;
}

const UP_PER_SOUTH_M = Math.tan((16.4023 * Math.PI) / 180) / 6371008.8; // modelTransform's vertical scale at ORIGIN, per metre
// Wall paints, sRGB: whites, creams and greys first, then a few pale colours and one red, as in the street photos named in
// build_walls.py, lightened from what the camera saw.
const PAINTS: [number, number, number][] = [
  [228, 226, 218], [214, 204, 182], [196, 196, 190], [230, 220, 194], [220, 208, 164], [201, 210, 192], [206, 196, 180], [197, 206, 214],
  [236, 234, 228], [210, 198, 176], [184, 182, 176], [226, 212, 182], [222, 190, 168], [216, 210, 200], [204, 200, 190], [176, 92, 82],
];

// The ground's colour on the lowest storey, green by a lawn and grey by a road: from the city-wide photograph, whose pixels
// are 9 m wide, as light that comes off the ground is soft.
const BOUNCED = `
  if (gHigh < 9.0) {
    vec4 by = imagerySample(uImg2, uImgXf2, vPosM.xz + normal.xz * 5.0);
    vec3 tint = mix(vec3(1.0), clamp(by.rgb / max(dot(by.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.02), 0.5, 1.6), by.a * 0.4 * exp(-gHigh / 3.0));
    reflectedLight.directDiffuse *= tint;
    reflectedLight.indirectDiffuse *= tint;
  }`;

// dress(): a wall's own colour at c (bays along, storeys up), for a building whose own numbers are `own`; sets its glass, its
// relief (gTilt along gAlong and up) and its lights after dark (gLit). After NOISE_PARS, NIGHT_PARS and WALL_PARS.
const PARTS = `
uniform sampler2DArray uWallPic, uWallTilt;
uniform float uWallOn;
const vec3 PAINTS[16] = vec3[16](${PAINTS.map((c) => `vec3(${linear(...c)})`).join()});
vec2 gTilt = vec2(0.0);
vec3 gAlong = vec3(0.0), gLit = vec3(0.0);
vec3 dress(int kind, vec2 c, vec3 nM, vec3 own, vec3 paint) {
  vec2 f = fract(c);
  float px = max(fwidth(c.x), fwidth(c.y)), fade = clamp(2.0 - 4.0 * px, 0.0, 1.0); // far off a building is all one part
  float fine = clamp(2.0 - 16.0 * px, 0.0, 1.0); // and neither relief nor streaks are read where a bay is under 8 pixels
  vec2 num = fract(sin(vec2(dot(floor(c), vec2(127.1, 311.7)), floor(c.x) * 269.5) + own.x * 61.7) * 43758.5453); // this bay's number, its column's
  if (fade <= 0.0) num = vec2(0.5);
  // the side away from one compass point has no windows, on half of the buildings
  bool raw = kind == 0 && own.x > 0.72, blind = kind != 1 && own.z < 0.5 && dot(nM.xz, own.y < 0.5 ? vec2(sign(own.x - 0.5), 0.0) : vec2(0.0, sign(own.x - 0.5))) > 0.72;
  int part = kind == 1 ? 6 + int(num.x * 4.0) : kind == 3 ? (own.x < 0.3 ? 14 : 15)
    : kind == 2 ? (num.y > 0.88 ? 3 : num.y < 0.16 ? 12 : own.x < 0.2 ? 13 : own.x < 0.6 ? 10 : 11)
    : own.x > 0.94 ? 4 : num.y > 0.76 ? 3 : raw ? 2 : num.y < 0.1 ? 5 : own.x < 0.4 ? 0 : 1;
  vec3 pic = uWallOn < 0.5 ? vec3(0.85, 1.0, 0.15) : blind ? vec3(0.87, 1.0, 0.0) : texture(uWallPic, vec3(c, part)).rgb;
  if (uWallOn > 1.5 && !blind && fine > 0.0) gTilt = (texture(uWallTilt, vec3(c, part)).rg - 0.50196) * 2.0 * fine;
  gAlong = vec3(-nM.z, 0.0, nM.x);
  if (raw) paint = vec3(${linear(169, 168, 162)});
  if (fine > 0.0) paint *= 1.0 - 0.4 * fine * noiseAt(c * vec2(3.4, 0.5333), 2.0).r * mix(1.0, 0.5, step(0.297, f.y)); // rain's streaks, strongest under the sills
  float curtain = step(0.82, num.x);
  vec3 rest = mix(vec3(0.62), mix(vec3(0.26, 0.31, 0.37) * (kind == 3 ? 1.6 : 0.7 + 0.6 * num.x), vec3(1.5, 1.4, 1.2), curtain * 0.7), pic.b); // metal and concrete, or glass
  if (kind == 1 && f.y > 0.78) rest = mix(0.34 + 0.32 * cos(6.2832 * (fract(num.x * 7.0) + vec3(0.0, 0.33, 0.67))), vec3(0.9), pic.g); // the shop's sign
  else rest = mix(rest, paint, pic.g);
  gGlass = pic.b * (1.0 - curtain * fade);
  // a third of the rooms are lit and nearly every shop, brighter towards the ceiling; far off the wall takes their mean
  float share = kind == 1 ? 0.85 : 0.35;
  gLit = uNight * pic.b * mix(share * (0.4 + 2.2 * own.x * own.x) * WINDOWS, windowLight(fract(num.x * 13.7), share) * (0.6 + 0.8 * f.y), fade);
  return pic.r * pic.r * 1.25 * rest;
}
vec3 numbersOf(vec3 colour, float more) {
  return fract(sin(vec3(12.99, 93.99, 43.33) * dot(floor(colour * 255.0 + 0.5), vec3(1.0, 1.7, 2.3)) + more * vec3(7.13, 3.71, 5.39)) * 43758.5453);
}
`;
/** For a material whose walls call dress() in their colour step. */
export function withWallParts(sh: { uniforms: Record<string, unknown>; fragmentShader: string }, pars: string) {
  Object.assign(sh.uniforms, uniforms);
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", `#include <common>\n${pars}${PARTS}`)
    .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n  normal = normalize(normal + gAlong * gTilt.x + vec3(0.0, gTilt.y, 0.0));")
    .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance += gLit;");
}

const COLOUR = `#include <color_fragment>
#ifdef USE_COLOR_ALPHA
  {
    vec3 nM = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); // from the camera: small, exact numbers up close
    float u = dot(vPosL.xz, normalize(vec2(-nM.z, nM.x) + 1e-6));
    if (abs(nM.y) < 0.5) {
      // the tile's own height above the sea: the scene's grows north by the metre's own change, 0.4 m at 6 km
      float up = vPosM.y * (1.0 + vPosM.z * ${UP_PER_SOUTH_M.toExponential(4)});
      float a = floor(vColor.a * 255.0 + 0.5), floorOff = mod(a, 64.0) * 0.05;
      vec3 own = numbersOf(vColor.rgb, floorOff);
      diffuseColor.rgb = dress(int(a / 64.0), vec2(u / 3.4, (up - floorOff) / 3.2), nM, own, PAINTS[int(own.y * 16.0)] * (0.9 + 0.2 * own.z));
    } else diffuseColor.rgb = vColor.rgb;
    diffuseColor.a = 1.0;
    // roofs show the satellite photograph (imageryAtlas.ts), as in Google Earth
    ${IMAGERY_APPLY("step(0.5, abs(nM.y))")}
    if (abs(nM.y) > 0.5 && abs(nM.y) < 0.99) {
      // it is coarser than a pitched roof: mostly its soft colour, one slope in the sun and the other not, under crisp ribs
      vec4 soft = uImgXf.w > 0.5 ? textureLod(uImg, uImgXf.xy + vPosM.xz * uImgXf.z, 3.0) : vec4(0.0);
      if (soft.a > 0.99) gPhotoRgb = mix(gPhotoRgb, toned(soft.rgb), 0.6);
      float r = u / 0.3;
      float lay = mix(0.96, 0.84 + 0.2 * smoothstep(0.1, 0.45, abs(fract(r) - 0.5)), clamp(2.0 - 4.0 * fwidth(r), 0.0, 1.0));
      lay *= 1.0 + 0.7 * (dot(nM, directionalLights[0].direction) - directionalLights[0].direction.y);
      diffuseColor.rgb *= lay;
      gPhotoRgb *= lay;
    }
  }
#endif`;

export function massingMaterial(m: MeshStandardMaterial, k: Kit) {
  m.flatShading = true;
  m.onBeforeCompile = (sh) => {
    withImageryUniforms(sh);
    withNoise(k, sh);
    withNight(sh);
    withWallParts(sh, IMAGERY_PARS + NOISE_PARS + NIGHT_PARS);
    withWallLight(k, sh, BOUNCED); // its declarations go first
    sh.fragmentShader = sh.fragmentShader.replace("#include <color_fragment>", COLOUR);
  };
  m.customProgramCacheKey = () => "massing";
  m.needsUpdate = true;
}
