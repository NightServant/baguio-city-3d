// The models' shadows on the ground, as one flat picture around the view: red is the sun's shadow, green the soft
// darkening at the foot of things. Drawn only when the view has settled on other models or another place, then painted
// into the terrain's own tiles (ShadowLayer.ts) and read by the roads and lawns that lie on it, so a still or moving map
// pays nothing for it. The satellite photograph holds real shadows already: ours stay faint.
import type { Camera, Mesh, Scene, ShaderMaterial, WebGLRenderer, WebGLRenderTarget } from "three";
import { SUN } from "@/lib/map/light";
import { originMatrix } from "@/lib/map/modelTransform";
import { DEPTH_M, shadowMatrix, shadowShift, type Area } from "@/lib/map/shadow";

type ThreeKit = typeof import("@/lib/map/threeKit");
type HeightMap = (t: { texture: WebGLTexture; width: number; height: number; bounds: [number, number, number, number] }) => void;

export const CASTS = 1; // three's layer of what throws a shadow; everything is on layer 0
const SUN_DARK = 0.45, FOOT_DARK = 0.3; // ESTIMATES, by eye against the photograph's own
const HEIGHTS_PX = 512;

/** What the painter and the ground materials read. */
export const shown = { texture: null as WebGLTexture | null, area: { x: 0, z: 0, r: 1 } as Area, dark: [0, 0] as [number, number] };
const uniforms = {
  uShade: { value: null as unknown },
  uShadeXf: { value: [0, 0, 0] }, // the picture's centre, and 1 / its side
  uShadeDark: { value: [0, 0] },
};

// shared with the painter: what is left of the light, fading out toward the picture's edge
export const SHADE_FN = `
float shadeOf(vec2 s, vec2 dark, vec2 uv) {
  vec2 e = abs(uv - 0.5);
  s *= dark * (1.0 - smoothstep(0.42, 0.5, max(e.x, e.y)));
  return (1.0 - s.x) * (1.0 - s.y);
}`;
/** For a material that lies on the ground: finish.ts darkens it by gShade, as the painter does the terrain. */
export function withShade(sh: { uniforms: Record<string, unknown>; fragmentShader: string }) {
  Object.assign(sh.uniforms, uniforms);
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", `#include <common>\nuniform sampler2D uShade;\nuniform vec3 uShadeXf;\nuniform vec2 uShadeDark;${SHADE_FN}`)
    .replace("#include <color_fragment>", `#include <color_fragment>
  { vec2 uv = (vPosM.xz - uShadeXf.xy) * uShadeXf.z + 0.5; gShade = shadeOf(texture2D(uShade, uv).rg, uShadeDark, uv); }`);
}

const BAKE = `
varying vec2 vUv;
uniform sampler2D uTop;     // the highest model along the light, as depth
uniform sampler2D uGround;  // the terrain's height, its first row the south edge
uniform vec2 uShift;        // the light's slope, in picture widths a metre
uniform float uBase;
uniform float uSoft;        // the edge's softness, in picture widths
uniform vec2 uInto;
void main() {
  vec4 g = texture2D(uGround, vec2(vUv.x, 1.0 - vUv.y));
  vec2 at = vUv + uShift * (g.r - uBase);
  float s = 0.0;
  for (int i = 0; i < 16; i++) { // an even spiral
    float a = float(i) * 2.39996;
    float top = uBase + (1.0 - 2.0 * texture2D(uTop, at + uSoft * sqrt((float(i) + 0.5) / 16.0) * vec2(cos(a), sin(a))).r) * ${DEPTH_M}.0;
    s += step(g.r + 1.5, top); // lower things are the ground's own unevenness
  }
  gl_FragColor = vec4(uInto * min(1.0, s / 16.0 * (uInto.y > 0.5 ? 2.0 : 1.0)) * g.a, 0.0, 1.0);
}`;

export class ShadowPicture {
  private top: WebGLRenderTarget;
  private ground: WebGLRenderTarget;
  private out: WebGLRenderTarget;
  private flat;
  private bake: ShaderMaterial;
  private paper: Mesh;
  private camera: Camera;

