// Wear on the surfaces: one small noise picture, made here (nothing to download), tiled over the scene at whatever size a
// surface asks for. Its mipmaps average it away where it would be too fine to see, so it never shimmers.
// Red and green: two clouds of noise around a half. Blue: patches (Voronoi cells), a number each.
import type { MeshStandardMaterial, Texture } from "three";
import { mapQuality } from "@/lib/map/quality";

type ThreeKit = typeof import("@/lib/map/threeKit");

export const rand = (x: number, y: number, seed: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
};

export function noisePixels(n: number): Uint8ClampedArray {
  const cloud = (seed: number) => {
    const out = new Float32Array(n * n);
    for (let cells = 4, gain = 0.5; cells <= n / 2; cells *= 2, gain /= 2) {
      const smooth = (t: number) => t * t * (3 - 2 * t);
      for (let i = 0; i < n * n; i++) {
        const x = ((i % n) / n) * cells, y = (Math.floor(i / n) / n) * cells, x0 = Math.floor(x), y0 = Math.floor(y), tx = smooth(x - x0), ty = smooth(y - y0);
        const v = (a: number, b: number) => rand(a % cells, b % cells, seed + cells) - 0.5;
        out[i] += gain * ((v(x0, y0) * (1 - tx) + v(x0 + 1, y0) * tx) * (1 - ty) + (v(x0, y0 + 1) * (1 - tx) + v(x0 + 1, y0 + 1) * tx) * ty);
      }
    }
    const mean = out.reduce((a, b) => a + b, 0) / out.length;
    return out.map((v) => 0.5 + (v - mean) * 1.6);
  };
  const a = cloud(1), b = cloud(2), px = new Uint8ClampedArray(n * n * 4), CELLS = 8;
  for (let i = 0; i < n * n; i++) {
    const x = ((i % n) / n) * CELLS, y = (Math.floor(i / n) / n) * CELLS, cx = Math.floor(x), cy = Math.floor(y);
    let near = 9, patch = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const gx = (cx + dx + CELLS) % CELLS, gy = (cy + dy + CELLS) % CELLS;
      const d = Math.hypot(cx + dx + rand(gx, gy, 5) - x, cy + dy + rand(gx, gy, 6) - y);
      if (d < near) [near, patch] = [d, rand(gx, gy, 7)];
    }
    px.set([a[i] * 255, b[i] * 255, patch * 255, 255], i * 4);
  }
  return px;
}

const uNoise = { value: null as Texture | null };
export function withNoise(k: ThreeKit, sh: { uniforms: Record<string, unknown> }) {
  if (!uNoise.value) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    canvas.getContext("2d")!.putImageData(new ImageData(noisePixels(256) as Uint8ClampedArray<ArrayBuffer>, 256), 0, 0);
    const t = new k.CanvasTexture(canvas); // linear values: no colour space
    t.wrapS = t.wrapT = k.RepeatWrapping;
    t.anisotropy = 4;
    uNoise.value = t;
  }
  sh.uniforms.uNoise = uNoise;
}
/** noiseAt(where, tile): the picture laid `tile` metres wide; .rg swing around zero, .b is the patch's own number. */
export const NOISE_PARS = `
uniform sampler2D uNoise;
vec3 noiseAt(vec2 at, float tile) { return texture2D(uNoise, at / tile).rgb - vec3(0.5, 0.5, 0.0); }
`;

/** A landmark's plain walls and roofs: slow patches of faded paint, moss on grey faces turned up, and on full a sheen that varies. */
export function weathered(m: MeshStandardMaterial, k: ThreeKit) {
  const full = mapQuality() === "full";
  m.onBeforeCompile = (sh) => {
    withNoise(k, sh);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${NOISE_PARS}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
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
