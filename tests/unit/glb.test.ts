import { readdirSync, readFileSync } from "node:fs";
import { Box3, Matrix4, type Mesh, type InstancedMesh, type MeshStandardMaterial, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { isGroundMaterial } from "@/components/map/layers/imageryAtlas";
import { glbJson, readGlb } from "@/lib/map/glb";
import * as kit from "@/lib/map/threeKit";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const bytes = (f: string) => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const files = (dir: string) => readdirSync(`public/models/${dir}`).filter((f) => f.endsWith(".glb")).map((f) => `public/models/${dir}/${f}`);
const all = ["buildings", "roads", "flora", "kit", "landmarks"].flatMap(files);
const landmark = (slug: string) => files("landmarks").find((f) => f.includes(`/${slug}.`))!;

describe("readGlb", () => {
  beforeAll(() => { vi.stubGlobal("createImageBitmap", async () => ({ width: 4, height: 4 })); });

  it("reads tiles and the flora shapes as three's own loader does", async () => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    for (const f of [files("buildings")[9], files("roads")[900], files("flora")[0]]) {
      const theirs: { name: string; box: Box3; tris: number; colour: number[] }[] = [];
      const g = await loader.parseAsync(bytes(f), "");
      g.scene.updateMatrixWorld();
      g.scene.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        const c = m.geometry.getAttribute("color");
        theirs.push({ name: m.name, box: new Box3().setFromObject(m), tris: m.geometry.index!.count / 3, colour: [c.getX(5), c.getY(5), c.getZ(5), c.getW(5)] });
      });
      const ours = await readGlb(kit, bytes(f));
      expect(ours.map((p, i) => p.name || theirs[i].name)).toEqual(theirs.map((t) => t.name)); // three makes up a name where there is none
      ours.forEach((p, i) => {
        p.geometry.computeBoundingBox();
        const box = p.geometry.boundingBox!.clone().applyMatrix4(p.matrices[0]);
        expect(box.min.distanceTo(theirs[i].box.min)).toBeLessThan(1e-3);
        expect(box.max.distanceTo(theirs[i].box.max)).toBeLessThan(1e-3);
        expect(p.geometry.index!.count / 3).toBe(theirs[i].tris);
        const c = p.geometry.getAttribute("color");
        expect([c.getX(5), c.getY(5), c.getZ(5), c.getW(5)]).toEqual(theirs[i].colour);
      });
    }
  });

  it("reads a landmark's copies, pictures and materials", async () => {
    const f = landmark("burnham-park");
    const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register((p) => {
      p.loadTextureImage = async () => new kit.Texture(); // no pictures in Node
      return { name: "no-pictures" };
    }).parseAsync(bytes(f), "");
    const theirs: Mesh[] = [];
    g.scene.updateMatrixWorld();
    g.scene.traverse((o) => { if ((o as Mesh).isMesh) theirs.push(o as Mesh); });
    const ours = await readGlb(kit, bytes(f));
    expect(ours.map((p) => p.matrices.length)).toEqual(theirs.map((m) => ((m as InstancedMesh).isInstancedMesh ? (m as InstancedMesh).count : 1)));
    ours.forEach((p, i) => {
      const t = theirs[i], mat = t.material as MeshStandardMaterial;
      const last = new Matrix4(), v = new Vector3();
      if ((t as InstancedMesh).isInstancedMesh) (t as InstancedMesh).getMatrixAt(p.matrices.length - 1, last);
      last.premultiply(t.matrixWorld);
      const a = t.geometry.getAttribute("position"), b = p.geometry.getAttribute("position");
      const at = v.fromBufferAttribute(a, 3).applyMatrix4(last).clone();
      expect(v.fromBufferAttribute(b, 3).applyMatrix4(p.matrices.at(-1)!).distanceTo(at)).toBeLessThan(0.02); // three leaves int16 rotations a hair off unit length, and a copied shape lies about 130 m from its own origin
      expect(p.material.name).toBe(mat.name);
      expect(p.material.roughness).toBeCloseTo(mat.roughness, 6);
      expect(p.material.metalness).toBeCloseTo(mat.metalness, 6);
      expect(!!p.material.map).toBe(!!mat.map);
      if (mat.map) expect(p.material.map!.repeat.toArray()).toEqual(mat.map.repeat.toArray());
      p.material.color.forEach((c, k) => expect(c).toBeCloseTo(mat.color.toArray()[k], 6));
    });
  });

  it("reads a hero's normals, which its photographed ground and water do without", async () => {
    const heroes = Object.entries(JSON.parse(readFileSync("model/landmarks.json", "utf8")) as Record<string, { hero?: boolean }>).filter(([, l]) => l.hero).map(([s]) => s);
    expect(heroes).toContain("baguio-cathedral");
    for (const slug of [...heroes, "session-road"]) {
      for (const p of await readGlb(kit, bytes(landmark(slug)))) {
        const n = p.geometry.getAttribute("normal");
        const plain = isGroundMaterial(p.material.name) || p.material.name.endsWith("_water");
        expect(!!n, `${slug} ${p.material.name}`).toBe(slug !== "session-road" && !plain);
        if (n) for (const i of [0, n.count >> 1, n.count - 1]) expect(new Vector3().fromBufferAttribute(n, i).length()).toBeCloseTo(1, 1);
      }
    }
  });

  // The reader knows this project's files only. A builder that starts writing something else must fail here, not on screen.
  it("covers everything the shipped files contain", () => {
    const known = ["KHR_mesh_quantization", "EXT_meshopt_compression", "KHR_texture_transform", "EXT_texture_webp", "EXT_mesh_gpu_instancing"];
    const odd = new Set<string>();
    for (const f of all) {
      const j = glbJson(bytes(f));
      for (const e of j.extensionsUsed ?? []) if (!known.includes(e)) odd.add(`${f}: ${e}`);
      for (const n of j.nodes) for (const k of Object.keys(n)) if (!["mesh", "name", "translation", "scale", "extensions"].includes(k)) odd.add(`${f}: node ${k}`);
      for (const m of j.meshes) for (const p of m.primitives) {
        if ((p.mode ?? 4) !== 4 || p.indices == null || p.material == null) odd.add(`${f}: primitive`);
        for (const [k, a] of Object.entries(p.attributes)) {
          const shapes = /\/(archetypes|parts)\./.test(f); // trees, people and house parts, copied as they are; the batches of the rest need one format
          const want = { POSITION: shapes ? "5126 VEC3" : "5123 VEC3", COLOR_0: "5121 VEC4", TEXCOORD_0: "5123 VEC2", TEXCOORD_1: shapes ? "5126 VEC2" : "",
            NORMAL: shapes || f.includes("/landmarks/") ? "5120 VEC3" : "" }[k];
          if (`${j.accessors[a].componentType} ${j.accessors[a].type}` !== want) odd.add(`${f}: ${k}`);
        }
      }
      for (const m of j.materials) for (const k of Object.keys(m)) if (!["name", "pbrMetallicRoughness", "doubleSided"].includes(k)) odd.add(`${f}: material ${k}`);
    }
    expect([...odd].slice(0, 5)).toEqual([]);
    expect(all.length).toBeGreaterThan(3_000);
  });
});
