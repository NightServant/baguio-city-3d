import { readdirSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { glbJson, readGlb, type Part } from "@/lib/map/glb";
import * as kit from "@/lib/map/threeKit";

const bytes = (f: string) => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const index = JSON.parse(readFileSync("public/models/flora/index.json", "utf8")) as { archetypes: string; meshes: string[]; far: number };

describe("the city's trees", () => {
  let shapes: Map<string, Part>;
  beforeAll(async () => { shapes = new Map((await readGlb(kit, bytes(`public${index.archetypes}`))).map((p) => [p.name, p])); });
  const trees = index.meshes.slice(0, index.far);
  const triangles = (name: string) => shapes.get(name)!.geometry.index!.count / 3;
  /** Corners of leaf cards (they turn to the camera), and of fixed leaves and limbs. */
  const cards = (name: string) => {
    const a = shapes.get(name)!.geometry.getAttribute("leaf");
    return Array.from({ length: a.count }, (_, i) => Math.hypot(a.getX(i), a.getY(i))).filter((r) => r > 0).length / 4;
  };

  it("have limbs and clumps of leaves, in three levels of detail", () => {
    expect(trees).toContain("pine");
    expect(trees).toContain("weeping");
    for (const t of trees) {
      expect(triangles(t), t).toBeGreaterThanOrEqual(120);
      expect(triangles(t), t).toBeLessThanOrEqual(250);
      expect(triangles(`${t}_mid`), `${t}_mid`).toBeLessThanOrEqual(90);
      expect(triangles(`${t}_lod`), `${t}_lod`).toBeLessThanOrEqual(26);
      if (t !== "araucaria") expect(cards(t), `${t}'s clumps`).toBeGreaterThanOrEqual(20); // its flat fronds don't turn
      expect(cards(`${t}_lod`), `${t}_lod's clumps`).toBeGreaterThanOrEqual(3);
    }
  });

  it("stand in the landmarks too: no landmark file carries trees of its own", () => {
    const own = readdirSync("public/models/landmarks").filter((f) => f.endsWith(".glb"))
      .filter((f) => glbJson(bytes(`public/models/landmarks/${f}`)).materials.some((m) => m.name === "MAT_flora"));
    expect(own).toEqual([]);
  });
});
