// The landmarks' pictures, each on the graphics chip once however many landmarks use it (112 of 178 are different), so parts
// share their draw calls (lib/map/batch.ts). The small ones (walls, roofs, paving: 256 or 128 px squares) are the pages of
// one texture besides, and parts with different ones go in one call. Each part used to cost a call of its own: half of the
// processor's time on our models.
import type { BufferGeometry, DataArrayTexture, MeshStandardMaterial, Texture } from "three";

type ThreeKit = typeof import("@/lib/map/threeKit");

const SIDE = 256, PAGES = 64, PAGE_BYTES = SIDE * SIDE * 4;
const uniform = { uStack: { value: null as DataArrayTexture | null } };
const free = Array.from({ length: PAGES }, (_, i) => PAGES - 1 - i);
let pen: CanvasRenderingContext2D | null = null;

/** Whether a picture can be a page: square, no larger than one, and not a palette of single colours. */
export const fitsPage = (t: { image: { width: number; height: number }; generateMipmaps: boolean }) =>
  t.generateMipmaps && t.image.width === t.image.height && (t.image.width === SIDE || t.image.width === SIDE / 2);

function addPage(k: ThreeKit, t: Texture): number | null {
  if (!fitsPage(t as Texture<ImageBitmap>) || !free.length) return null;
  if (!pen) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIDE;
    pen = canvas.getContext("2d", { willReadFrequently: true });
    if (!pen) return null;
  }
  const s = (uniform.uStack.value ??= (() => {
    const a = new k.DataArrayTexture(new Uint8Array(PAGE_BYTES * PAGES), SIDE, SIDE, PAGES);
    a.colorSpace = k.SRGBColorSpace;
    a.wrapS = a.wrapT = k.RepeatWrapping;
    a.magFilter = k.LinearFilter;
    a.minFilter = k.LinearMipmapLinearFilter;
    a.generateMipmaps = true;
    a.anisotropy = 8; // three clamps it to the GPU's limit
    return a;
  })());
  const page = free.pop()!;
  pen.clearRect(0, 0, SIDE, SIDE);
  pen.drawImage(t.image as ImageBitmap, 0, 0, SIDE, SIDE);
  (s.image.data as Uint8Array).set(pen.getImageData(0, 0, SIDE, SIDE).data, page * PAGE_BYTES);
  s.addLayerUpdate(page);
  s.needsUpdate = true;
  return page;
}

interface Held { page: number | null; map: Texture | null; users: number } // a page, or a texture of its own
const pictures = new Map<string, Held>();
/** One landmark's use of a picture, to be given back with letGo. Its name says which it is (lib/map/glb.ts). */
export function hold(k: ThreeKit, t: Texture): Held {
  let h = pictures.get(t.name);
  if (!h) {
    const page = addPage(k, t), map = page === null ? t.clone() : null;
    if (map) { // the corners hold its place (placed)
      map.offset.set(0, 0);
      map.repeat.set(1, 1);
      map.needsUpdate = true;
    }
    pictures.set(t.name, (h = { page, map, users: 0 }));
  }
  h.users++;
  return h;
}
export function letGo(name: string) {
  const h = pictures.get(name);
  if (!h || --h.users) return;
  h.map?.dispose(); // three sends it again should it be drawn again
  if (h.page === null) return;
  free.push(h.page);
  pictures.delete(name);
}

/** For a new renderer, whose graphics memory is empty: three would send only the pages added since the last one drew. */
export function sendAgain() {
  for (const h of pictures.values()) if (h.page !== null) uniform.uStack.value!.addLayerUpdate(h.page);
}

/** The shape with its picture's place written out: where on the picture (its own offset and scale worked in), and which page if it is one. */
export function placed(k: ThreeKit, g: BufferGeometry, t: Texture, page: number | null): BufferGeometry {
  const uv = g.getAttribute("uv"), size = page === null ? 2 : 3, at = new Float32Array(uv.count * size);
  for (let i = 0; i < uv.count; i++) {
    at[i * size] = t.offset.x + t.repeat.x * uv.getX(i);
    at[i * size + 1] = t.offset.y + t.repeat.y * uv.getY(i);
    if (page !== null) at[i * size + 2] = page;
  }
  g.deleteAttribute("uv");
  g.setAttribute(page === null ? "uv" : "page", new k.BufferAttribute(at, size));
  return g;
}

/** For a material whose shapes went through placed with a page: what the shader changes before it call the picture still works. */
export function stacked(m: MeshStandardMaterial) {
  const own = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, renderer) => {
    own(sh, renderer);
    Object.assign(sh.uniforms, uniform);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 page;\nvarying vec3 vPage;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n  vPage = page;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform highp sampler2DArray uStack;\nvarying vec3 vPage;\n#define vMapUv vPage.xy")
      .replace("#include <map_fragment>", "vec4 sampledDiffuseColor = texture(uStack, vPage);\n  diffuseColor *= sampledDiffuseColor;");
  };
  m.customProgramCacheKey = () => `${key}|stacked`;
}
