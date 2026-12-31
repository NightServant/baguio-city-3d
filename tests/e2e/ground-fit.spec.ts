import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { findMap, lookAt } from "./find-map";

// Every road, building and tree is fitted, at build time, to the ground MapLibre draws (build_massing.Ground,
// lm_common.map_ground). MapLibre 6 moved that ground half a terrain pixel and sank roads and the lake into the hills, so
// this compares the heights the shipped tree tiles stand on with the ground on screen, on the slopes of Mines View.
test("the models stand on the ground the map draws", async ({ page }) => {
  const index = JSON.parse(readFileSync("public/models/flora/index.json", "utf8")) as { z: number; tiles: [number, number, number, number, string][] };
  const n = 2 ** index.z;
  const merc = (lat: number) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
  const lat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
  const view: [number, number] = [120.62745, 16.419638];
  const [tx, ty] = [Math.floor(((view[0] + 180) / 360) * n), Math.floor(merc(view[1]) * n)];
  const [, , , lowest, file] = index.tiles.find((t) => t[0] === tx && t[1] === ty)!;
  const buf = readFileSync(`public/models/flora/${file}`);
  const k = 40_075_016.686 * Math.cos((lat((ty + 0.5) / n) * Math.PI) / 180);
  const points: [number, number, number][] = [];
  for (let o = 0; o + 8 <= buf.length && points.length < 400; o += 8) {
    const east = buf.readUInt16LE(o) / 80 - 400, north = buf.readUInt16LE(o + 2) / 80 - 400;
    points.push([((tx + 0.5) / n + east / k) * 360 - 180, lat((ty + 0.5) / n - north / k), lowest + buf.readUInt16LE(o + 4) / 20]);
  }
  await page.goto("/map");
  await expect(page.locator("[data-map-idle='true']")).toBeAttached({ timeout: 45_000 });
  await findMap(page);
  await lookAt(page, view, 17);
  const off = await page.evaluate((ps) => ps
    .map(([lng, la, z]) => Math.abs(z - (window.__map.queryTerrainElevation([lng, la]) ?? NaN)))
    .filter(Number.isFinite).sort((a, b) => a - b), points);
  console.log(`${off.length} plants: median ${off[off.length >> 1].toFixed(2)} m, 95th percentile ${off[Math.floor(off.length * 0.95)].toFixed(2)} m off the drawn ground`);
  expect(off.length).toBeGreaterThan(300);
  expect(off[off.length >> 1], "median height error, metres").toBeLessThan(0.1);
  expect(off[Math.floor(off.length * 0.95)], "95th percentile height error, metres").toBeLessThan(0.5); // a few stand on paving
});
