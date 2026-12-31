import { expect, test } from "@playwright/test";

// MapLibre 6 ships its worker as its own module file, named once in lib/map/maplibre.ts. If the file 404s or the page's
// content policy blocks it, the map stays blank with no error the visitor can see.
test("the map's worker file loads, unblocked, and no icon is missing", async ({ page }) => {
  const workers: [string, number][] = [];
  const missing: string[] = [];
  page.on("response", (r) => {
    if (/maplibre-gl-worker.*\.m?js/.test(r.url())) workers.push([r.url(), r.status()]);
  });
  page.on("console", (m) => {
    if (m.text().includes("could not be loaded")) missing.push(m.text());
  });
  await page.addInitScript(() => {
    const blocked: string[] = [];
    (window as unknown as { __blocked: string[] }).__blocked = blocked;
    document.addEventListener("securitypolicyviolation", (e) => {
      if (e.effectiveDirective === "worker-src") blocked.push(e.blockedURI);
    });
  });
  await page.goto("/map");
  await expect(page.locator("[data-map-idle='true']")).toBeAttached({ timeout: 45_000 });
  expect(workers.length, "requests for the worker file").toBeGreaterThan(0);
  expect(workers.every(([, status]) => status === 200), JSON.stringify(workers)).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { __blocked: string[] }).__blocked)).toEqual([]);
  expect(missing).toEqual([]);
});
