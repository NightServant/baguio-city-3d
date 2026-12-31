import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The small parts on ordinary houses (model/scripts/build_kit.py): what a tile may hold, and where a part may stand.
const DIR = "public/models/kit/";
const index = existsSync(`${DIR}index.json`) ? JSON.parse(readFileSync(`${DIR}index.json`, "utf8")) : null;
const RECORD = 10;

describe("the parts kit", () => {
  it("ships its parts in 20 KiB", () => {
    expect(index).not.toBeNull();
    expect(statSync(`public${index.parts}`).size).toBeLessThanOrEqual(20 * 1024);
  });

  it("has whole records of known parts and colours, at most 100 KiB a tile", () => {
    for (const [, , count, , name] of index.tiles) {
      const b = readFileSync(DIR + name);
      expect(b.length, name).toBe(count * RECORD);
      expect(b.length, name).toBeLessThanOrEqual(100 * 1024);
      for (let i = 0; i < b.length; i += RECORD) {
        if (b[i + 6] >= index.names.length || b[i + 9] >= index.palette.length || !b[i + 8]) throw new Error(`${name}: record ${i / RECORD}`);
      }
    }
  });

  it("stands clear of every landmark", () => {
    const registry = JSON.parse(readFileSync("model/landmarks.json", "utf8")) as Record<string, { exclusion: [number, number][] | null }>;
    const rings = Object.values(registry).flatMap((l) => (l.exclusion ? [l.exclusion] : [])).map((ring) => ({
      ring, w: Math.min(...ring.map((p) => p[0])), e: Math.max(...ring.map((p) => p[0])), s: Math.min(...ring.map((p) => p[1])), n: Math.max(...ring.map((p) => p[1])) }));
    const lat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI, size = 2 ** index.z;
    let checked = 0;
    for (const [x, y, , , name] of index.tiles) {
      const cx = (x + 0.5) / size, cy = (y + 0.5) / size, metre = 1 / (40_075_016.686 * Math.cos((lat(cy) * Math.PI) / 180));
      const west = (x / size) * 360 - 180, east = ((x + 1) / size) * 360 - 180, near = rings.filter((r) => r.e > west && r.w < east && r.n > lat((y + 1) / size) && r.s < lat(y / size));
      if (!near.length) continue;
      const b = readFileSync(DIR + name);
      for (let i = 0; i < b.length; i += RECORD) {
        const px = (cx + (b.readUInt16LE(i) / 80 - 400) * metre) * 360 - 180, py = lat(cy - (b.readUInt16LE(i + 2) / 80 - 400) * metre);
        checked++;
        for (const { ring } of near) {
          let inside = false;
          for (let a = 0, c = ring.length - 1; a < ring.length; c = a++)
            if (ring[a][1] > py !== ring[c][1] > py && px < ((ring[c][0] - ring[a][0]) * (py - ring[a][1])) / (ring[c][1] - ring[a][1]) + ring[a][0]) inside = !inside;
          if (inside) throw new Error(`${name}: ${index.names[b[i + 6]]} at ${px.toFixed(6)}, ${py.toFixed(6)}`);
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });
});
