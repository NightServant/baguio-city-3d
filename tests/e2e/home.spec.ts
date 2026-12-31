import { expect, test } from "@playwright/test";

test("the hero says what the site is and shows the real map", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText("Baguio City, mapped in 3D.");
  // an address with the picture's own hash: with a fixed one, the image cache went on showing the old still (2026-12-31)
  await expect(page.locator("img[src*='media%2Fhero-map.']")).toBeVisible();
  await expect(page.getByText(/Free, no account\./)).toBeVisible();
});

test("proof is sources and measurements, not testimonials", async ({ page }) => {
  await page.goto("/");
  const proof = page.locator("section", { has: page.getByRole("heading", { name: "What the map is made of" }) });
  await expect(proof.getByRole("link", { name: /OpenStreetMap contributors/ })).toBeVisible();
  await expect(proof.getByText("120,751")).toBeVisible();
});

test("the wireframe loads only as the problem section nears, and every height is listed", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1000);
  expect(requests.some((u) => u.includes("baguio-heightmap.json"))).toBe(false);

  const heading = page.getByRole("heading", { name: "A flat map hides the hills." });
  await heading.scrollIntoViewIfNeeded();
  await expect.poll(() => requests.some((u) => u.includes("baguio-heightmap.json"))).toBe(true);
  const problem = page.locator("section", { has: heading });
  await expect(problem.locator("canvas")).toBeAttached();
  await expect(problem.locator("table tbody tr")).toHaveCount(22);
});

test("the carousel steers the live map", async ({ page }) => {
  await page.goto("/");
  const how = page.locator("#how-it-works");
  await how.scrollIntoViewIfNeeded();
  await expect(how.locator("canvas.maplibregl-canvas")).toBeAttached({ timeout: 20_000 });
  // Attached isn't enough: MapLibre's CSS once collapsed the container to 0 px
  // tall, clipping a live canvas out of sight. It must fill the frame.
  const frameBox = await how.locator("figure > div").first().boundingBox();
  const mapBox = await how.locator(".maplibregl-map").boundingBox();
  expect(mapBox!.height).toBeGreaterThan(0);
  expect(mapBox!.height).toBeCloseTo(frameBox!.height, 0);
  // Nothing steers the map until the visitor does (Swiper's loop init and
  // resizes used to fire a slide change on their own).
  const status = how.locator("figure").getByRole("status");
  await expect(status).toHaveText("Pick a place below and the map flies there", { timeout: 20_000 });
  await how.getByRole("button", { name: "Next destination" }).click();
  const picked = await how.locator(".swiper-slide-active h4").innerText();
  await expect(status).toHaveText(`Showing ${picked} on the map`);
  for (const href of ["/transit", "/eat-stay", "/history"]) {
    await expect(how.locator(`a[href="${href}"]`).first()).toBeVisible();
  }
});

test("carousel arrows sit below the slides, never over their text", async ({ page }) => {
  await page.goto("/");
  const how = page.locator("#how-it-works");
  await how.scrollIntoViewIfNeeded();
  const next = await how.getByRole("button", { name: "Next destination" }).boundingBox();
  const slide = await how.locator(".swiper-slide-active article").boundingBox();
  expect(next!.y).toBeGreaterThanOrEqual(slide!.y + slide!.height);
});

test("the homepage's buttons live once, in the closing section", async ({ page }) => {
  await page.goto("/");
  // Owner rule: one button per action. The map and sources buttons sit in the
  // closing section; no nav link, sticky bar, hero button or poster link repeats them.
  const cta = page.locator("section", { has: page.getByRole("heading", { name: "See the hills before you climb them." }) });
  await expect(page.getByRole("link", { name: "Open the 3D map" })).toHaveCount(1);
  await expect(cta.getByRole("link", { name: "Open the 3D map" })).toHaveAttribute("href", "/map");
  await expect(cta.getByRole("link", { name: "Read the sources" })).toHaveAttribute("href", "/about#sources");
  await expect(cta.getByRole("link", { name: "Suggest a correction" })).toHaveAttribute("href", "/corrections");
  await expect(page.locator('header a[href="/map"], main > section:first-child a[href="/map"]')).toHaveCount(0);
});

