// Paints the models' shadow picture (shadowPicture.ts) into the terrain tiles, over the photograph and the map's own lines
// and under its names, and up close a grain on the blurred photograph: grass, soil or paving by its own colour. MapLibre
// keeps the painted tiles, so this runs only when the picture changes or a tile is new.
import type { CustomLayerInterface } from "maplibre-gl";
import { originMatrix } from "@/lib/map/modelTransform";
import { SHADE_FN, shown } from "./shadowPicture";
import { GRAIN_FN, NOISE_PARS } from "./surfaceNoise";

export const SHADOW_LAYER_ID = "model-shadows";
const GRAIN_TILE_Z = 16; // 0.6 m a pixel: coarser tiles could not hold the grain

const VERTEX = `#version 300 es
uniform vec3 uTile; // the tile's north-west corner in the picture, and its side
out vec2 vUv;
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1); // a strip of two triangles, x east, y north
  vUv = uTile.xy + vec2(p.x, 1.0 - p.y) * uTile.z;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uShade;
uniform sampler2D uUnder; // the tile as painted so far
uniform vec2 uDark;
uniform vec3 uArea; // the picture's centre and half its side, metres; no side: no grain
in vec2 vUv;
out vec4 colour;
#define texture2D texture
${SHADE_FN}${NOISE_PARS}${GRAIN_FN}
void main() {
  float light = shadeOf(texture(uShade, vUv).rg, uDark, vUv);
  if (uArea.z > 0.0) light *= grainOf(uArea.xy + (vUv * 2.0 - 1.0) * uArea.z, texelFetch(uUnder, ivec2(gl_FragCoord.xy), 0).rgb);
  colour = vec4(vec3(light / 2.0), 1.0); // doubled by the blending, so that it can lighten too
}`;

export function createShadowLayer(): CustomLayerInterface {
  let program: WebGLProgram | null = null;
  let corners: WebGLVertexArrayObject | null = null;
  let under: WebGLTexture | null = null;
  return {
    id: SHADOW_LAYER_ID,
    type: "custom",
    terrainTileRevision: 0,
    onAdd(_map, gl) {
      program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, source);
        gl.compileShader(s);
        gl.attachShader(program, s);
        gl.deleteShader(s);
      }
      gl.linkProgram(program);
      corners = gl.createVertexArray();
      under = gl.createTexture();
      gl.useProgram(program);
      ["uShade", "uUnder", "uNoise"].forEach((name, i) => gl.uniform1i(gl.getUniformLocation(program!, name), i));
    },
    onRemove(_map, gl) {
      gl.deleteProgram(program);
      gl.deleteVertexArray(corners);
      gl.deleteTexture(under);
    },
    render() {}, // only over terrain
    renderToTerrainTile(gl, { tileID: { canonical: { z, x, y } }, width, height }) {
      const { texture, noise, area, dark } = shown, fine = z >= GRAIN_TILE_Z;
      if (!program || !texture || !dark[1]) return;
      const [unit, , , , , , , , , , , , ox, oy] = originMatrix();
      const n = 2 ** z, k = 1 / (unit * 2 * area.r); // Mercator to picture widths
      const u = (x / n - ox) * k - area.x / (2 * area.r) + 0.5, v = (y / n - oy) * k - area.z / (2 * area.r) + 0.5, side = k / n;
      if (!fine && (u > 1 || v > 1 || u + side < 0 || v + side < 0)) return;
      gl.useProgram(program);
      gl.uniform3f(gl.getUniformLocation(program, "uTile"), u, v, side);
      gl.uniform2f(gl.getUniformLocation(program, "uDark"), dark[0], dark[1]);
      gl.uniform3f(gl.getUniformLocation(program, "uArea"), area.x, area.z, fine ? area.r : 0);
      [texture, under, noise].forEach((t, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.bindSampler(i, null);
      });
      if (fine) {
        gl.activeTexture(gl.TEXTURE1);
        gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, width, height, 0);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      }
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.DST_COLOR, gl.SRC_COLOR, gl.ZERO, gl.ONE);
      gl.bindVertexArray(corners);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    },
  };
}