  /** `sun`: false for the light quality, which gets the foot of things only, in a picture half as wide. */
  constructor(private k: ThreeKit, private renderer: WebGLRenderer, private sun: boolean) {
    const n = sun ? 2048 : 1024;
    this.top = new k.WebGLRenderTarget(n, n, { format: k.RedFormat, minFilter: k.NearestFilter, magFilter: k.NearestFilter, depthTexture: new k.DepthTexture(n, n) });
    this.top.depthTexture!.minFilter = this.top.depthTexture!.magFilter = k.NearestFilter;
    const smooth = renderer.extensions.has("OES_texture_float_linear") ? k.LinearFilter : k.NearestFilter;
    this.ground = new k.WebGLRenderTarget(HEIGHTS_PX, HEIGHTS_PX, { type: k.FloatType, minFilter: smooth, magFilter: smooth, depthBuffer: false });
    this.out = new k.WebGLRenderTarget(n, n, { format: k.RGFormat, generateMipmaps: true, minFilter: k.LinearMipmapLinearFilter, magFilter: k.LinearFilter, depthBuffer: false, anisotropy: 4 });
    this.flat = new k.MeshBasicMaterial({ side: k.DoubleSide, colorWrite: false });
    this.bake = new k.ShaderMaterial({
      uniforms: { uTop: { value: this.top.depthTexture }, uGround: { value: this.ground.texture }, uShift: { value: [0, 0] }, uBase: { value: 0 }, uSoft: { value: 0 }, uInto: { value: [0, 0] } },
      vertexShader: "varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: BAKE, depthTest: false, depthWrite: false, blending: k.AdditiveBlending,
    });
    const g = new k.BufferGeometry();
    g.setAttribute("position", new k.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.paper = new k.Mesh(g, this.bake);
    this.paper.frustumCulled = false;
    this.camera = new k.Camera();
  }

  draw(scene: Scene, area: Area, baseM: number, heightMap: HeightMap) {
    const { renderer: gl, camera, bake: { uniforms: u } } = this;
    const [unit, , , , , , , , , , , , ox, oy] = originMatrix();
    gl.initRenderTarget(this.ground);
    const raw = (t: object) => (gl.properties.get(t) as { __webglTexture: WebGLTexture }).__webglTexture;
    heightMap({ texture: raw(this.ground.texture), width: HEIGHTS_PX, height: HEIGHTS_PX,
      bounds: [ox + (area.x - area.r) * unit, oy + (area.z - area.r) * unit, ox + (area.x + area.r) * unit, oy + (area.z + area.r) * unit] });
    gl.resetState();
    const pass = (shift: [number, number], softM: number, into: [number, number], clear: boolean) => {
      camera.projectionMatrix.fromArray(shadowMatrix(area, shift, baseM));
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      camera.layers.set(CASTS);
      scene.overrideMaterial = this.flat;
      gl.setRenderTarget(this.top);
      gl.clear();
      gl.render(scene, camera);
      scene.overrideMaterial = null;
      Object.assign(u.uShift, { value: shift.map((s) => s / (2 * area.r)) });
      u.uBase.value = baseM;
      u.uSoft.value = Math.max(softM / (2 * area.r), 1 / this.out.width);
      u.uInto.value = into;
      camera.layers.set(0);
      gl.setRenderTarget(this.out);
      if (clear) gl.clear();
      gl.render(this.paper as unknown as Scene, camera);
    };
    if (this.sun) pass(shadowShift(SUN), 0.8, [1, 0], true);
    pass([0, 0], 3, [0, 1], !this.sun);
    gl.setRenderTarget(null);
    gl.resetState();
    shown.texture = raw(this.out.texture);
    shown.area = area;
    uniforms.uShade.value = this.out.texture;
    uniforms.uShadeXf.value = [area.x, area.z, 1 / (2 * area.r)];
  }

  dispose() {
    for (const t of [this.top, this.ground, this.out]) t.dispose();
    this.top.depthTexture?.dispose();
    this.flat.dispose();
    this.bake.dispose();
    this.paper.geometry.dispose();
    shown.texture = null;
    uniforms.uShade.value = null;
    darken(false, false);
  }
}

/** How dark the picture shows now: not at all zoomed out, and no sun at night. True when that changed. */
export function darken(on: boolean, night: boolean) {
  const dark: [number, number] = [on && !night ? SUN_DARK : 0, on ? FOOT_DARK : 0];
  if (dark[0] === shown.dark[0] && dark[1] === shown.dark[1]) return false;
  uniforms.uShadeDark.value = shown.dark = dark;
  return true;
}
