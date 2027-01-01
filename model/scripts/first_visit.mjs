// What a first visit downloads, by kind, and when the map comes to rest: the plain map, a link to Session Road, the homepage.
// Run: node model/scripts/first_visit.mjs [runs=1]
// Env: BASE (default http://localhost:3000), FILES=1 to list our own model files of each visit.
// Bytes are as sent. A local `next start` compresses less than Vercel, so compare local with local, live with live.
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://localhost:3000", runs = +(process.argv[2] ?? 1);
const KINDS = [["terrain", /elevation-tiles|\/terrain\//], ["roads", /\/models\/roads\//], ["buildings", /\/models\/buildings\//], ["landmarks", /\/models\/landmarks\//],
  ["other models", /\/models\//], ["photo", /arcgisonline/], ["names, style", /openfreemap/], ["code", /\.(js|css)(\?|$)/], ["rest", /./]];
const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
async function visit(path) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }), page = await context.newPage();
  const net = await context.newCDPSession(page), url = new Map(), by = {}, files = [], start = Date.now();
  let last = start, count = 0, bytes = 0;
  await net.send("Network.enable");
  net.on("Network.responseReceived", (e) => url.set(e.requestId, e.response.url));
  net.on("Network.loadingFinished", (e) => {
    const u = url.get(e.requestId);
    if (!u || u.startsWith("blob:") || u.startsWith("data:")) return;
    const k = (by[KINDS.find(([, r]) => r.test(u))[0]] ??= { files: 0, kB: 0 });
    k.files++; k.kB += e.encodedDataLength / 1000;
    count++; bytes += e.encodedDataLength; last = Date.now();
    if (/\/models\//.test(u)) files.push(u.replace(/.*\/models\//, ""));
  });
  await page.goto(BASE + path, { waitUntil: "commit" });
  const rest = path.startsWith("/map") ? await page.waitForSelector('[data-map-idle="true"]', { timeout: 30_000 }).then(() => Date.now() - start, () => null) : null;
  while (Date.now() - Math.max(last, start + 6_000) < 2_500 && Date.now() - start < 40_000) await page.waitForTimeout(200);
  await context.close();
  for (const k of Object.values(by)) k.kB = Math.round(k.kB);
  return { MB: +(bytes / 1e6).toFixed(2), files: count, restMs: rest, by, list: files };
}
for (let r = 0; r < runs; r++) for (const path of ["/map?quality=full", "/map?dest=session-road&quality=full", "/"]) {
  const { list, by, ...sum } = await visit(path);
  console.log(path, JSON.stringify(sum), "\n  ", Object.entries(by).map(([k, v]) => `${k} ${v.files}/${v.kB} kB`).join(", "));
  if (process.env.FILES) console.log(list.join("\n"));
}
await browser.close();
