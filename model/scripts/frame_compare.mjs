// What a frame costs at two addresses, measured in turns in one browser, as the chip's own speed drifts from minute to minute.
// Run with nothing else busy: node model/scripts/frame_compare.mjs <before> <after> [full|light] [width height pixel-ratio]; ONLY=valley,skyline for some of the views
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const views = readFileSync(new URL("./reference_views.mjs", import.meta.url), "utf8");
const findMap = eval("(" + views.slice(views.indexOf("const findMap = ") + 16, views.indexOf("async function worker")).trim().replace(/;$/, "") + ")");
const [, , A, B, q = "full", w = 1280, h = 800, dpr = 2] = process.argv, mid = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const V = { "Session Road": [120.5967, 16.4118, 16.5, 60, 30], "close up": [120.5967, 16.4118, 17.8, 60, 30], "zoom 15.35": [120.5967, 16.4118, 15.35, 60, 30], valley: [120.588, 16.449, 15.1, 68, -20], skyline: [120.5985, 16.4085, 15.6, 78, 330] };
const b = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
for (const theme of ["light", "dark"]) {
  const pages = await Promise.all([A, B].map(async (base) => { const p = await (await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr, colorScheme: theme, reducedMotion: "reduce" })).newPage(); await p.goto(`${base}/map?quality=${q}`); await p.waitForSelector('[data-map-idle="true"]', { timeout: 60000 }); await p.evaluate(findMap); return p; }));
  for (const [n, [x, y, zoom, pitch, bearing]] of Object.entries(V).filter(([n]) => !process.env.ONLY || process.env.ONLY.split(",").includes(n))) {
    await Promise.all(pages.map((p) => p.evaluate((o) => window.__map.jumpTo(o), { center: [x, y], zoom, pitch, bearing }))); await pages[0].waitForTimeout(5000);
    const t = [[], []]; for (let r = 0; r < 6; r++) for (const i of r % 2 ? [1, 0] : [0, 1]) { await pages[i].bringToFront(); t[i].push(...await pages[i].evaluate(() => { const map = window.__map, gl = map.getCanvas().getContext("webgl2"), px = new Uint8Array(4), a = []; for (let i = 0; i < 20; i++) { const s = performance.now(); map.redraw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 7) a.push(performance.now() - s); } return a; })); }
    const info = await Promise.all(pages.map((p) => p.evaluate(() => window.__renderInfo))); console.log(theme.padEnd(5), n.padEnd(12), "before", mid(t[0]).toFixed(1), "after", mid(t[1]).toFixed(1), "ms |", info.map((i) => `${i?.calls} calls ${i?.triangles} tri`).join(" -> "));
  }
  for (const p of pages) await p.context().close();
}
await b.close();
