import { gzipSync } from "node:zlib";
import { expect, test } from "@playwright/test";

test("the 3D runtime and a landmark visit stay within budget", async ({ page }) => {
  const js = new Map<string, number>();
  const models = new Map<string, number>();
  page.on("response", async (r) => {
    const url = new URL(r.url());
    if (url.origin !== new URL(page.url() || "http://localhost").origin) return;
    const body = await r.body().catch(() => null);
    if (!body) return;
    if (url.pathname.endsWith(".js") && /THREE\.WebGLRenderer:|THREE\.GLTFLoader:|MeshoptDecoder/.test(body.toString("latin1"))) js.set(url.pathname, gzipSync(body, { level: 9 }).length); // three's own chunks (its warning strings), not the map's mentions
    if (url.pathname.startsWith("/models/")) models.set(url.pathname, body.length);
  });
  await page.goto("/map?dest=baguio-cathedral");
  await expect.poll(() => [...models.keys()].some((p) => p.includes("baguio-cathedral.")), { timeout: 30_000 }).toBe(true);
  await page.waitForTimeout(5_000);
  const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
  console.log(`3D runtime chunks: ${[...js.keys()].join(", ")} = ${sum(js)} bytes gzipped; models ${models.size} files = ${sum(models)} bytes`);
  // C6: the 3D runtime is <= 180 KiB gzipped, measured on the files served (178,859 bytes on 2026-12-30).
  expect(sum(js), "3D runtime, gzipped bytes").toBeGreaterThan(0);
  expect(sum(js), "3D runtime, gzipped bytes").toBeLessThanOrEqual(180 * 1024);
  // C6 session: 10 MiB (the owner raised it from 6 MiB on 2026-10-08, performance budgets unchanged). Measured then on this
  // visit: 8.6 to 9.4 MB decoded (massing 4.3, roads 2.7 with their index, landmarks 2.0, flora and textures 0.4).
  expect(sum(models), "session bytes for this visit").toBeLessThanOrEqual(10 * 1024 * 1024);
});
