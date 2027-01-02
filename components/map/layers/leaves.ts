// The trees' look (model/blender/trees.py): clumps of leaves on cards that turn to the camera, cut to a leaf picture drawn
// here (nothing to download), lit as soft round masses, and glowing where the sun shines through them from behind.
import type { Texture } from "three";
import { linear } from "@/lib/map/light";
import { mapSmooth } from "@/lib/map/quality";
import { finishMaterial } from "./finish";
import { imageryUniforms } from "./imageryAtlas";
import { rand } from "./surfaceNoise";
import { TREE_SWAY, wind, WIND_PARS } from "./wind";

type ThreeKit = typeof import("@/lib/map/threeKit");

const CELL = 192; // pixels: a clump covers about 60 at the closest zoom
const COLS = 3, ROWS = 2; // trees.py COLS, ROWS, and its cells: needles, leaves, flowers, strands, frond, plume

/** The picture: red is how light a leaf is, green where there is leaf at all, blue its petals. */
function draw(g: CanvasRenderingContext2D) {
  let n = 0;
  const r = (from: number, to: number) => from + (to - from) * rand(n++, 3, 11);
  const ink = (tone: number, petal = 0) => (g.fillStyle = g.strokeStyle = `rgb(${Math.round(tone * 255)},255,${petal * 255})`);
  const leaf = (x: number, y: number, long: number, wide: number, turn: number, tone: number, petal = 0) => {
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    for (const side of [-1, 1]) { // folded along the middle, one half lighter
      ink(Math.min(1, tone * (1 + 0.14 * side)), petal);
      g.beginPath();
      g.moveTo(-long, 0);
      g.quadraticCurveTo(0, side * wide * 2, long, 0);
      g.fill();
    }
    g.restore();
  };
  const line = (x0: number, y0: number, x1: number, y1: number, sag: number, width: number) => {
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 - sag, x1, y1);
    g.stroke();
  };
  const sprig = (count: number, reach: number) => { // leaves from the inside out, the top ones light
    for (let i = 0; i < count; i++) {
      const a = r(0, 6.283), d = reach * Math.sqrt((i + 0.5) / count) * r(0.85, 1.1), x = d * Math.cos(a), y = d * Math.sin(a);
      leaf(x, y, r(0.13, 0.19), r(0.05, 0.075), a + r(-0.8, 0.8), 0.62 - 0.22 * y + r(-0.1, 0.12));
    }
  };
  const cells = [
    () => { // needles: tufts bursting from the ends of twigs
      for (let i = 0; i < 11; i++) {
        const a = i * 2.4, d = 0.62 * Math.sqrt((i + 0.3) / 11), x = d * Math.cos(a), y = d * Math.sin(a);
        for (let j = 0; j < 34; j++) {
          const b = r(0, 6.283), long = r(0.2, 0.36);
          ink(0.66 - 0.22 * (y + long * Math.sin(b)) + r(-0.14, 0.18));
          line(x, y, x + long * Math.cos(b), y + long * Math.sin(b), 0.04, 0.024);
        }
      }
    },
    () => sprig(62, 0.74),
    () => { // the same with flowers standing out of it
      sprig(56, 0.74);
      for (let i = 0; i < 6; i++) {
        const a = i * 2.4 + 0.5, d = 0.68 * Math.sqrt((i + 0.6) / 6), x = d * Math.cos(a), y = d * Math.sin(a);
        for (let j = 0; j < 7; j++) leaf(x + r(-0.05, 0.05), y + r(-0.05, 0.05), r(0.06, 0.1), 0.045, j * 0.9 + r(-0.3, 0.3), r(0.65, 1), 1);
      }
    },
    () => { // strands hanging from the top, thin leaves along them
      for (let i = 0; i < 17; i++) {
        const x = -0.82 + 1.64 * ((i + 0.5) / 17) + r(-0.04, 0.04), low = r(0.45, 0.95), top = -0.95 + 0.5 * x * x + r(0, 0.15), sway = r(-0.1, 0.1);
        for (let y = top; y < low; y += 0.085) leaf(x + sway * (y - top) + r(-0.03, 0.03), y, r(0.08, 0.13), 0.026, 1.57 + r(-0.55, 0.55), 0.66 - 0.2 * y + r(-0.14, 0.14));
      }
    },
    () => { // a flat frond, its stem along the picture's top edge from the trunk (left) to the tip (right)
      for (let i = 0; i < 26; i++) {
        const x = -0.95 + 1.88 * (i / 25), long = 1.75 * Math.min(1, 2.2 * (1 - i / 25)) * r(0.75, 1);
        ink(r(0.5, 0.85));
        line(x, -0.97, x + 0.16, -0.97 + long, 0, 0.06);
      }
    },
    () => { // an upright plume
      for (let i = 0; i < 90; i++) {
        const y = 0.9 - 1.75 * (i / 90), wide = 0.62 * Math.sqrt(Math.max(0, 1 - Math.abs(y) ** 3)), x = r(-wide, wide);
        leaf(x, y, r(0.1, 0.16), 0.04, -1.57 + x * 0.7 + r(-0.3, 0.3), 0.6 - 0.18 * y + r(-0.16, 0.16));
      }
    },
  ];
  g.fillStyle = "rgb(150,0,0)"; // between the leaves: no leaf, a middling tone for the small sizes to blend with
  g.fillRect(0, 0, COLS * CELL, ROWS * CELL);
  cells.forEach((paint, i) => {
    g.save();
    g.beginPath();
    g.rect((i % COLS) * CELL + 2, Math.floor(i / COLS) * CELL + 2, CELL - 4, CELL - 4);
    g.clip();
    g.translate(((i % COLS) + 0.5) * CELL, (Math.floor(i / COLS) + 0.5) * CELL);
    g.scale(CELL / 2, CELL / 2);
    paint();
    g.restore();
  });
}

