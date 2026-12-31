import { expect, test } from "@playwright/test";

// The test browser has no graphics chip, so without the switch it always gets the light scene.
for (const [query, smooth] of [["", false], ["?quality=light", false], ["?quality=full", true]] as const) {
  test(`/map${query} draws ${smooth ? "with" : "without"} smoothed edges`, async ({ page }) => {
    await page.goto(`/map${query}`);
    const canvas = page.locator("canvas.maplibregl-canvas");
    await expect(canvas).toBeAttached({ timeout: 45_000 });
    expect(await canvas.evaluate((c: HTMLCanvasElement) => c.getContext("webgl2")?.getContextAttributes()?.antialias)).toBe(smooth);
  });
}
