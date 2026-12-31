import { expect, test } from "@playwright/test";

// The map button moved to the closing section (owner, 2026-09-29); the hero's
// one action, "See how it works", must still be reachable without scrolling.
test("the hero's action is above the fold on a phone", async ({ page }) => {
  await page.goto("/");
  const cta = page.locator("main").getByRole("link", { name: "See how it works" });
  const box = await cta.boundingBox();
  expect(box && box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
});

// Phones get a flat map themselves (owner, 2026-12-31).
test("a phone isn't told that a flat map hides the hills", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("The climbs are real.")).toBeVisible();
  expect(await page.locator("main").innerText()).not.toMatch(/flat map hides/i);
});

test("the wireframe fits its box on a retina phone", async ({ page }) => {
  await page.goto("/");
  const problem = page.locator("section", { hasText: "The climbs are real." });
  await problem.scrollIntoViewIfNeeded();
  const canvas = problem.locator("canvas");
  await expect(canvas).toBeAttached();
  // Let the heightmap fetch resolve and the renderer size itself.
  await page.waitForTimeout(500);

  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);

  const host = problem.locator("div.size-full");
  const canvasBox = await canvas.boundingBox();
  const hostBox = await host.boundingBox();
  expect(canvasBox).not.toBeNull();
  expect(hostBox).not.toBeNull();
  expect(canvasBox!.width).toBeLessThanOrEqual(hostBox!.width + 1);
  expect(canvasBox!.height).toBeLessThanOrEqual(hostBox!.height + 1);
});