/** trees.py LEAF: the green of a tree whose own colour is its flowers'. */
export const LEAF_GREEN = linear(70, 94, 46);
export const leafUniforms = { uLeaves: { value: null as Texture | null } };
const uniforms = { ...leafUniforms, uRight: { value: [1, 0, 0] }, uUp: { value: [0, 0, -1] } };

// The photograph's average where our trees stand, in linear light: 4,848 trees of 24 tiles, 2027-01-02.
const FOREST_RGB = "vec3(0.057, 0.074, 0.035)";

/** Once per frame: the screen's right and up in the scene's axes (x east, y up, z south), which the cards turn to. */
export function placeLeaves(bearingDeg: number, pitchDeg: number) {
  const b = (bearingDeg * Math.PI) / 180, p = (pitchDeg * Math.PI) / 180;
  uniforms.uRight.value = [Math.cos(b), 0, Math.sin(b)];
  uniforms.uUp.value = [Math.sin(b) * Math.cos(p), Math.sin(p), -Math.cos(b) * Math.cos(p)];
}

/** One material for every tree and shrub, and one for the flat pictures of far ones (treePictures.ts). Vertex colour alpha:
 *  what the species' colour tints (trees.py), and half of what the photograph shows under the tree with it. */
export function leafMaterial(k: ThreeKit, far?: { texture: Texture; width: number; height: number }) {
  const full = mapSmooth(); // MapView's canvas smooths edges, so a leaf's edge can fade over the samples of a pixel
  if (!uniforms.uLeaves.value) {
    const canvas = document.createElement("canvas");
    canvas.width = COLS * CELL;
    canvas.height = ROWS * CELL;
    draw(canvas.getContext("2d")!);
    const t = new k.CanvasTexture(canvas); // plain numbers: no colour space
    t.anisotropy = 4;
    uniforms.uLeaves.value = t;
  }
  const m = new k.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: k.DoubleSide });
  if (full) { // keep the canvas opaque under a half-covered pixel: colour replaces, alpha adds up
    m.alphaToCoverage = true;
    Object.assign(m, { blending: k.CustomBlending, blendSrc: k.OneFactor, blendDst: k.ZeroFactor, blendSrcAlpha: k.OneFactor, blendDstAlpha: k.OneFactor });
  }
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, wind, { uImg2: imageryUniforms.uImg2, uImgXf2: imageryUniforms.uImgXf2 }, far && { uLeaves: { value: far.texture } });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
attribute vec2 leaf; // a card's corner from its middle, metres; zero where nothing turns
uniform vec3 uRight, uUp;
uniform sampler2D uImg2;
uniform vec4 uImgXf2;
${far ? "attribute vec2 cell;" : ""}
varying vec2 vLeaf;
varying vec3 vPetal;
${WIND_PARS}`)
      .replace("#include <color_vertex>", `#include <color_vertex>
  vLeaf = uv${far ? " + cell" : ""};
  vPetal = instanceColor.rgb;
  vec4 under = textureLod(uImg2, uImgXf2.xy + (modelMatrix * instanceMatrix[3]).xz * uImgXf2.z, 1.0);
  vColor.rgb = color.rgb * mix(vec3(1.0), instanceColor.rgb * mix(vec3(1.0), clamp(under.rgb / ${FOREST_RGB}, 0.5, 1.7), 0.5 * under.a), step(0.5, color.a));`)
      .replace("#include <project_vertex>", `
  vec4 mvPosition = modelMatrix * instanceMatrix * vec4(transformed - ${far ? 0.35 : 0.7} * vec3(leaf.x, 0.0, -leaf.y), 1.0); // trees.py FLAT
  float wide = length(leaf);
  if (wide > 0.0) {
    vec3 corner = uRight * leaf.x + uUp * leaf.y;
    mvPosition.xyz += corner * length(instanceMatrix[1].xyz);
    ${far ? "vNormal = cross(uRight, uUp) + vec3(0.0, 0.3, 0.0) + 1.2 * corner / wide;" : "vNormal = normalize(normalize(vNormal) + corner / wide);"} // each clump is lit as a ball
  }${far ? "" : TREE_SWAY}
  gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
