// Reads this project's own model files, as gltfpack writes them (model/scripts): flat nodes, uint16 positions, uint8
// colours, int8 normals (heroes only), meshopt-compressed buffers, WebP pictures, GPU instances. Not a general glTF
// reader: tests/unit/glb.test.ts fails when a shipped file holds anything else. It replaces three's GLTFLoader, 20 KB
// gzipped of the 180 (C6).
import type { BufferGeometry, Matrix4, Texture } from "three";

type ThreeKit = typeof import("./threeKit");
interface Accessor { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean; min?: number[]; max?: number[] }
interface View { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number;
  extensions?: { EXT_meshopt_compression?: { byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string } } }
interface TextureRef { index: number; extensions?: { KHR_texture_transform?: { offset?: [number, number]; scale?: [number, number] } } }
export interface Gltf {
  extensionsUsed?: string[];
  nodes: { mesh?: number; name?: string; translation?: number[]; scale?: number[];
    extensions?: { EXT_mesh_gpu_instancing?: { attributes: { TRANSLATION?: number; ROTATION?: number; SCALE?: number } } } }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number; material: number; mode?: number }[] }[];
  materials: { name?: string; doubleSided?: boolean; pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: TextureRef; roughnessFactor?: number; metallicFactor?: number } }[];
  textures?: { sampler?: number; extensions?: { EXT_texture_webp?: { source: number } } }[];
  samplers?: { magFilter?: number }[];
  images?: { bufferView: number; mimeType: string }[];
  accessors: Accessor[];
  bufferViews: View[];
}

export interface PartMaterial { name: string; color: number[]; roughness: number; metalness: number; doubleSided: boolean; map: Texture | null }
/** One thing to draw: a shape, what it is made of, and where its copies stand, in the file's metres. */
export interface Part { name: string; geometry: BufferGeometry; material: PartMaterial; matrices: Matrix4[] }

/** The same for the same picture, whichever file it came in: 34 of the hotels' fronts are one. */
function pictureId(bytes: Uint8Array): string {
  let h = 2166136261;
  for (const b of bytes) h = Math.imul(h ^ b, 16777619);
  return `${bytes.length}-${h >>> 0}`;
}

const JSON_AT = 20; // after the GLB header and the first chunk's length and type
export function glbJson(buf: ArrayBuffer): Gltf {
  return JSON.parse(new TextDecoder().decode(new Uint8Array(buf, JSON_AT, new DataView(buf).getUint32(12, true))));
}

const ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5126: Float32Array } as const;
const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/** One of the GLB files laid end to end in a pack (build_roads.py ship_far): each says its own length. */
export function glbIn(pack: Uint8Array, place: number): ArrayBuffer {
  const view = new DataView(pack.buffer, pack.byteOffset), length = (at: number) => view.getUint32(at + 8, true);
  let at = 0;
  for (; place; place--) at += length(at);
  return new Uint8Array(pack.subarray(at, at + length(at))).buffer;
}

