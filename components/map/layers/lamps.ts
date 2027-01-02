// The street lamps' light after dark, orange or white by their age (night.ts): a pool on the road under each, and a point of light at its head that stays a few
// pixels wide however far it is, as real ones do. Where they stand is read off the road tiles as they arrive, from the
// colour of the lamps' heads (build_roads.py LAMP, LAMP_H), so nothing more is downloaded.
import type { InstancedMesh, Matrix4, Scene, ShaderMaterial } from "three";
import { srgbToLinear } from "@/lib/map/light";
import type { Part } from "@/lib/map/glb";
import { sceneUniforms } from "./finish";
import { LAMP_AGE } from "./night";

type ThreeKit = typeof import("@/lib/map/threeKit");

const HEAD = [252, 240, 200].map((c) => srgbToLinear(c / 255));
const POOL_M = 6; // ESTIMATES: how far the light reaches on the road, and round the head
const HALO_M = 0.9;

/** The lamp heads among a road tile's parts: x, y, z in the scene for each. */
export function lampsIn(kit: ThreeKit, parts: Pick<Part, "geometry" | "matrices">[], place: Matrix4) {
  const heads: number[] = [], v = new kit.Vector3();
  for (const { geometry, matrices } of parts) {
    const c = geometry.getAttribute("color"), p = geometry.getAttribute("position");
    if (!c) continue;
    const at = new kit.Matrix4().multiplyMatrices(place, matrices[0]), boxes: number[][] = [];
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(c.getX(i) - HEAD[0]) + Math.abs(c.getY(i) - HEAD[1]) + Math.abs(c.getZ(i) - HEAD[2]) > 0.02) continue;
      v.fromBufferAttribute(p, i).applyMatrix4(at);
      const near = boxes.find((b) => Math.hypot(b[0] - v.x, b[2] - v.z) < 1); // a head is 0.6 m long, two on one pole over 2 m apart
      if (!near) boxes.push([v.x, v.y, v.z, v.x, v.y, v.z]);
      else [v.x, v.y, v.z].forEach((n, k) => { near[k] = Math.min(near[k], n); near[k + 3] = Math.max(near[k + 3], n); });
    }
    for (const b of boxes) heads.push((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2);
  }
  return heads;
}

const VERTEX = `${LAMP_AGE}
varying vec3 vLight;
uniform vec3 uEye;
uniform vec4 uHaze;
uniform float uHigh;
varying vec3 vAt;
varying float vClear;
void main() {
  vec3 head = instanceMatrix[3].xyz, at = head;
  if (position.z < 0.5) at += vec3(position.x * ${POOL_M}.0, -6.8, position.y * ${POOL_M}.0);
  gl_Position = projectionMatrix * vec4(at, 1.0);
  // drawn as if 1.5 m nearer: over the road's slope, and still behind a house
  vec4 nearer = projectionMatrix * vec4(at + normalize(uEye - at) * 1.5, 1.0);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
  float w = gl_Position.w;
  if (position.z > 0.5) {
    mat4 P = projectionMatrix;
    float high = length(vec3(P[0][1], P[1][1], P[2][1])), wide = length(vec3(P[0][0], P[1][0], P[2][0]));
    float r = max(${HALO_M} * high, 5.0 / uHigh * w); // at least 2.5 pixels
    gl_Position.xy += position.xy * r * vec2(wide / high, 1.0);
  }
  float d = uHaze.y * (w - uHaze.x) / ((uHaze.y - uHaze.x) * w), f = clamp((d - uHaze.w) / (1.0 - uHaze.w), 0.0, 1.0);
  vClear = 1.0 - f * f * uHaze.z;
  vAt = position;
  vLight = mix(vec3(1.0, 0.62, 0.28), vec3(1.0, 0.89, 0.72), youngLamps(head.xz));
}`;
const FRAGMENT = `
varying vec3 vAt, vLight;
varying float vClear;
void main() {
  float f = max(1.0 - dot(vAt.xy, vAt.xy), 0.0);
  gl_FragColor = vec4(vLight * vClear * (vAt.z < 0.5 ? 0.36 * f * f : f * f * f), 0.0);
}`;

export class Lamps {
  private material: ShaderMaterial;
  private mesh: InstancedMesh | null = null;
  private shape;
  private shown = "";
  constructor(private k: ThreeKit, private scene: Scene) {
    this.shape = new k.BufferGeometry();
    const quad = (z: number) => [-1, -1, z, 1, -1, z, 1, 1, z, -1, 1, z];
    this.shape.setAttribute("position", new k.BufferAttribute(new Float32Array([...quad(0), ...quad(1)]), 3));
    this.shape.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    this.material = new k.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, side: k.DoubleSide, transparent: true, depthWrite: false,
      uniforms: { uEye: sceneUniforms.uEye, uHaze: sceneUniforms.uHaze, uHigh: { value: 1 } },
      blending: k.CustomBlending, blendSrc: k.OneFactor, blendDst: k.OneFactor, blendSrcAlpha: k.ZeroFactor, blendDstAlpha: k.OneFactor });
  }

  /** Once per frame: the lamps of the tiles on show, `high` pixels of picture; none by day. */
  place(night: boolean, tiles: Map<string, number[]>, wanted: Set<string>, high: number) {
    this.material.uniforms.uHigh.value = high;
    const keys = night ? [...tiles.keys()].filter((t) => wanted.has(t)) : [], want = keys.join();
    if (want === this.shown) return;
    this.shown = want;
    if (this.mesh) {
      this.scene.remove(this.mesh);
      this.mesh.dispose();
      this.mesh = null;
    }
    const heads = keys.flatMap((t) => tiles.get(t)!);
    if (!heads.length) return;
    this.mesh = new this.k.InstancedMesh(this.shape, this.material, heads.length / 3);
    const m = new this.k.Matrix4();
    for (let i = 0; i < heads.length; i += 3) this.mesh.setMatrixAt(i / 3, m.makeTranslation(heads[i], heads[i + 1], heads[i + 2]));
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.scene.add(this.mesh);
  }
}