uniform sampler2D uLeaves;
varying vec2 vLeaf;
varying vec3 vPetal;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
  float wood = step(vLeaf.x, 0.003), cover = 1.0;
  if (wood < 0.5) {
    vec4 t = texture2D(uLeaves, vLeaf);
    ${far ? `t.rba /= max(t.g, 0.01);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${LEAF_GREEN}), t.a);` : ""}
    vec2 px = vLeaf * vec2(${far?.width ?? COLS * CELL}.0, ${far?.height ?? ROWS * CELL}.0), dx = dFdx(px), dy = dFdy(px);
    cover = t.g * (1.0 + 0.25 * max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))))); // the small sizes average thin leaves away: give it back
    cover = clamp((cover - 0.5) / max(fwidth(cover), 0.001) + 0.5, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb * t.r * 1.55, vPetal * (0.3 + 0.7 * t.r), t.b);
  }
  if (cover < ${full ? "0.02" : "0.5"}) discard;
  diffuseColor.a = ${full ? "cover" : "1.0"};`)
      .replace("#include <normal_fragment_begin>", "float faceDirection = 1.0;\n  vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;")
      .replace("#include <opaque_fragment>", `if (wood < 0.5) { // the sun through the leaves
    vec3 sun = directionalLights[0].direction;
    float behind = pow(max(dot(-normalize(vViewPosition), sun), 0.0), 3.0), under = max(-dot(normal, sun), 0.0);
    outgoingLight += diffuseColor.rgb * vec3(1.1, 1.0, 0.45) * directionalLights[0].color * (0.14 * under + 0.35 * behind);
    outgoingLight *= mix(vec3(0.88, 0.97, 1.1), vec3(1.1, 1.03, 0.86), 0.5 + 0.5 * dot(normal, sun)); // cool in the shade, warm in the sun
  }
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `leaves${full ? "-full" : ""}${far ? "-far" : ""}`;
  finishMaterial(m);
  return m;
}