export async function readGlb(kit: ThreeKit, buf: ArrayBuffer): Promise<Part[]> {
  await kit.MeshoptDecoder.ready;
  const g = glbJson(buf);
  const bin = JSON_AT + new DataView(buf).getUint32(12, true) + 8;
  const views = new Map<number, Uint8Array>();
  const view = (i: number) => {
    let out = views.get(i);
    if (!out) {
      const v = g.bufferViews[i], z = v.extensions?.EXT_meshopt_compression;
      if (z) {
        out = new Uint8Array(z.count * z.byteStride);
        kit.MeshoptDecoder.decodeGltfBuffer(out, z.count, z.byteStride, new Uint8Array(buf, bin + (z.byteOffset ?? 0), z.byteLength), z.mode, z.filter);
      } else out = new Uint8Array(buf.slice(bin + (v.byteOffset ?? 0), bin + (v.byteOffset ?? 0) + v.byteLength));
      views.set(i, out);
    }
    return out;
  };
  /** An accessor's numbers and how many of them lie from one element to the next (a uint16 position is padded to 4). */
  const read = (i: number) => {
    const a = g.accessors[i], T = ARRAYS[a.componentType as keyof typeof ARRAYS], v = view(a.bufferView);
    const step = (g.bufferViews[a.bufferView].byteStride ?? SIZE[a.type] * T.BYTES_PER_ELEMENT) / T.BYTES_PER_ELEMENT;
    return { step, normalized: !!a.normalized, array: new T(v.buffer as ArrayBuffer, a.byteOffset ?? 0, a.count * step) };
  };

  const pictures = new Map<string, Promise<Texture>>();
  const picture = (ref: TextureRef) => {
    const key = JSON.stringify(ref);
    let p = pictures.get(key);
    if (!p) {
      const t = g.textures![ref.index], im = g.images![t.extensions!.EXT_texture_webp!.source];
      p = createImageBitmap(new Blob([view(im.bufferView) as Uint8Array<ArrayBuffer>], { type: im.mimeType }), { premultiplyAlpha: "none", colorSpaceConversion: "none" }).then((bitmap) => {
        const tex = new kit.Texture(bitmap);
        tex.name = pictureId(view(im.bufferView));
        const at = ref.extensions?.KHR_texture_transform;
        tex.offset.fromArray(at?.offset ?? [0, 0]);
        tex.repeat.fromArray(at?.scale ?? [1, 1]);
        tex.wrapS = tex.wrapT = kit.RepeatWrapping;
        tex.colorSpace = kit.SRGBColorSpace;
        tex.flipY = false;
        tex.anisotropy = 8; // three clamps it to the GPU's limit; crisp facades at an angle
        if (g.samplers?.[t.sampler ?? -1]?.magFilter === 9728) { // a palette of single colours
          tex.magFilter = kit.NearestFilter;
          tex.generateMipmaps = false;
          tex.minFilter = kit.NearestFilter;
        }
        tex.needsUpdate = true;
        return tex;
      });
      pictures.set(key, p);
    }
    return p;
  };
  const materials = await Promise.all(g.materials.map(async (m): Promise<PartMaterial> => {
    const p = m.pbrMetallicRoughness ?? {};
    return { name: m.name ?? "", color: (p.baseColorFactor ?? [1, 1, 1]).slice(0, 3), roughness: p.roughnessFactor ?? 1, metalness: p.metallicFactor ?? 1,
      doubleSided: !!m.doubleSided, map: p.baseColorTexture ? await picture(p.baseColorTexture) : null };
  }));

  const parts: Part[] = [];
  for (const n of g.nodes) {
    if (n.mesh == null) continue;
    const trs = (t: ArrayLike<number> = [0, 0, 0], r: ArrayLike<number> = [0, 0, 0, 1], s: ArrayLike<number> = [1, 1, 1]) =>
      new kit.Matrix4().compose(new kit.Vector3(t[0], t[1], t[2]), new kit.Quaternion(r[0], r[1], r[2], r[3]).normalize(), new kit.Vector3(s[0], s[1], s[2]));
    const node = trs(n.translation, undefined, n.scale);
    const copies = n.extensions?.EXT_mesh_gpu_instancing?.attributes;
    let matrices = [node];
    if (copies) {
      const [t, r, s] = [copies.TRANSLATION, copies.ROTATION, copies.SCALE].map((i) => (i == null ? null : read(i)));
      const at = (a: typeof t, i: number) => a?.array.subarray(i * a.step, (i + 1) * a.step); // a quaternion's int16 scale goes in normalize()
      const count = g.accessors[(copies.TRANSLATION ?? copies.ROTATION ?? copies.SCALE)!].count;
      matrices = Array.from({ length: count }, (_, i) => trs(at(t, i), at(r, i), at(s, i)).premultiply(node));
    }
    for (const p of g.meshes[n.mesh].primitives) {
      const geometry = new kit.BufferGeometry();
      for (const [name, key] of [["POSITION", "position"], ["COLOR_0", "color"], ["TEXCOORD_0", "uv"], ["TEXCOORD_1", "leaf"], ["NORMAL", "normal"]]) {
        if (p.attributes[name] == null) continue;
        const a = read(p.attributes[name]);
        geometry.setAttribute(key, new kit.BufferAttribute(a.array, a.step, a.normalized));
      }
      geometry.setIndex(new kit.BufferAttribute(read(p.indices).array, 1));
      parts.push({ name: n.name ?? "", geometry, material: materials[p.material], matrices });
    }
  }
  return parts;
}
