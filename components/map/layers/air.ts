// Baguio's air. Mist: one soft sheet over the valleys' floors, where build_mist.py says it lies, over the ground and
// whatever stands in it alike. Sky, full quality only: thin high clouds and the sun's glow, drawn only while sky is in
// view. Both drift with the frames somebody asks for, never for their own sake, and not at all on light or when less
// motion is asked for. Strengths are ESTIMATES tuned by eye.
import type { BufferGeometry, Matrix4, Mesh, Scene } from "three";
import { SUN, toModel } from "@/lib/map/light";
import mist from "@/lib/map/mist.json";
import { mapQuality } from "@/lib/map/quality";
import { sceneUniforms } from "./finish";
import { NOISE_PARS, withNoise } from "./surfaceNoise";

type ThreeKit = typeof import("@/lib/map/threeKit");

const PARS = `uniform vec3 uEye, uHazeHorizon;\nuniform vec4 uHaze;\nuniform float uDrift, uDay;\nvarying vec3 vAt;\nvarying float vDeep;\n`;
const MIST_VERTEX = `${PARS}attribute float deep;
void main() { vAt = position; vDeep = deep; gl_Position = projectionMatrix * vec4(position, 1.0); }`;
const MIST = `${PARS}${NOISE_PARS}
void main() {
  vec3 to = uEye - vAt;
  float far = length(to);
  vec2 at = vAt.xz - vec2(0.8, 0.6) * uDrift * 4.0; // with the wind, 4 m a second
  at += 260.0 * noiseAt(at, 3100.0).rg; // bent by its own noise, so no pattern repeats
  float wisps = clamp(1.0 + 2.2 * noiseAt(at, 1500.0).r + 1.2 * noiseAt(at + uDrift * 1.5, 420.0).g, 0.0, 2.0);
  float a = 1.0 - exp(-vDeep * wisps / (75.0 * max(to.y / far, 0.25)));
  gl_FragColor = vec4(pow(uHazeHorizon, vec3(1.0 / 2.2)) * mix(1.15, 0.97, uDay), a * mix(0.45, 0.6, uDay) * smoothstep(250.0, 1100.0, far));
}`;
const SKY_VERTEX = `${PARS}uniform mat4 uBack;
void main() {
  vec4 p = uBack * vec4(position.xy, 1.0, 1.0);
  vAt = p.xyz / p.w - uEye;
  gl_Position = vec4(position.xy, 1.0, 1.0); // behind everything
}`;
const sky = () => `${PARS}${NOISE_PARS}
void main() {
  vec3 to = normalize(vAt);
  vec2 at = to.xz / (max(to.y, 0.0) + 0.07) * 1000.0 - vec2(0.8, 0.6) * uDrift * 6.0; // a flat sheet, closing up toward the horizon
  at += 900.0 * noiseAt(at, 9000.0).rg;
  float veil = noiseAt(at, 5200.0).r + 0.5 * noiseAt(at * vec2(1.0, 2.3), 1700.0).g;
  float cloud = smoothstep(0.02, 0.4, veil) * smoothstep(0.0, 0.05, to.y) * mix(0.16, 0.7, uDay);
  float sun = pow(max(dot(to, vec3(${toModel(SUN.azimuthDeg, SUN.altitudeDeg).map((n) => n.toFixed(4)).join(", ")})), 0.0), 3.0) * uDay;
  vec3 c = mix(mix(vec3(0.42, 0.48, 0.6), vec3(1.0, 0.99, 0.97), uDay), vec3(1.0, 0.95, 0.84), sun);
  gl_FragColor = vec4(c, 1.0 - (1.0 - cloud) * (1.0 - sun));
}`;

/** The sheet's corners, x y z in the scene with the metres of mist under each, and the squares that have any. */
export function mistSheet({ data, width: n }: { data: ArrayLike<number>; width: number }) {
  const at: number[] = [], deep: number[] = [], index: number[] = [], own = new Map<number, number>();
  const corner = (i: number) => {
    if (!own.has(i)) {
      own.set(i, deep.length);
      at.push(((i % n) - (n - 1) / 2) * mist.cellM, mist.lowestM + data[i * 4] * mist.stepM, (Math.floor(i / n) - (n - 1) / 2) * mist.cellM);
      deep.push(data[i * 4 + 1]);
    }
    return own.get(i)!;
  };
  for (let y = 0; y < n - 1; y++)
    for (let x = 0; x < n - 1; x++) {
      const i = y * n + x, four = [i, i + n, i + n + 1, i + 1];
      if (!four.some((k) => data[k * 4 + 1])) continue;
      const [a, b, c, d] = four.map(corner);
      index.push(a, b, c, a, c, d);
    }
  return { at, deep, index };
}

export class Air {
  private uniforms = { ...sceneUniforms, uDrift: { value: 0 }, uDay: { value: 1 }, uBack: { value: null as Matrix4 | null } };
  private sky: Mesh | null = null;
  private last = 0;
  private still = matchMedia("(prefers-reduced-motion: reduce)");
  constructor(private k: ThreeKit, private scene: Scene, repaint: () => void) {
    withNoise(k, { uniforms: this.uniforms });
    const picture = new Image();
    picture.onload = () => {
      const c = Object.assign(document.createElement("canvas"), { width: picture.width, height: picture.height }).getContext("2d")!;
      c.drawImage(picture, 0, 0);
      const s = mistSheet(c.getImageData(0, 0, picture.width, picture.height)), g = new k.BufferGeometry();
      g.setAttribute("position", new k.BufferAttribute(new Float32Array(s.at), 3));
      g.setAttribute("deep", new k.BufferAttribute(new Float32Array(s.deep), 1));
      g.setIndex(s.index);
      this.add("mist", g, MIST_VERTEX, MIST);
      repaint();
    };
    picture.src = mist.url; // without it there is no mist, and nothing else is missing
    if (mapQuality() !== "full") return;
    const g = new k.BufferGeometry();
    g.setAttribute("position", new k.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.sky = this.add("sky", g, SKY_VERTEX, sky());
  }
  private add(name: string, g: BufferGeometry, vertexShader: string, fragmentShader: string) {
    const mesh = new this.k.Mesh(g, new this.k.ShaderMaterial({ name, uniforms: this.uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: this.k.DoubleSide }));
    mesh.frustumCulled = mesh.matrixAutoUpdate = false;
    this.scene.add(mesh);
    return mesh;
  }

  /** Once per frame. `back`: from the screen to the scene. */
  place(night: boolean, back: Matrix4) {
    const now = performance.now(), full = mapQuality() === "full", e = back.elements;
    if (full && !this.still.matches) this.uniforms.uDrift.value += Math.min(now - this.last, 50) / 1000;
    this.last = now;
    this.uniforms.uDay.value = night ? 0 : 1;
    this.uniforms.uBack.value = back;
    if (!this.sky) return;
    // the middle of the picture's upper edge: does it look over the ridges?
    const w = e[7] + e[11] + e[15], [x, y, z] = [0, 1, 2].map((i) => (e[4 + i] + e[8 + i] + e[12 + i]) / w - sceneUniforms.uEye.value[i]);
    this.sky.visible = full && y > -0.03 * Math.hypot(x, z);
  }
}
