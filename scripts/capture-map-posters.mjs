// Captures two stills of the running app's map for the homepage.
// Usage: build and start the app, then: BASE_URL=http://localhost:3000 node scripts/capture-map-posters.mjs
import { chromium } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
// Hide everything but the map canvas: HUD panels, header, attribution. The
// homepage prints the attribution under each image instead.
const MAP_ONLY =
  "body * { visibility: hidden !important; } .maplibregl-map, .maplibregl-canvas-container, .maplibregl-canvas { visibility: visible !important; }";

const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, colorScheme: "light", reducedMotion: "reduce" });

/** Puts MapLibre's instance on window.__map, through the React fiber of the map's container. */
const findMap = () => {
  const el = document.querySelector(".maplibregl-map"), seen = new Set();
  const scan = (v, d = 0) => {
    if (!v || typeof v !== "object" || seen.has(v) || d > 4) return null;
    seen.add(v);
    if (typeof v.jumpTo === "function" && typeof v.getStyle === "function") return v;
    for (const k of Object.keys(v)) { const r = scan(v[k], d + 1); if (r) return r; }
    return null;
  };
  let map = null;
  for (let f = el[Object.keys(el).find((k) => k.startsWith("__reactFiber"))]; f && !map; f = f.return) map = scan(f.memoizedState);
  window.__map = map;
};

async function capture(path, view, quality) {
  await page.goto(`${BASE}/map?quality=full`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-map-idle="true"]', { timeout: 60_000 });
  if (view) {
    await page.evaluate(findMap);
    const [lng, lat, zoom, pitch, bearing] = view;
    await page.evaluate((c) => window.__map.jumpTo(c), { center: [lng, lat], zoom, pitch, bearing });
  }
  await page.waitForTimeout(9000); // the models
  await page.addStyleTag({ content: MAP_ONLY });
  await page.locator(".maplibregl-map").screenshot({ path, type: "jpeg", quality });
}

const HERO = process.env.HERO ? JSON.parse(process.env.HERO) : [120.5946, 16.4112, 17.6, 66, 35]; // Burnham Lake, with Session Road and the cathedral behind
await capture(process.env.OUT ?? "public/home/hero-map.jpg", HERO, 42);
if (!process.env.OUT) await capture("public/home/demo-map.jpg", null, 42);
await browser.close();
