import type { Page } from "@playwright/test";
import type { Map as MapLibreMap } from "maplibre-gl";

declare global {
  interface Window { __map: MapLibreMap }
}

/** Puts the page's MapLibre instance on window.__map: from the React fiber above the map's container, as the app keeps
 *  no global. Call after [data-map-idle]. */
export const findMap = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector(".maplibregl-map")! as unknown as Record<string, unknown>;
    type Fiber = { memoizedState: unknown; return: Fiber | null };
    const seen = new Set<unknown>();
    const scan = (v: unknown, d = 0): MapLibreMap | null => {
      if (!v || typeof v !== "object" || seen.has(v) || d > 4) return null;
      seen.add(v);
      if (typeof (v as MapLibreMap).getPitch === "function") return v as MapLibreMap;
      for (const k of Object.keys(v)) { const r = scan((v as Record<string, unknown>)[k], d + 1); if (r) return r; }
      return null;
    };
    let map: MapLibreMap | null = null;
    for (let f = el[Object.keys(el).find((k) => k.startsWith("__reactFiber"))!] as Fiber | null; f && !map; f = f.return) map = scan(f.memoizedState);
    window.__map = map!;
  });

/** Moves the camera and waits until the view's tiles are in: a minute, as the test browser draws without a graphics card. */
export async function lookAt(page: Page, center: [number, number], zoom: number, pitch = 0, bearing = 0) {
  await page.evaluate((c) => { window.__map.jumpTo(c); }, { center, zoom, pitch, bearing });
  await page.waitForFunction(() => window.__map.loaded() && window.__map.areTilesLoaded(), null, { timeout: 60_000 });
}