test("the homepage runs hero, proof, problem, solution, FAQ, CTA in that order", async ({ page }) => {
  await page.goto("/");
  const headings = await page.locator("main h1, main h2").allTextContents();
  expect(headings).toEqual([
    "Baguio City, mapped in 3D.",
    "What the map is made of",
    "A flat map hides the hills.",
    "One map for the climb, the ride and the table.",
    "Questions",
    "See the hills before you climb them.",
  ]);
});

test("FAQ answers open natively", async ({ page }) => {
  await page.goto("/");
  await page.getByText("How accurate are the jeepney fares?").click();
  await expect(page.getByText(/confirm with the driver/i).first()).toBeVisible();
});

test("the ridgelines behind the closing CTA drift with scroll", async ({ page }) => {
  await page.goto("/");
  const cta = page.locator("section", { has: page.getByRole("heading", { name: "See the hills before you climb them." }) });
  await cta.scrollIntoViewIfNeeded();
  const layer = cta.locator(".parallax-layer").last();
  const before = await layer.evaluate((el) => getComputedStyle(el).transform);
  await page.mouse.wheel(0, 250);
  await page.waitForTimeout(250);
  const after = await layer.evaluate((el) => getComputedStyle(el).transform);
  expect(after).not.toBe(before);
});

test("the ridgelines hold still for reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const cta = page.locator("section", { has: page.getByRole("heading", { name: "See the hills before you climb them." }) });
  await cta.scrollIntoViewIfNeeded();
  const transforms = await cta.locator(".parallax-layer").evaluateAll((els) => els.map((el) => getComputedStyle(el).transform));
  expect(transforms.every((t) => t === "none")).toBe(true);
});

/** Mean luminance (0-255) of an element's pixels, decoded in the page. */
async function luminance(page: import("@playwright/test").Page, shot: Buffer) {
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    return sum / (d.length / 4);
  }, shot.toString("base64"));
}

test("the live map follows a theme toggle, standing still or mid-flight", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const how = page.locator("#how-it-works");
  const figure = how.locator("figure");
  await figure.scrollIntoViewIfNeeded();
  // The idle caption also shows before the map loads; the still fading out
  // (opacity-0) is what marks the map as live and drawn.
  await expect(figure.locator("img")).toHaveClass(/opacity-0/, { timeout: 45_000 });
  const map = figure.locator(".maplibregl-map");

  // The map is a satellite photograph in both themes (owner 2026-10-07), dimmed to 0.48 brightness at night
  // (basemapTheme.ts NIGHT), so the check is relative: day must be clearly brighter than the night beside it. A skipped
  // recolour leaves the two equal.
  // Standing still: the ground is drawn into cached terrain textures that a paint change didn't refresh, so only the
  // labels used to change.
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.waitForTimeout(3000);
  const night = await luminance(page, await map.screenshot());
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await page.waitForTimeout(3000);
  const day = await luminance(page, await map.screenshot());
  expect(day, `day ${day} vs night ${night}`).toBeGreaterThan(night * 1.4);

  // Toggle while the map is flying and loading tiles: the recolour used to be skipped then, leaving a night map on a
  // light page (and vice versa).
  await how.getByRole("button", { name: "Next destination" }).click();
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.waitForTimeout(4000);
  const nightFlying = await luminance(page, await map.screenshot());
  expect(nightFlying, `night ${nightFlying} vs day ${day}`).toBeLessThan(day / 1.4);

  await how.getByRole("button", { name: "Next destination" }).click();
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await page.waitForTimeout(4000);
  const dayFlying = await luminance(page, await map.screenshot());
  expect(dayFlying, `day ${dayFlying} vs night ${nightFlying}`).toBeGreaterThan(nightFlying * 1.4);
});
