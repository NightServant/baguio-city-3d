// The model's reference views: six fixed cameras, day and night, with a screenshot, draw calls and triangles for each.
// Every phase of the 3D masterplan compares its run with an earlier one (docs/superpowers/plans/2026-12-30-*-masterplan.md).
// Run (dev server up): node model/scripts/reference_views.mjs <label> [view ...]
//   writes model/data/renders/reference/<label>/<view>-<day|night>.png and views.json, and prints a table.
// Env: BASE (default http://localhost:3000), QUERY (added to /map, e.g. "?quality=light"), GPU=0 for software WebGL.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const VIEWS = {
  default: [120.596, 16.4023, 13.5, 60, -20], // what a visitor sees first
  "session-road": [120.5967, 16.4118, 16.5, 60, 30], // the heaviest street
  cathedral: [120.598528, 16.412729, 17.8, 60, 300], // a landmark close up
  burnham: [120.594665, 16.410741, 17, 55, -25], // water, trees, boats
  "mines-view": [120.62745, 16.419638, 17.5, 65, -60], // slopes and railings
  horizon: [120.59, 16.405, 14.6, 76, 20], // haze and distance
};
const [label, ...only] = process.argv.slice(2);
if (!label) throw new Error("usage: reference_views.mjs <label> [view ...]");
const url = `${process.env.BASE ?? "http://localhost:3000"}/map${process.env.QUERY ?? ""}`;
const dir = `model/data/renders/reference/${label}`;
mkdirSync(dir, { recursive: true });
const args = process.env.GPU === "0"
  ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
  : ["--use-angle=metal", "--ignore-gpu-blocklist"];
const browser = await chromium.launch({ args });
const jobs = (only.length ? only : Object.keys(VIEWS)).map((v) => [v, VIEWS[v]]);
const rows = [];

/** Finds MapLibre's instance through the React fiber of the map's container (there is no global). */
const findMap = () => {
  const el = document.querySelector(".maplibregl-map");
  const seen = new Set();
  const scan = (v, d = 0) => {
    if (!v || typeof v !== "object" || seen.has(v) || d > 4) return null;
    seen.add(v);
    if (typeof v.jumpTo === "function" && typeof v.getStyle === "function") return v;
    for (const k of Object.keys(v)) { const r = scan(v[k], d + 1); if (r) return r; }
    return null;
  };
  let map = null;
  for (let f = el[Object.keys(el).find((k) => k.startsWith("__reactFiber"))], i = 0; f && !map && i < 60; i++, f = f.return) {
    map = scan(f.memoizedState) || scan(f.memoizedProps);
  }
  window.__map = map;
  const gl = map.getCanvas().getContext("webgl2") ?? map.getCanvas().getContext("webgl");
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
};

async function worker() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: "light", reducedMotion: "reduce" }); // stills: nothing sways
  let errors = [];
  let loading = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const ours = (r) => /\/models\/|arcgisonline|elevation-tiles|\/terrain\/|openfreemap/.test(r.url());
  page.on("request", (r) => { if (ours(r)) loading++; });
  for (const ev of ["requestfinished", "requestfailed"]) page.on(ev, (r) => { if (ours(r)) loading--; });

  // A shot too early records a falsely light scene: nothing of the map's loading, and the frame's load unchanged for 2 s.
  const settled = async () => {
    let last = "", since = Date.now();
    for (const end = Date.now() + 90_000; Date.now() < end; await page.waitForTimeout(200)) {
      const now = await page.evaluate(() => JSON.stringify([window.__renderInfo ?? null, window.__map.areTilesLoaded()]));
      if (now !== last || loading > 0) { last = now; since = Date.now(); }
      else if (Date.now() - since >= 2_000 && now.endsWith("true]")) return;
    }
    errors.push("never settled");
  };

  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.waitForSelector('[data-map-idle="true"]', { timeout: 120_000 });
  const gpu = await page.evaluate(findMap);
  for (let job; (job = jobs.shift()); ) {
    const [view, [lng, lat, zoom, pitch, bearing]] = job;
    await page.evaluate((c) => window.__map.jumpTo(c), { center: [lng, lat], zoom, pitch, bearing });
    for (const theme of ["day", "night"]) {
      await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme === "night" ? "dark" : "light");
      await settled();
      await page.screenshot({ path: `${dir}/${view}-${theme}.png`, timeout: 60_000 });
      rows.push({ view, theme, ...(await page.evaluate(() => window.__renderInfo ?? { calls: null, triangles: null })), errors });
      errors = [];
    }
  }
  await page.close();
  return gpu;
}

const [gpu] = await Promise.all([worker(), worker(), worker()]);
await browser.close();
const order = Object.keys(VIEWS);
rows.sort((a, b) => order.indexOf(a.view) - order.indexOf(b.view) || a.theme.localeCompare(b.theme));
writeFileSync(`${dir}/views.json`, `${JSON.stringify(rows, null, 1)}\n`);
console.log(`${label} on ${gpu}`);
console.table(rows.map((r) => ({ ...r, errors: r.errors.join(" | ").slice(0, 80) })));
