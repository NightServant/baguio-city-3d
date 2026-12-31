// Paints the models' shadow picture (shadowPicture.ts) into the terrain tiles, over the photograph and the map's own lines
// and under its names. MapLibre keeps the painted tiles, so this runs only when the picture changes or a tile is new.
import type { CustomLayerInterface } from "maplibre-gl";
import { originMatrix } from "@/lib/map/modelTransform";
import { SHADE_FN, shown } from "./shadowPicture";

export const SHADOW_LAYER_ID = "model-shadows";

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
uniform vec2 uDark;
in vec2 vUv;
out vec4 colour;
${SHADE_FN}
void main() { colour = vec4(0.0, 0.0, 0.0, 1.0 - shadeOf(texture(uShade, vUv).rg, uDark, vUv)); }`;

export function createShadowLayer(): CustomLayerInterface {
  let program: WebGLProgram | null = null;
  let corners: WebGLVertexArrayObject | null = null;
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
    },
    onRemove(_map, gl) {
      gl.deleteProgram(program);
      gl.deleteVertexArray(corners);
    },
    render() {}, // only over terrain
    renderToTerrainTile(gl, { tileID: { canonical: { z, x, y } } }) {
      const { texture, area, dark } = shown;
      if (!program || !texture || !dark[1]) return;
      const [unit, , , , , , , , , , , , ox, oy] = originMatrix();
      const n = 2 ** z, k = 1 / (unit * 2 * area.r); // Mercator to picture widths
      const u = (x / n - ox) * k - area.x / (2 * area.r) + 0.5, v = (y / n - oy) * k - area.z / (2 * area.r) + 0.5, side = k / n;
      if (u > 1 || v > 1 || u + side < 0 || v + side < 0) return;
      gl.useProgram(program);
      gl.uniform3f(gl.getUniformLocation(program, "uTile"), u, v, side);
      gl.uniform2f(gl.getUniformLocation(program, "uDark"), dark[0], dark[1]);
      gl.uniform1i(gl.getUniformLocation(program, "uShade"), 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.bindSampler(0, null);
      gl.bindVertexArray(corners);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    },
  };
}
