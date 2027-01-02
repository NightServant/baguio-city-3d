// The far forest: past FLORA_DETAIL.midM a tree is a flat picture that turns to the camera, two triangles for sixteen, and
// all of them are one draw call. The pictures are taken of our own near trees, each from two sides, at the map's tilt, and
// wear the trees' own material (leaves.ts `far`): red is how light a leaf is, green where there is tree, blue its petals, alpha
// where the tree keeps its own leaf green under coloured flowers.
import type { BufferGeometry, Mesh, Scene, ShaderMaterial, WebGLRenderer, WebGLRenderTarget } from "three";
import { LEAF_GREEN, leafUniforms } from "./leaves";

type ThreeKit = typeof import("@/lib/map/threeKit");

const COLS = 8, ROWS = 2, CELL = 128; // pixels; the first column stays empty, as leaves.ts takes the left edge for wood
const REDRAW_DEG = 3;

const VERTEX = `
attribute vec2 leaf;
attribute vec4 color;
uniform vec3 uUp;
uniform vec4 uCell; // the cell's middle, the tree's turn, and 1 / half its side
uniform float uMid;
varying vec2 vLeaf;
varying vec2 vTone;
void main() {
  vec3 p = position - 0.7 * vec3(leaf.x, 0.0, -leaf.y); // trees.py FLAT
  float c = cos(uCell.z), s = sin(uCell.z);
  p = vec3(c * p.x + s * p.z + leaf.x, p.y - uMid, c * p.z - s * p.x) + uUp * leaf.y; // looking north, tilted as the map is
  vLeaf = uv;
  vTone = color.a > 0.5 ? vec2(color.g, 0.0) : vec2(color.g / vec3(${LEAF_GREEN}).g, 1.0);
  gl_Position = vec4(uCell.xy + vec2(p.x, dot(p, uUp)) * uCell.w / vec2(${COLS}.0, ${ROWS}.0), -dot(p, vec3(0.0, -uUp.z, uUp.y)) / 100.0, 1.0);
}`;
const FRAGMENT = `
uniform sampler2D uLeaves;
varying vec2 vLeaf;
varying vec2 vTone;
void main() {
  vec3 t = vLeaf.x < 0.003 ? vec3(0.65, 1.0, 0.0) : texture2D(uLeaves, vLeaf).rgb;
  if (t.g < 0.5) discard;
  gl_FragColor = vec4(vTone.x * t.r, 1.0, t.b, vTone.y);
}`;

export class TreePictures {
  /** The flat tree, one metre wide; each copy's `cell` is its picture's corner. */
  readonly flat: BufferGeometry;
  readonly out: WebGLRenderTarget;
  /** For each kind of tree at its own size: half its picture's side, and the height of its middle. */
  readonly sizes: { half: number; mid: number }[];
  private mesh: Mesh;
  private material: ShaderMaterial;
  private shown: [WebGLRenderer | null, number] = [null, 0];
  constructor(private k: ThreeKit, private trees: BufferGeometry[]) {
    this.out = new k.WebGLRenderTarget(COLS * CELL, ROWS * CELL, { generateMipmaps: true, minFilter: k.LinearMipmapLinearFilter, magFilter: k.LinearFilter, samples: 4 });
    this.sizes = trees.map((g) => {
      const p = g.getAttribute("position"), l = g.getAttribute("leaf");
      let wide = 0, top = 0;
      for (let i = 0; i < p.count; i++) {
        const r = Math.hypot(l.getX(i), l.getY(i));
        wide = Math.max(wide, Math.hypot(p.getX(i) - 0.7 * l.getX(i), p.getZ(i) + 0.7 * l.getY(i)) + r);
        top = Math.max(top, p.getY(i) + r);
      }
      return { half: Math.max(wide, top / 2) * 1.03, mid: top / 2 };
    });
    this.material = new k.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, side: k.DoubleSide, blending: k.NoBlending,
      uniforms: { ...leafUniforms, uUp: { value: [0, 1, 0] }, uCell: { value: [0, 0, 0, 1] }, uMid: { value: 0 } } });
    this.mesh = new k.Mesh(trees[0], this.material);
    this.mesh.frustumCulled = false;
    const g = (this.flat = new k.BufferGeometry()), corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    const put = (name: string, size: number, of: (x: number, y: number) => number[]) => g.setAttribute(name, new k.BufferAttribute(new Float32Array(corners.flatMap(([x, y]) => of(x, y))), size));
    put("position", 3, (x, y) => [0.35 * x, 0, -0.35 * y]); // lying flat it is the crown, for the shadow picture
    put("normal", 3, () => [0, 1, 0]);
    put("color", 4, () => [1, 1, 1, 1]);
    put("leaf", 2, (x, y) => [x, y]);
    put("uv", 2, (x, y) => [(x + 0.5) / COLS, (y + 0.5) / ROWS]);
    g.setIndex([0, 1, 2, 0, 2, 3]);
  }
  cell = (tree: number, side: number) => [(tree + 1) / COLS, side / ROWS];

  /** Before a frame: takes the pictures again when the map's tilt has changed. */
  draw(gl: WebGLRenderer, pitchDeg: number) {
    if (this.shown[0] === gl && Math.abs(this.shown[1] - pitchDeg) < REDRAW_DEG) return;
    this.shown = [gl, pitchDeg];
    const u = this.material.uniforms, p = (pitchDeg * Math.PI) / 180, camera = new this.k.Camera(), last = this.trees.length * ROWS - 1;
    u.uUp.value = [0, Math.sin(p), -Math.cos(p)];
    gl.resetState();
    gl.setRenderTarget(this.out);
    gl.setClearColor(0, 0);
    gl.clear();
    for (let i = 0; i <= last; i++) {
      const tree = i >> 1, side = i & 1, [x, y] = this.cell(tree, side), { half, mid } = this.sizes[tree];
      u.uCell.value = [x * 2 - 1 + 1 / COLS, y * 2 - 1 + 1 / ROWS, side * 2, 1 / half];
      u.uMid.value = mid;
      this.mesh.geometry = this.trees[tree];
      this.material.uniformsNeedUpdate = true;
      gl.render(this.mesh as unknown as Scene, camera);
    }
    gl.setRenderTarget(null); // and the small sizes are made
    gl.resetState();
  }
}
