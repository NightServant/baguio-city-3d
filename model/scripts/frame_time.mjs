// Speed reading: how long one frame of the map takes, and the frame rate while a mouse drags it, at three street views.
// Run with nothing else busy: node model/scripts/frame_time.mjs [runs=3]   (the middle run is reported)
// Env: BASE (default http://localhost:3000), QUERY (e.g. "?quality=light"), CPU (slow the processor, e.g. 4), DPR (default 2), THEME=dark.
// `frame` redraws the map and waits for the GPU (gl.finish), so it shows headroom that 60 fps hides.
import { chromium } from "playwright";

const VIEWS = {
  default: [120.596, 16.4023, 13.5, 60, -20],
  "session-road": [120.5967, 16.4118, 16.5, 60, 30],
  cathedral: [120.598528, 16.412729, 17.8, 60, 300],
};
const runs = +(process.argv[2] ?? 3);
const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: +(process.env.DPR ?? 2), colorScheme: process.env.THEME ?? "light" });
await page.goto(`${process.env.BASE ?? "http://localhost:3000"}/map${process.env.QUERY ?? ""}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
await page.waitForSelector('[data-map-idle="true"]', { timeout: 120_000 });
await page.evaluate(() => {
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
});
if (process.env.CPU) await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: +process.env.CPU });
const middle = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const out = [];
for (const [view, [lng, lat, zoom, pitch, bearing]] of Object.entries(VIEWS)) {
  const frames = [], fps = [], worst = [];
  for (let r = 0; r < runs; r++) {
    await page.evaluate((c) => window.__map.jumpTo(c), { center: [lng, lat], zoom, pitch, bearing });
    await page.waitForTimeout(500);
    await page.waitForFunction(() => window.__map.loaded() && window.__map.areTilesLoaded(), null, { timeout: 60_000 });
    await page.waitForTimeout(r ? 1_000 : 5_000); // the models
    frames.push(await page.evaluate(() => {
      const map = window.__map, gl = map.getCanvas().getContext("webgl2"), px = new Uint8Array(4), t = [];
      for (let i = 0; i < 30; i++) {
        const a = performance.now();
        map.redraw();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // waits for the GPU; finish() returns early in Chrome
        t.push(performance.now() - a);
      }
      return t.sort((x, y) => x - y)[15];
    }));
    const probe = page.evaluate(() => new Promise((done) => {
      const t = []; let last = performance.now(); const end = last + 3_000;
      const tick = (now) => { t.push(now - last); last = now; if (now < end) requestAnimationFrame(tick); else done(t); };
      requestAnimationFrame(tick);
    }));
    await page.mouse.move(640, 450);
    await page.mouse.down();
    for (let i = 0; i < 90; i++) { await page.mouse.move(640 + 200 * Math.sin(i / 14), 450 + 60 * Math.sin(i / 9)); await page.waitForTimeout(25); }
    await page.mouse.up();
    const t = await probe;
    fps.push(1000 / (t.reduce((a, b) => a + b, 0) / t.length));
    worst.push(Math.max(...t));
  }
  out.push({ view, frame_ms: +middle(frames).toFixed(1), fps: +middle(fps).toFixed(1), worst_ms: Math.round(middle(worst)) });
}
console.table(out);
await browser.close();
