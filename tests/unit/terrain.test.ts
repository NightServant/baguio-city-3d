import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ownTerrain } from "@/lib/map/sources";
import { path, tiles } from "@/lib/map/terrainTiles.json";

const aws = (t: string) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${t}.png`;

describe("the terrain", () => {
  it("comes from our own copy in and round the city, and from AWS past its edge", () => {
    const [x0, y0, x1, y1] = tiles[14];
    expect(ownTerrain(aws(`14/${x0}/${y0}`))).toBe(`${path}/14/${x0}/${y0}.webp`);
    expect(ownTerrain(aws(`14/${x1}/${y1}`))).toBe(`${path}/14/${x1}/${y1}.webp`);
    for (const t of [`14/${x0 - 1}/${y0}`, `14/${x1}/${y1 + 1}`, "3/6/3", "15/27360/14870"]) expect(ownTerrain(aws(t))).toBeNull();
    expect(ownTerrain("https://tiles.openfreemap.org/planet/14/13680/7435.pbf")).toBeNull();
  });
  it("has a file for every tile it promises", () => {
    for (const [z, [x0, y0, x1, y1]] of Object.entries(tiles)) for (let x = x0; x <= x1; x++) {
      const files = new Set(readdirSync(`public${path}/${z}/${x}`));
      for (let y = y0; y <= y1; y++) expect(files.has(`${y}.webp`), `${z}/${x}/${y}`).toBe(true);
    }
  });
});
